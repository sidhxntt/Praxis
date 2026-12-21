/**
 * Same input twice → identical bytes, for every output of the foundation
 * library (the repository-wide determinism guarantee).
 */
import { describe, expect, it } from "vitest";
import {
  buildArchitectureRecord,
  enforcementFiles,
  explain,
  renderFoundationDocs,
  runArchitectureChecks,
  serializeArchitectureRecord,
  supabaseChecks,
} from "../../src/foundation";
import { DECISION, INPUTS, KINDS } from "./fixtures";

function everything(kind: (typeof KINDS)[number]): string {
  const record = buildArchitectureRecord(INPUTS[kind]);
  const parts: string[] = [serializeArchitectureRecord(record)];
  const docs = renderFoundationDocs(record, { projectName: "shop", decision: DECISION });
  for (const path of Object.keys(docs)) parts.push(`--- ${path}\n${docs[path]}`);
  for (const file of enforcementFiles(record)) parts.push(`--- ${file.path}\n${file.contents}`);
  if (kind === "supabase") parts.push(JSON.stringify(supabaseChecks(record)));
  const paths = [...record.layers.flatMap((layer) => layer.paths), ...Object.keys(record.anchors)].map((path) => path.replace(/\*+/g, "x"));
  for (const path of paths) parts.push(JSON.stringify(explain(record, record.root ? `${record.root}/${path}` : path)));
  parts.push(JSON.stringify(runArchitectureChecks(record, { "src/x.ts": "process.env.A", "convex/x.ts": "", "x.py": "os.getenv('A')" })));
  return parts.join("\n");
}

describe("determinism", () => {
  it.each(KINDS)("%s: the same input twice gives identical bytes", (kind) => {
    const first = everything(kind);
    const second = everything(kind);
    expect(Buffer.from(second).equals(Buffer.from(first))).toBe(true);
    expect(first.length).toBeGreaterThan(5000);
  });

  it("feature order and duplicate features do not change the record", () => {
    const a = buildArchitectureRecord({ ...INPUTS.express, features: ["users", "orders"] });
    const b = buildArchitectureRecord({ ...INPUTS.express, features: ["orders", "users", "orders"] });
    expect(serializeArchitectureRecord(a)).toBe(serializeArchitectureRecord(b));
  });
});
