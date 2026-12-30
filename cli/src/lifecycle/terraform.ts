import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { PlannedContribution } from "../composer/compose";
import type { TreeFile } from "./tree";
import { WiringStep, wiringStep } from "./wiring";

/*
 * Whether Terraform that add wants to write fits the Terraform a project has.
 *
 * The files of a project share names: a cache.tf refers to locals, variables
 * and resources of main.tf. A project another Praxis version wrote, or one
 * that was changed since, may not have them, and Terraform then refuses every
 * file. Add leaves such a file out and returns it as a step. What a file
 * needs is read from the running version's own Terraform: a name counts as
 * missing only when a file there declares it and none of the project's does,
 * so a project that has today's files never has one missing.
 */

/** What a .tf file declares: its name as others refer to it (var.x, local.x, aws_vpc.this), and its text. */
interface Declaration {
  file: string;
  text: string;
}

/** The files that share those names: the Terraform (which skips hidden files), and the guide with commands for it. */
const TERRAFORM_FILE = /^(?:backend\/)?infra\/terraform\/(?!\.|(?:.*_)?override\.tf$)[^/]+\.tf$/;
const GUIDE = /^(?:backend\/)?docs\/disaster-recovery\.md$/;

/**
 * HCL with comments and the text of strings blanked out, at the same length.
 * Expressions inside a string (${...}) stay.
 */
