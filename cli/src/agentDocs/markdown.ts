/** Inline code. */
export function code(value: string): string {
  return value.includes("`") ? `\`\` ${value} \`\`` : `\`${value}\``;
}

export function table(headers: string[], rows: string[][]): string {
  const cell = (value: string) => value.replace(/\|/g, "\\|").replace(/\n/g, " ");
  return [
    `| ${headers.map(cell).join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
  ].join("\n");
}

export function fence(language: string, lines: string[]): string {
  return `\`\`\`${language}\n${lines.join("\n")}\n\`\`\``;
}

export function bullets(items: string[]): string {
  return items.map((item) => `- ${item}`).join("\n");
}

/** Joins sections with one blank line and ends the document with a newline. */
export function document(sections: Array<string | undefined | false>): string {
  return `${sections.filter((section): section is string => !!section).join("\n\n")}\n`;
}

export function list(values: string[]): string {
  if (values.length <= 1) return values.join("");
  return `${values.slice(0, -1).join(", ")} and ${values[values.length - 1]}`;
}
