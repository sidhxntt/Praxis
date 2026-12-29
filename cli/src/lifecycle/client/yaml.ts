/**
 * A YAML reader for OpenAPI descriptions. It covers what OpenAPI tools write:
 * block mappings and sequences, plain, quoted and block scalars, flow
 * collections, comments and document markers. Anchors, aliases, tags and
 * complex keys are rejected with a message instead of being misread; convert
 * such a file to JSON first. With `anchors`, for Compose files, anchors,
 * aliases and merge keys (<<) are read too.
 */

export class YamlError extends Error {
  constructor(message: string, line?: number) {
    super(line === undefined ? message : `${message} (line ${line})`);
    this.name = "YamlError";
  }
}

interface Line {
  indent: number;
  /** The line without its indentation. */
  text: string;
  number: number;
}

export function parseYaml(source: string, options: { anchors?: boolean } = {}): unknown {
  const raw = source.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n");
  const lines: Line[] = [];
  let documents = 0;
  for (const [index, line] of raw.entries()) {
    if (/^ *\t/.test(line) && line.trim() !== "") {
      throw new YamlError("tabs are not allowed for indentation", index + 1);
    }
    if (/^---(\s|$)/.test(line)) {
      documents += 1;
      if (documents > 1) throw new YamlError("only one YAML document is supported", index + 1);
      const rest = line.slice(3).trim();
      if (rest && !rest.startsWith("#")) lines.push({ indent: 0, text: rest, number: index + 1 });
      continue;
    }
    if (/^\.\.\.(\s|$)/.test(line)) break;
    if (/^%/.test(line)) continue;
    const indent = line.length - line.trimStart().length;
    lines.push({ indent, text: line.slice(indent), number: index + 1 });
  }
  const parser = new Parser(lines, options.anchors ? new Map() : undefined);
  const value = parser.parseDocument();
  return value;
}

type Anchors = Map<string, unknown>;

/** The value an alias (*name) stands for. */
function aliased(alias: string, anchors: Anchors, number: number): unknown {
  const name = alias.slice(1);
  if (!anchors.has(name)) throw new YamlError(`unknown alias "${alias}"`, number);
  return anchors.get(name);
}

/** A mapping with what its merge key (<<) names filled in: its own keys win, then the first mapping named. */
function merged(mapping: Record<string, unknown>, number: number): Record<string, unknown> {
  const { "<<": sources, ...own } = mapping;
  const result = own;
  for (const source of [sources].flat()) {
    if (!source || typeof source !== "object") throw new YamlError("a merge key (<<) needs a mapping", number);
    for (const [key, value] of Object.entries(source)) if (!Object.prototype.hasOwnProperty.call(result, key)) result[key] = value;
  }
  return result;
}

class Parser {
  private index = 0;

  /** `anchors` holds the values named so far; without it anchors are refused. */
  constructor(private readonly lines: Line[], private readonly anchors?: Anchors) {}

  parseDocument(): unknown {
    this.skipBlank();
    if (this.index >= this.lines.length) return null;
    const value = this.parseNode(this.lines[this.index].indent);
    this.skipBlank();
    if (this.index < this.lines.length) {
      throw new YamlError("unexpected content", this.lines[this.index].number);
    }
    return value;
  }

  private skipBlank(): void {
    while (this.index < this.lines.length && isBlank(this.lines[this.index].text)) this.index += 1;
  }

  private current(): Line | undefined {
    this.skipBlank();
    return this.lines[this.index];
  }

  private parseNode(indent: number): unknown {
    const line = this.current();
    if (!line || line.indent < indent) return null;
    if (isSequenceItem(line.text)) return this.parseSequence(line.indent);
    if (splitKey(line.text, line.number)) return this.parseMapping(line.indent);
    return this.parseScalarLines(line.indent - 1);
  }

  private parseSequence(indent: number): unknown[] {
    const items: unknown[] = [];
    for (;;) {
      const line = this.current();
      if (!line || line.indent !== indent || !isSequenceItem(line.text)) break;
      const named = this.anchors && /^-\s+&(\S+)(\s.*|)$/.exec(line.text);
      const rest = named ? `${" ".repeat(line.text.length - 1 - named[2].length)}${named[2]}` : line.text.slice(1);
      const content = rest.trimStart();
      const keep = (item: unknown) => {
        if (named) this.anchors!.set(named[1], item);
        items.push(item);
      };
      if (content === "" || content.startsWith("#")) {
        this.index += 1;
        const next = this.current();
        keep(next && next.indent > indent ? this.parseNode(next.indent) : null);
        continue;
      }
      // Re-read the item's content as a line of its own, indented to where it starts.
      const column = indent + 1 + (rest.length - content.length);
      this.lines[this.index] = { indent: column, text: content, number: line.number };
      if (isSequenceItem(content) || splitKey(content, line.number)) {
        keep(this.parseNode(column));
      } else {
        keep(this.parseInlineValue(content, indent, line.number));
      }
    }
    return items;
  }

