// Reads a website-hero brief: the steps, the picture list, the ```tsx component```,
// then "The full brief of this design".
import path from "node:path";

export function parseBrief(text) {
  const name = text.match(/^Add this "([^"]+)" website hero/m)?.[1];
  if (!name) throw new Error('brief must start with: Add this "<Name>" website hero');
  const componentPath = text.match(/\(for example (components\/[A-Za-z0-9]+\.tsx)\)/)?.[1];
  if (!componentPath) throw new Error("brief does not name its component file");
  const images = [...text.matchAll(/^\s*- (https:\/\/\S+) → public\/(\S+)$/gm)]
    .map(([, url, target]) => ({ url, path: target }));
  const open = text.indexOf("```tsx\n");
  if (open < 0) throw new Error("brief has no ```tsx block");
  const start = open + "```tsx\n".length;
  const close = text.indexOf("\n```", start);
  if (close < 0) throw new Error("brief's ```tsx block is not closed");
  const source = text.slice(start, close + 1);
  const marker = text.indexOf("The full brief of this design");
  const design = marker < 0 ? "" : text.slice(text.indexOf("\n", marker) + 1).replace(/^\s+/, "");
  return { name, component: path.basename(componentPath, ".tsx"), images, source, design };
}