function code(text: string): string {
  const out: string[] = text.split("").map((char) => (char === "\n" ? "\n" : " "));
  let at = 0;
  const here = (pattern: RegExp): string | undefined => {
    pattern.lastIndex = at;
    return pattern.exec(text)?.[0];
  };
  const comment = /(?:#|\/\/).*|\/\*[\s\S]*?(?:\*\/|$)/y;
  const heredoc = /<<-?\w+\n/y;
  const literal = /\$\$\{|%%\{/y;
  const insertion = /[$%]\{/y;
  const expression = (closing?: string): void => {
    for (let depth = 0; at < text.length;) {
      const skipped = here(comment);
      if (skipped) {
        at += skipped.length;
        continue;
      }
      const opened = here(heredoc);
      if (opened) {
        at += opened.length;
        const end = new RegExp(`^[ \\t]*${opened.replace(/\W/g, "")}[ \\t]*$`, "gm");
        end.lastIndex = at;
        template(end.exec(text)?.index ?? text.length);
        at += here(/.*/y)!.length;
        continue;
      }
      const char = text[at];
      if (char === closing && depth === 0) return;
      if (char === "{") depth += 1;
      if (char === "}") depth -= 1;
      out[at] = char;
      at += 1;
      if (char === "\"") {
        template();
        if (at < text.length) out[at] = "\"";
        at += 1;
      }
    }
  };
  /** Up to `end`, or to the closing quote. */
  const template = (end?: number): void => {
    while (at < (end ?? text.length) && (end !== undefined || text[at] !== "\"")) {
      if (here(insertion)) {
        at += 2;
        expression("}");
        at += 1;
      } else at += here(literal)?.length ?? (text[at] === "\\" && end === undefined ? 2 : 1);
    }
  };
  expression();
  return out.join("");
}

/** The comment lines directly above a position belong to what stands there. */
function withComments(text: string, start: number): number {
  let from = start;
  for (;;) {
    const line = text.slice(0, from).lastIndexOf("\n", from - 2) + 1;
    if (from === 0 || !/^\s*(?:#|\/\/)/.test(text.slice(line, from))) return from;
    from = line;
  }
}

/** Where the bracket opened at `open` closes. */
function closing(masked: string, open: number): number {
  let depth = 0;
  for (let at = open; at < masked.length; at += 1) {
    if (/[{[(]/.test(masked[at])) depth += 1;
    if (/[}\])]/.test(masked[at])) depth -= 1;
    if (depth === 0) return at;
  }
  return masked.length;
}

/** Every name the files declare, with each place that declares it. */
export function declared(files: ReadonlyMap<string, string>): Map<string, Declaration[]> {
  const names = new Map<string, Declaration[]>();
  const add = (name: string, declaration: Declaration) => names.set(name, [...names.get(name) ?? [], declaration]);
  for (const [file, text] of files) {
    const masked = code(text);
    const block = /^[ \t]*([a-z]+)((?:[ \t]+(?:"[^"\n]*"|[\w-]+))*)[ \t]*\{/gm;
    for (let found = block.exec(masked); found; found = block.exec(masked)) {
      const open = found.index + found[0].length - 1;
      const end = closing(masked, open);
      block.lastIndex = end;
      const labels = (text.slice(found.index, open).match(/[\w-]+/g) ?? []).slice(1);
      const whole = `${text.slice(withComments(text, found.index), end + 1)}\n`;
      if (found[1] === "locals") {
        const attribute = /(?:^|(?<=\{))[ \t]*([\w-]+)[ \t]*=(?!=)/gm;
        const starts: Array<{ name: string; at: number }> = [];
        attribute.lastIndex = open + 1;
        for (let item = attribute.exec(masked); item && item.index < end; item = attribute.exec(masked)) {
          starts.push({ name: item[1], at: withComments(text, item.index) });
          // To the end of the value: its line, or the line its last bracket closes on.
          let at = item.index + item[0].length;
          while (at < end && masked[at] !== "\n") at = /[{[(]/.test(masked[at]) ? closing(masked, at) + 1 : at + 1;
          attribute.lastIndex = at;
        }
        starts.forEach(({ name, at }, index) =>
          add(`local.${name}`, { file, text: `locals {\n${text.slice(at, starts[index + 1]?.at ?? end).replace(/^\n+|\s+$/g, "").replace(/^([ \t]*[\w-]+)[ \t]+=/m, "$1 =")}\n}\n` }));
      } else if (found[1] === "variable") add(`var.${labels[0]}`, { file, text: whole });
      else if (found[1] === "resource") add(labels.join("."), { file, text: whole });
      else if (["data", "module", "output"].includes(found[1])) add([found[1], ...labels].join("."), { file, text: whole });
      else if (found[1] === "provider") {
        const alias = /\balias[ \t]*=[ \t]*"([\w-]+)"/.exec(text.slice(open, end))?.[1];
        add(["provider", labels[0], ...(alias ? [alias] : [])].join("."), { file, text: whole });
      }
    }
  }
  return names;
}

/** The names a file uses. In the guide, those are the variables and outputs its commands and `code` name. */
export function used(file: string, text: string): Set<string> {
  if (!TERRAFORM_FILE.test(file)) {
    return new Set([
      ...[...text.matchAll(/-var[ =]'?([\w-]+)=/g)].map((match) => `var.${match[1]}`),
      ...[...text.matchAll(/terraform output(?:[ \t]+-[\w-]+)*[ \t]+(\w+)/g)].map((match) => `output.${match[1]}`),
      ...[...text.matchAll(/`(\w+)`/g)].flatMap((match) => [`var.${match[1]}`, `output.${match[1]}`]),
    ]);
  }
  const masked = code(text);
  return new Set([
    ...[...masked.matchAll(/(?<![\w.-])((?:var|local|module)\.[A-Za-z_][\w-]*)/g)].map((match) => match[1]),
    ...[...masked.matchAll(/(?<![\w.-])((?:data\.)?[a-z][a-z0-9]*_\w+\.[A-Za-z_][\w-]*)/g)].map((match) => match[1]),
    ...[...masked.matchAll(/^[ \t]*provider[ \t]*=[ \t]*([\w-]+(?:\.[\w-]+)?)/gm)].map((match) => `provider.${match[1]}`),
  ]);
}

/** Why a file add wanted to write was left out. */
interface Unfit {
  file: string;
  /** Names it uses that the project's Terraform does not have. */
  missing: string[];
  /** Names it declares that the project's Terraform has already. */
  taken: string[];
}

/**
 * The files among `wanted` that the project's Terraform cannot take. A file
 * left out takes its own names with it, so what uses those is left out too.
 */
function unfitFiles(
  ours: ReadonlyMap<string, string>,
  wanted: ReadonlyMap<string, string>,
  foundation: ReadonlyMap<string, string>,
): Unfit[] {
  const known = declared(foundation);
  const kept = new Map(wanted);
  const unfit: Unfit[] = [];
  for (let settled = false; !settled;) {
    settled = true;
    const project = declared(new Map([...ours, ...kept].filter(([file]) => TERRAFORM_FILE.test(file))));
    for (const [file, text] of kept) {
      const before = ours.get(file);
      const had = before === undefined ? new Set<string>() : used(file, before);
      const missing = [...used(file, text)].filter((name) => !had.has(name) && known.has(name) && !project.has(name))
        // `name` in the guide is a variable or an output; one of the two is enough.
        .filter((name) => TERRAFORM_FILE.test(file) || !project.has(name.replace(/^(var|output)\./, (kind) => (kind === "var." ? "output." : "var."))));
      const taken = before !== undefined || !TERRAFORM_FILE.test(file) ? [] : [...declared(new Map([[file, text]])).keys()]
        .filter((name) => project.get(name)!.some((other) => other.file !== file));
      if (missing.length + taken.length === 0) continue;
      unfit.push({ file, missing, taken });
      kept.delete(file);
      settled = false;
      break;
    }
  }
  return unfit;
}

/** What the project's Terraform (`present`) lacks for the files left out, by the file Praxis has it in, with what that needs in turn. */
function lacking(unfit: readonly Unfit[], present: ReadonlyMap<string, string>, foundation: ReadonlyMap<string, string>): Map<string, { names: string[]; code: string }> {
  const known = declared(foundation);
  const project = declared(new Map([...present].filter(([file]) => TERRAFORM_FILE.test(file))));
  const out = new Set(unfit.map((item) => item.file));
  const queue = unfit.filter((item) => TERRAFORM_FILE.test(item.file)).flatMap((item) => item.missing);
  const seen = new Set<string>();
  const result = new Map<string, { names: string[]; code: string }>();
  for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
    const declaration = known.get(name)?.[0];
    // A file left out brings its own names once it is written.
    if (seen.has(name) || project.has(name) || !declaration || (out.has(declaration.file) && !present.has(declaration.file))) continue;
    seen.add(name);
    const entry = result.get(declaration.file) ?? { names: [], code: "" };
    result.set(declaration.file, { names: [...entry.names, name], code: entry.code + (entry.code ? "\n" : "") + declaration.text });
    queue.push(...used(declaration.file, declaration.text));
  }
  return result;
}

/** The variables and outputs by their kind, the rest as Terraform writes them. */
const named = (names: readonly string[]): string => names
  .map((name) => name.replace(/^(var|output)\.(.*)/, (_, kind, rest) => `the ${kind === "var" ? "variable" : "output"} ${rest}`))
  .join(", ");

/**
 * Takes what the project's Terraform cannot take out of `results`, with a step
 * for each file and for what it needs. Returns the files left out.
 */
export async function leaveOutUnfit(
  root: string,
  foundation: ReadonlyMap<string, TreeFile>,
  results: Map<string, TreeFile | undefined>,
  added: readonly PlannedContribution[],
  module: string,
  steps: WiringStep[],
): Promise<string[]> {
  const texts = (files: Iterable<[string, TreeFile | undefined]>) => new Map([...files]
    .flatMap(([file, item]): Array<[string, string]> => (item && (TERRAFORM_FILE.test(file) || GUIDE.test(file)) ? [[file, item.contents.toString("utf8")]] : [])));
  const wanted = texts(results);
  if (wanted.size === 0) return [];
  const theirs = texts(foundation);
  const ours = new Map<string, string>();
  for (const folder of new Set([...theirs.keys()].map((file) => path.posix.dirname(file)))) {
    for (const entry of await readdir(path.join(root, folder), { withFileTypes: true }).catch(() => [])) {
      const file = `${folder}/${entry.name}`;
      if (!entry.isDirectory() && (TERRAFORM_FILE.test(file) || GUIDE.test(file))) ours.set(file, await readFile(path.join(root, file), "utf8"));
    }
  }

  const unfit = unfitFiles(ours, wanted, theirs);
  const present = new Map([...ours, ...[...wanted].filter(([file]) => !unfit.some((item) => item.file === file))]);
  for (const [file, needed] of lacking(unfit, present, theirs)) {
    steps.push({
      file, module,
      do: `Add what the steps below need and this project's Terraform does not have: ${named(needed.names)}. If it has one of them under another name, use that name in the steps below instead.`,
      code: needed.code.trimEnd(),
    });
  }
  for (const { file, missing, taken } of unfit) {
    results.delete(file);
    if (ours.has(file)) {
      for (const item of added) {
        if (item.kind !== "patch" || item.path !== file) continue;
        const step = wiringStep({ module: item.module, capability: item.definition.capability, path: file, find: item.find, replacement: item.replacement });
        if (!steps.some((other) => other.file === file && other.code === step.code)) steps.push(step);
      }
      continue;
    }
    const reasons = [
      ...(missing.length > 0 ? [`it uses ${named(missing)}, which this project's Terraform does not have${GUIDE.test(file) ? " (write those places for this project)" : ""}`] : []),
      ...(taken.length > 0 ? [`it declares ${named(taken)}, which this project's Terraform has already (keep one of the two)`] : []),
    ];
    const waiting = [...results].filter(([other, result]) => /\.ya?ml$/.test(other) && result?.contents.includes(`infra/terraform/${path.posix.basename(file)}`)).map(([other]) => other);
    steps.push({
      file, module,
      do: `Create this file. It was left out because ${reasons.join(", and ")}.${waiting.length > 0 ? ` Deploy ${waiting.join(" and ")} only after it is applied.` : ""}`,
      code: wanted.get(file)!.trimEnd(),
    });
  }
  return unfit.map((item) => item.file);
}
