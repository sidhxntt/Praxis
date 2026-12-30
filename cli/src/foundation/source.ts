/**
 * Source text prepared for the checks that read code by pattern: comments,
 * and in one form string contents too, are blanked, so a pattern never
 * matches inside them. Length and line breaks are kept, so an index in the
 * result is the same place in the file.
 */
import { Language } from "./types";

export interface MaskedSource {
  /** Comments and the contents of strings blanked; the quotes stay. */
  code: string;
  /** Only comments blanked. */
  text: string;
}

/** What may stand before a regular expression literal, and not before a division. */
const BEFORE_REGEX = /(?:^|[(,=:[!&|?{};+*%~^<>-]|\b(?:return|typeof|case|in|of|do|else|void|delete))\s*$/;

const blank = (value: string) => value.replace(/[^\n]/g, " ");

export function maskSource(source: string, language: Language): MaskedSource {
  let code = "";
  let text = "";
  let i = 0;
  // One entry per open ${ of a template literal: the braces open inside it.
  const templates: number[] = [];
  const copy = (end: number) => {
    code += source.slice(i, end);
    text += source.slice(i, end);
    i = end;
  };
  const comment = (end: number) => {
    const spaces = blank(source.slice(i, end));
    code += spaces;
    text += spaces;
    i = end;
  };
  /** A string from `i` to `end`, whose opening and closing marks are `open` and `close` long. */
  const string = (open: number, end: number, close: number) => {
    const value = source.slice(i, end);
    code += value.slice(0, open) + blank(value.slice(open, value.length - close)) + value.slice(value.length - close);
    text += value;
    i = end;
  };
  /** A string closed by `quote`; one that is not closed ends with its line, or with the file when it may span lines. */
  const quoted = (quote: string, multiline: boolean, escapes = true) => {
    let j = i + quote.length;
    while (j < source.length) {
      if (escapes && source[j] === "\\") j += 2;
      else if (source.startsWith(quote, j)) return string(quote.length, j + quote.length, quote.length);
      else if (!multiline && source[j] === "\n") break;
      else j += 1;
    }
    string(quote.length, Math.min(j, source.length), 0);
  };
  /** A template literal's text from `i` (its backtick, or the } that ends an expression) to its end or next ${. */
  const template = () => {
    let j = i + 1;
    while (j < source.length && source[j] !== "`" && !source.startsWith("${", j)) j += source[j] === "\\" ? 2 : 1;
    if (j >= source.length) return string(1, source.length, 0);
    if (source[j] === "`") return string(1, j + 1, 1);
    string(1, j + 2, 2);
    templates.push(0);
  };
  const lineEnd = () => {
    const end = source.indexOf("\n", i);
    return end === -1 ? source.length : end;
  };

  while (i < source.length) {
    const char = source[i];
    if (language === "python") {
      if (char === "#") comment(lineEnd());
      else if (char === '"' || char === "'") quoted(source.startsWith(char.repeat(3), i) ? char.repeat(3) : char, source.startsWith(char.repeat(3), i));
      else copy(i + 1);
    } else if (source.startsWith("//", i)) {
      comment(lineEnd());
    } else if (source.startsWith("/*", i)) {
      const end = source.indexOf("*/", i + 2);
      comment(end === -1 ? source.length : end + 2);
    } else if (char === '"' || char === "'") {
      quoted(char, false);
    } else if (char === "`") {
      if (language === "go") quoted("`", true, false);
      else template();
    } else if (templates.length && char === "}" && templates[templates.length - 1] === 0) {
      templates.pop();
      template();
    } else if (char === "/" && language === "typescript" && BEFORE_REGEX.test(code.slice(-40))) {
      const literal = /^\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+\//.exec(source.slice(i, lineEnd()));
      if (literal) string(1, i + literal[0].length, 1);
      else copy(i + 1);
    } else {
      if (templates.length && char === "{") templates[templates.length - 1] += 1;
      if (templates.length && char === "}") templates[templates.length - 1] -= 1;
      copy(i + 1);
    }
  }
  return { code, text };
}

/** The index after the bracket that closes the one at `open`, in masked code; -1 when nothing closes it. */
export function closing(code: string, open: number): number {
  const pairs: Readonly<Record<string, string>> = { "(": ")", "{": "}", "[": "]" };
  const stack: string[] = [];
  for (let i = open; i < code.length; i += 1) {
    const close = pairs[code[i]];
    if (close) {
      stack.push(close);
    } else if (code[i] === ")" || code[i] === "}" || code[i] === "]") {
      if (stack.pop() !== code[i]) return -1;
      if (stack.length === 0) return i + 1;
    }
  }
  return -1;
}

/** The 1-based line of an index. */
export function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}
