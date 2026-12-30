/*
 * supabase/config.toml as a flat list of settings, to read it and to compare
 * it with what it was: "functions.send-mail.verify_jwt" and the value as it
 * is written, without comments and line breaks.
 */

/** Throws a SyntaxError with the line it cannot read. */
export function parseSettings(toml: string): Map<string, string> {
  const settings = new Map<string, string>();
  const lists = new Map<string, number>();
  let section = "";
  let at = 0;
  const fail = (): never => {
    throw new SyntaxError(`line ${toml.slice(0, at).split("\n").length} is not TOML`);
  };
  while (at < toml.length) {
    const rest = toml.slice(at);
    const blank = /^(?:\s+|#[^\n]*)/.exec(rest);
    if (blank) {
      at += blank[0].length;
      continue;
    }
    const header = /^(\[\[?)[ \t]*([^\n]*?)[ \t]*\]\]?[ \t]*(?:#[^\n]*)?(?=\r?\n|$)/.exec(rest);
    if (header) {
      section = keyOf(header[2]) ?? fail();
      if (header[1] === "[[") {
        const index = lists.get(section) ?? 0;
        lists.set(section, index + 1);
        section = `${section}.${index}`;
      }
      at += header[0].length;
      continue;
    }
    const name = /^((?:"[^"\n]*"|'[^'\n]*'|[A-Za-z0-9_.\- \t])+?)[ \t]*=[ \t]*/.exec(rest);
    if (!name) return fail();
    const key = keyOf(name[1]) ?? fail();
    at += name[0].length;
    const { value, length } = readValue(toml.slice(at));
    if (value === "") return fail();
    for (const [name, inner] of written(section ? `${section}.${key}` : key, value)) settings.set(name, inner);
    at += length;
  }
  return settings;
}

/** functions."send-mail" and functions.send-mail are the same. */
function keyOf(text: string): string | undefined {
  const parts = text.match(/"[^"]*"|'[^']*'|[^.\s]+/g);
  return parts?.map((part) => part.replace(/^["']|["']$/g, "")).join(".");
}

/** A table on one line, hello = { verify_jwt = false }, says the same as one under a header of its own. */
function written(name: string, value: string): Array<[string, string]> {
  if (!/^\{[^]+\}$/.test(value) || value === "{}") return [[name, value]];
  const parts: string[] = [""];
  let depth = 0;
  for (const [piece] of value.slice(1, -1).matchAll(/"""[^]*?"""|'''[^]*?'''|"(?:\\.|[^"\\])*"|'[^']*'|[^]/g)) {
    if (piece === "[" || piece === "{") depth += 1;
    if (piece === "]" || piece === "}") depth -= 1;
    if (piece === "," && depth === 0) parts.push("");
    else parts[parts.length - 1] += piece;
  }
  return parts.flatMap((part) => {
    const [, key, inner] = /^((?:"[^"]*"|'[^']*'|[^"'=])+)=([^]+)$/.exec(part) ?? [];
    return key === undefined ? [] : written(`${name}.${keyOf(key)}`, inner);
  });
}

/** Up to the end of the line, or of the brackets and the text it is in. */
function readValue(text: string): { value: string; length: number } {
  let value = "";
  let depth = 0;
  let index = 0;
  while (index < text.length) {
    const quoted = /^(?:"""[^]*?"""|'''[^]*?'''|"(?:\\.|[^"\\\n])*"|'[^'\n]*')/.exec(text.slice(index));
    if (quoted) {
      value += quoted[0];
      index += quoted[0].length;
      continue;
    }
    const char = text[index];
    if (char === "#") {
      while (index < text.length && text[index] !== "\n") index += 1;
      continue;
    }
    if (char === "\n" && depth <= 0) break;
    if ("[{".includes(char)) depth += 1;
    if ("]}".includes(char)) depth -= 1;
    // A list means the same on one line and on several, with a comma at the end or without.
    if (!/\s/.test(char)) value += "]}".includes(char) ? "" : char;
    if ("]}".includes(char)) value = `${value.replace(/,$/, "")}${char}`;
    index += 1;
  }
  return { value, length: index };
}

export const textOf = (value: string | undefined): string | undefined => (value === undefined ? undefined : /^(["'])([^]*)\1$/.exec(value)?.[2] ?? value);

/** The names under functions. in config.toml. */
export const configuredFunctions = (settings: ReadonlyMap<string, string>): string[] =>
  [...new Set([...settings.keys()].map((key) => /^functions\.([^.]+)\./.exec(key)?.[1]).filter((name): name is string => name !== undefined))];

/** The platform checks the caller's JWT unless config.toml says false. */
export const checksJwt = (settings: ReadonlyMap<string, string>, name: string): boolean => settings.get(`functions.${name}.verify_jwt`) !== "false";