  private parseMapping(indent: number): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (;;) {
      const line = this.current();
      if (!line || line.indent !== indent) break;
      if (isSequenceItem(line.text)) break;
      const split = splitKey(line.text, line.number);
      if (!split) throw new YamlError("expected a mapping key", line.number);
      const [key, rest] = split;
      if (Object.prototype.hasOwnProperty.call(result, key)) {
        throw new YamlError(`duplicate key "${key}"`, line.number);
      }
      const named = this.anchors && /^&(\S+)\s*(?:#.*)?$/.exec(rest.trim());
      const value = named ? "" : rest.trim();
      if (value === "" || value.startsWith("#")) {
        this.index += 1;
        const next = this.current();
        if (next && next.indent > indent) result[key] = this.parseNode(next.indent);
        else if (next && next.indent === indent && isSequenceItem(next.text)) result[key] = this.parseSequence(indent);
        else result[key] = null;
        if (named) this.anchors!.set(named[1], result[key]);
      } else {
        result[key] = this.parseInlineValue(value, indent, line.number);
      }
    }
    return this.anchors && "<<" in result ? merged(result, this.lines[this.index - 1].number) : result;
  }

  /** A value that starts on the current line after "key:" or "- ". */
  private parseInlineValue(value: string, parentIndent: number, number: number): unknown {
    if (this.anchors) {
      const named = /^&(\S+)\s+(.*)$/.exec(value);
      if (named) {
        const item = this.parseInlineValue(named[2], parentIndent, number);
        this.anchors.set(named[1], item);
        return item;
      }
      const alias = /^(\*\S+)\s*(?:#.*)?$/.exec(value);
      if (alias) {
        this.index += 1;
        return aliased(alias[1], this.anchors, number);
      }
    }
    rejectUnsupported(value, number);
    if (value.startsWith("|") || value.startsWith(">")) {
      this.index += 1;
      return this.parseBlockScalar(value, parentIndent, number);
    }
    if (value.startsWith("[") || value.startsWith("{")) {
      let text = stripComment(value);
      while (!balanced(text)) {
        this.index += 1;
        const next = this.lines[this.index];
        if (!next) throw new YamlError("unterminated flow collection", number);
        text += ` ${stripComment(next.text)}`;
      }
      this.index += 1;
      return parseFlow(text, number, this.anchors);
    }
    if (value.startsWith('"') || value.startsWith("'")) {
      let text = value;
      while (!quoteClosed(text)) {
        this.index += 1;
        const next = this.lines[this.index];
        if (!next) throw new YamlError("unterminated quoted string", number);
        text += `\n${next.text}`;
      }
      this.index += 1;
      const { value: parsed, rest } = readQuoted(foldQuotedLines(text), number);
      const trailing = rest.trim();
      if (trailing && !trailing.startsWith("#")) throw new YamlError("unexpected text after a quoted string", number);
      return parsed;
    }
    // A plain scalar may continue on more-indented lines.
    const parts = [stripComment(value).trim()];
    this.index += 1;
    for (;;) {
      const next = this.lines[this.index];
      if (!next || isBlank(next.text) || next.indent <= parentIndent) break;
      if (splitKey(next.text, next.number) || isSequenceItem(next.text)) break;
      parts.push(stripComment(next.text).trim());
      this.index += 1;
    }
    return resolvePlain(parts.join(" "));
  }

  /** A scalar that is the whole node, e.g. a document that is just a string. */
  private parseScalarLines(parentIndent: number): unknown {
    const line = this.current();
    if (!line) return null;
    return this.parseInlineValue(line.text, parentIndent, line.number);
  }

  private parseBlockScalar(header: string, parentIndent: number, number: number): string {
    const match = /^([|>])([+-]?)([1-9]?)([+-]?)\s*(#.*)?$/.exec(header);
    if (!match) throw new YamlError("invalid block scalar header", number);
    const literal = match[1] === "|";
    const chomp = match[2] || match[4];
    const explicit = match[3] ? parentIndent + Number(match[3]) : undefined;
    const collected: string[] = [];
    let contentIndent = explicit;
    while (this.index < this.lines.length) {
      const line = this.lines[this.index];
      if (isBlank(line.text)) {
        collected.push("");
        this.index += 1;
        continue;
      }
      if (contentIndent === undefined) {
        if (line.indent <= parentIndent) break;
        contentIndent = line.indent;
      }
      if (line.indent < contentIndent) break;
      collected.push(" ".repeat(line.indent - contentIndent) + line.text);
      this.index += 1;
    }
    // Blank lines after the content belong to the chomping, not the next node.
    let trailingBlank = 0;
    while (collected.length > 0 && collected[collected.length - 1] === "") {
      collected.pop();
      trailingBlank += 1;
    }
    let text: string;
    if (literal) {
      text = collected.join("\n");
    } else {
      text = "";
      for (const [index, line] of collected.entries()) {
        if (index === 0) {
          text = line;
          continue;
        }
        const previous = collected[index - 1];
        const moreIndented = line.startsWith(" ") || previous.startsWith(" ");
        if (line === "") text += "\n";
        else if (previous === "" || moreIndented) text += (previous === "" ? "" : "\n") + line;
        else text += ` ${line}`;
      }
    }
    if (collected.length === 0) return "";
    if (chomp === "-") return text;
    if (chomp === "+") return `${text}\n${"\n".repeat(trailingBlank)}`;
    return `${text}\n`;
  }
}

function isBlank(text: string): boolean {
  return text.trim() === "" || text.trimStart().startsWith("#");
}

function isSequenceItem(text: string): boolean {
  return text === "-" || text.startsWith("- ");
}

function rejectUnsupported(value: string, number: number): void {
  if (/^[&*!]/.test(value)) {
    throw new YamlError("anchors, aliases and tags are not supported; convert the file to JSON", number);
  }
}

/** Splits "key: rest" when the line is a mapping entry. */
function splitKey(text: string, number: number): [string, string] | undefined {
  if (text.startsWith("? ")) throw new YamlError("complex mapping keys are not supported", number);
  if (text.startsWith('"') || text.startsWith("'")) {
    if (!quoteClosed(text)) return undefined;
    const { value, rest } = readQuoted(text, number);
    const match = /^\s*:(\s|$)/.exec(rest);
    if (!match) return undefined;
    return [String(value), rest.slice(match[0].length - match[1].length)];
  }
  if (/^[[{#|>*!%@`]/.test(text)) return undefined;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === "#" && index > 0 && /\s/.test(text[index - 1])) return undefined;
    if (character === ":" && (index + 1 === text.length || /\s/.test(text[index + 1]))) {
      const key = text.slice(0, index).trim();
      if (!key) return undefined;
      rejectUnsupported(key, number);
      return [key, text.slice(index + 1)];
    }
  }
  return undefined;
}

function stripComment(value: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (character === "'" && !inDouble) inSingle = !inSingle;
    else if (character === '"' && !inSingle && value[index - 1] !== "\\") inDouble = !inDouble;
    else if (character === "#" && !inSingle && !inDouble && (index === 0 || /\s/.test(value[index - 1]))) {
      return value.slice(0, index).trimEnd();
    }
  }
  return value;
}

function quoteClosed(text: string): boolean {
  const quote = text[0];
  for (let index = 1; index < text.length; index += 1) {
    if (quote === '"' && text[index] === "\\") {
      index += 1;
      continue;
    }
    if (text[index] === quote) {
      if (quote === "'" && text[index + 1] === "'") {
        index += 1;
        continue;
      }
      return true;
    }
  }
  return false;
}

/** Multi-line quoted scalars fold line breaks into spaces; blank lines become newlines. */
function foldQuotedLines(text: string): string {
  if (!text.includes("\n")) return text;
  const parts = text.split("\n").map((part, index) => (index === 0 ? part.trimEnd() : part.trim()));
  let result = parts[0];
  for (let index = 1; index < parts.length; index += 1) {
    result += parts[index] === "" ? "\n" : (result.endsWith("\n") ? "" : " ") + parts[index];
  }
  return result;
}

function readQuoted(text: string, number: number): { value: string; rest: string } {
  const quote = text[0];
  let value = "";
  for (let index = 1; index < text.length; index += 1) {
    const character = text[index];
    if (quote === "'") {
      if (character === "'") {
        if (text[index + 1] === "'") {
          value += "'";
          index += 1;
          continue;
        }
        return { value, rest: text.slice(index + 1) };
      }
      value += character;
      continue;
    }
    if (character === '"') return { value, rest: text.slice(index + 1) };
    if (character !== "\\") {
      value += character;
      continue;
    }
    const escape = text[index + 1];
    index += 1;
    const simple: Record<string, string> = {
      "0": "\0", a: "\x07", b: "\b", t: "\t", "\t": "\t", n: "\n", v: "\v", f: "\f", r: "\r",
      e: "\x1b", " ": " ", '"': '"', "/": "/", "\\": "\\", N: "\u0085", _: " ",
    };
    if (escape in simple) {
      value += simple[escape];
    } else if (escape === "x" || escape === "u" || escape === "U") {
      const length = escape === "x" ? 2 : escape === "u" ? 4 : 8;
      const hex = text.slice(index + 1, index + 1 + length);
      if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length !== length) {
        throw new YamlError("invalid escape in a double-quoted string", number);
      }
      value += String.fromCodePoint(Number.parseInt(hex, 16));
      index += length;
    } else {
      throw new YamlError(`invalid escape "\\${escape}" in a double-quoted string`, number);
    }
  }
  throw new YamlError("unterminated quoted string", number);
}

function balanced(text: string): boolean {
  let depth = 0;
  let quote: string | undefined;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quote) {
      if (quote === '"' && character === "\\") index += 1;
      else if (character === quote) quote = undefined;
      continue;
    }
    if (character === '"' || character === "'") quote = character;
    else if (character === "[" || character === "{") depth += 1;
    else if (character === "]" || character === "}") depth -= 1;
  }
  return depth <= 0;
}

function parseFlow(text: string, number: number, anchors?: Anchors): unknown {
  let index = 0;
  const skip = () => {
    while (index < text.length && /\s/.test(text[index])) index += 1;
  };
  const scalar = (terminators: string): unknown => {
    skip();
    if (text[index] === '"' || text[index] === "'") {
      const { value, rest } = readQuoted(text.slice(index), number);
      index = text.length - rest.length;
      return value;
    }
    const start = index;
    while (index < text.length) {
      const character = text[index];
      if (character === ":") {
        // A colon ends a key only before a space or an indicator; "http://x" stays whole.
        if (terminators.includes(":") && /[\s,\]}]/.test(text[index + 1] ?? " ")) break;
      } else if (terminators.includes(character)) {
        break;
      }
      index += 1;
    }
    const plain = text.slice(start, index).trim();
    if (anchors && plain.startsWith("*")) return aliased(plain, anchors, number);
    rejectUnsupported(plain, number);
    return resolvePlain(plain);
  };
  const value = (sequenceItem = false): unknown => {
    skip();
    if (text[index] === "[") {
      index += 1;
      const items: unknown[] = [];
      for (;;) {
        skip();
        if (text[index] === "]") {
          index += 1;
          return items;
        }
        const item = value(true);
        skip();
        // [a, key: value] holds a single-pair mapping.
        if (text[index] === ":" && /[\s,\]]/.test(text[index + 1] ?? " ")) {
          index += 1;
          items.push({ [String(item)]: value() });
        } else {
          items.push(item);
        }
        skip();
        if (text[index] === ",") index += 1;
        else if (text[index] !== "]") throw new YamlError("expected , or ] in a flow sequence", number);
      }
    }
    if (text[index] === "{") {
      index += 1;
      const result: Record<string, unknown> = {};
      for (;;) {
        skip();
        if (text[index] === "}") {
          index += 1;
          return anchors && "<<" in result ? merged(result, number) : result;
        }
        const key = String(scalar(":,}"));
        skip();
        let item: unknown = null;
        if (text[index] === ":") {
          index += 1;
          item = value();
        }
        result[key] = item;
        skip();
        if (text[index] === ",") index += 1;
        else if (text[index] !== "}") throw new YamlError("expected , or } in a flow mapping", number);
      }
    }
    return scalar(sequenceItem ? ":,]}" : ",]}");
  };
  const result = value();
  skip();
  if (index < text.length) throw new YamlError("unexpected text after a flow collection", number);
  return result;
}

/** YAML 1.2 core schema resolution of a plain scalar. */
function resolvePlain(value: string): unknown {
  if (value === "" || value === "~" || /^(null|Null|NULL)$/.test(value)) return null;
  if (/^(true|True|TRUE)$/.test(value)) return true;
  if (/^(false|False|FALSE)$/.test(value)) return false;
  if (/^[-+]?[0-9]+$/.test(value)) return Number(value);
  if (/^0o[0-7]+$/.test(value)) return Number.parseInt(value.slice(2), 8);
  if (/^0x[0-9a-fA-F]+$/.test(value)) return Number.parseInt(value.slice(2), 16);
  if (/^[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?$/.test(value)) return Number(value);
  if (/^[-+]?\.(inf|Inf|INF)$/.test(value)) return value.startsWith("-") ? -Infinity : Infinity;
  if (/^\.(nan|NaN|NAN)$/.test(value)) return Number.NaN;
  return value;
}
