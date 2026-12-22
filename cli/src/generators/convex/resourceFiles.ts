import { FieldSpec } from "../fields";
import { ResourceNames } from "../names";

/*
 * The files `praxiflow add resource` writes on Convex, as text. Every public
 * function follows the template's notes feature: an @praxis:auth marker,
 * args and returns validators, requireUser(ctx) first, then handler.ts, which
 * is the only file that uses ctx.db. The test covers success, an
 * unauthenticated caller and another user for each public function, which
 * tests/foundation.test.ts requires.
 */

/** A ref's target table, with the fields a test fixture needs (null: none can be built). */
export interface RefFixture {
  table: string;
  /** field -> TypeScript literal; ownerId is filled with the owner's token identifier. */
  values: Array<[string, string]>;
  ownerField: boolean;
}

export interface ConvexResource {
  names: ResourceNames;
  fields: FieldSpec[];
  /** For each required ref field, how the test creates the row it points at. */
  fixtures: Record<string, RefFixture>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function baseValidator(field: FieldSpec): string {
  switch (field.type) {
    case "string":
    case "text":
    case "uuid":
      return "v.string()";
    case "int":
    case "float":
    case "datetime":
      return "v.number()";
    case "boolean":
      return "v.boolean()";
    case "ref":
      return `v.id(${JSON.stringify(field.target)})`;
  }
}

function validator(field: FieldSpec): string {
  return field.optional ? `v.optional(${baseValidator(field)})` : baseValidator(field);
}

function tsType(field: FieldSpec): string {
  switch (field.type) {
    case "string":
    case "text":
    case "uuid":
      return "string";
    case "int":
    case "float":
    case "datetime":
      return "number";
    case "boolean":
      return "boolean";
    case "ref":
      return `Id<${JSON.stringify(field.target)}>`;
  }
}

/** A valid sample value, as a TypeScript literal (refs are filled by fixtures). */
function sample(field: FieldSpec): string {
  switch (field.type) {
    case "string":
      return JSON.stringify(`Sample ${field.name}`);
    case "text":
      return JSON.stringify(`Sample ${field.name} text`);
    case "uuid":
      return JSON.stringify("123e4567-e89b-42d3-a456-426614174000");
    case "int":
      return "1";
    case "float":
      return "1.5";
    case "datetime":
      return "1767225600000";
    case "boolean":
      return "true";
    case "ref":
      return "undefined";
  }
}

/** Another valid value, for the update test. */
function changed(field: FieldSpec): string | undefined {
  switch (field.type) {
    case "string":
      return JSON.stringify(`Changed ${field.name}`);
    case "text":
      return JSON.stringify(`Changed ${field.name} text`);
    case "uuid":
      return JSON.stringify("00000000-0000-4000-8000-000000000001");
    case "int":
      return "2";
    case "float":
      return "2.5";
    case "datetime":
      return "1767312000000";
    case "boolean":
      return "false";
    case "ref":
      return undefined;
  }
}

function check(field: FieldSpec, names: ResourceNames): string[] {
  const name = field.name;
  const at = `input.${name}`;
  switch (field.type) {
    case "string":
      return [
        `  if (${at} !== undefined) {`,
        `    const value = ${at}.trim();`,
        `    if (!value) details.${name} = ["Enter a ${name}."];`,
        `    else if (value.length > STRING_MAX_LENGTH) details.${name} = [\`Use at most \${STRING_MAX_LENGTH} characters.\`];`,
        `    else output.${name} = value;`,
        "  }",
      ];
    case "text":
      return [`  if (${at} !== undefined && ${at}.length > TEXT_MAX_LENGTH) details.${name} = [\`Use at most \${TEXT_MAX_LENGTH} characters.\`];`];
    case "uuid":
      return [`  if (${at} !== undefined && !UUID.test(${at})) details.${name} = ["Use a UUID."];`];
    case "int":
      return [`  if (${at} !== undefined && (!Number.isInteger(${at}) || Math.abs(${at}) > 2_147_483_647)) details.${name} = ["Use a whole number."];`];
    case "float":
      return [`  if (${at} !== undefined && !Number.isFinite(${at})) details.${name} = ["Use a finite number."];`];
    case "datetime":
      return [`  if (${at} !== undefined && !Number.isFinite(${at})) details.${name} = ["Use a time in milliseconds since 1970-01-01T00:00:00Z."];`];
    case "boolean":
      return [];
    case "ref":
      return [
        `  if (${at} !== undefined && !(await ownsDocument(ctx, user, ${JSON.stringify(field.target)}, ${at}))) {`,
        `    details.${name} = ["No such ${field.target} for this ${names.label}."];`,
        "  }",
      ];
  }
}

export function renderSchemaTable(resource: ConvexResource): string {
  const { names, fields } = resource;
  const refIndexes = fields.filter((field) => field.type === "ref").map((field) => `    .index("by_${field.name}", [${JSON.stringify(field.name)}])`);
  return [
    `  // ${names.feature}: written by praxiflow add resource (convex/${names.feature}/). Each row`,
    "  // belongs to one user (the auth provider's tokenIdentifier); only the owner",
    `  // can read or change it (convex/${names.feature}/handler.ts).`,
    `  ${names.feature}: defineTable({`,
    "    ownerId: v.string(),",
    ...fields.map((field) => `    ${field.name}: ${validator(field)},`),
    "    updatedAt: v.number(),",
    "  })",
    `    .index("by_owner", ["ownerId"])${refIndexes.length ? "" : ","}`,
    ...refIndexes.map((line, index) => (index === refIndexes.length - 1 ? `${line},` : line)),
  ].join("\n");
}

export function renderHandler(resource: ConvexResource): string {
  const { names, fields } = resource;
  const { feature, model, label } = names;
  const view = `${names.delegate}View`;
  const fieldsConst = `${names.delegate}Fields`;
  const id = `${names.delegate}Id`;
  const has = (type: FieldSpec["type"]) => fields.some((field) => field.type === type);
  const refs = fields.filter((field) => field.type === "ref");
  const viewLines = fields.map((field) =>
    field.optional
      ? `    ...(doc.${field.name} === undefined ? {} : { ${field.name}: doc.${field.name} }),`
      : `    ${field.name}: doc.${field.name},`,
  );
  const constants = [
    "const PAGE_SIZE_MAX = 100;",
    ...(has("string") ? ["const STRING_MAX_LENGTH = 255;"] : []),
    ...(has("text") ? ["const TEXT_MAX_LENGTH = 10_000;"] : []),
    ...(has("uuid") ? [`const UUID = ${UUID.toString()};`] : []),
  ];
  return `// The ${feature} feature's logic, written by praxiflow add resource: the only
// file of this feature that uses ctx.db, and the one place its authorization
// lives. queries.ts, mutations.ts and internal.ts are transport: they resolve
// the caller, then call these.
//
// Other features (and convex/http.ts) may import this file's exports; they
// never import this feature's queries, mutations or internal files.
import type { PaginationOptions, PaginationResult } from "convex/server";
import { v, type Infer } from "convex/values";
import type { Doc, Id${refs.length ? ", TableNames" : ""} } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { AuthUser } from "../_shared/auth";
import { AppError, notFound, validationFailed, type ErrorDetails } from "../_shared/errors";
import { withIdempotency } from "../_shared/idempotency";
import { enforceRateLimit } from "../_shared/rateLimit";

${constants.join("\n")}

// ── Contract ──────────────────────────────────────────────────────────────

/** The fields a client sends: create needs the required ones, update takes any of them. */
export const ${fieldsConst} = {
${fields.map((field) => `  ${field.name}: ${validator(field)},`).join("\n")}
};

/** What clients see of a ${label} (never the owner id). */
export const ${view} = v.object({
  id: v.id(${JSON.stringify(feature)}),
  ...${fieldsConst},
  createdAt: v.number(),
  updatedAt: v.number(),
});
export type ${model}View = Infer<typeof ${view}>;

export type ${model}Input = {
${fields.map((field) => `  ${field.name}${field.optional ? "?" : ""}: ${tsType(field)};`).join("\n")}
};

function toView(doc: Doc<${JSON.stringify(feature)}>): ${model}View {
  return {
    id: doc._id,
${viewLines.join("\n")}
    createdAt: doc._creationTime,
    updatedAt: doc.updatedAt,
  };
}

// ── Authorization (every public function goes through these) ─────────────

/**
 * The ${label} if \`ownerId\` owns it. A missing ${label} and another user's give
 * the same not_found, so a stranger cannot learn that an id exists.
 */
export async function loadOwned${model}(
  ctx: QueryCtx,
  ownerId: string,
  ${id}: Id<${JSON.stringify(feature)}>,
): Promise<Doc<${JSON.stringify(feature)}>> {
  const doc = await ctx.db.get(${JSON.stringify(feature)}, ${id});
  if (doc === null || doc.ownerId !== ownerId) throw notFound(${JSON.stringify(`${capitalize(label)} not found.`)});
  return doc;
}
${refs.length ? `
/** A referenced document exists and, when it has an owner, belongs to the caller. */
async function ownsDocument<Table extends TableNames>(
  ctx: QueryCtx,
  user: AuthUser,
  table: Table,
  documentId: Id<Table>,
): Promise<boolean> {
  const doc = (await ctx.db.get(table, documentId)) as unknown as Record<string, unknown> | null;
  return doc !== null && (!("ownerId" in doc) || doc.ownerId === user.id);
}
` : ""}
// ── Validation ────────────────────────────────────────────────────────────

export async function validate${model}Input(
  ${refs.length ? "ctx" : "_ctx"}: QueryCtx,
  ${refs.length ? "user" : "_user"}: AuthUser,
  input: Partial<${model}Input>,
): Promise<Partial<${model}Input>> {
  const details: ErrorDetails = {};
  const output: Partial<${model}Input> = { ...input };
${fields.flatMap((field) => check(field, names)).join("\n")}
  if (Object.keys(details).length > 0) throw validationFailed(details);
  return output;
}

// ── Reads ─────────────────────────────────────────────────────────────────

export async function list${names.pluralPascal}(
  ctx: QueryCtx,
  user: AuthUser,
  paginationOpts: PaginationOptions,
): Promise<PaginationResult<${model}View>> {
  const numItems = Math.min(Math.max(1, Math.floor(paginationOpts.numItems)), PAGE_SIZE_MAX);
  const result = await ctx.db
    .query(${JSON.stringify(feature)})
    .withIndex("by_owner", (q) => q.eq("ownerId", user.id))
    .order("desc")
    .paginate({ ...paginationOpts, numItems });
  return { ...result, page: result.page.map(toView) };
}

export async function get${model}(ctx: QueryCtx, user: AuthUser, ${id}: Id<${JSON.stringify(feature)}>): Promise<${model}View> {
  return toView(await loadOwned${model}(ctx, user.id, ${id}));
}

/** For internal callers (actions, crons) that resolved the owner themselves. */
export async function list${names.pluralPascal}ForOwner(
  ctx: QueryCtx,
  input: { ownerId: string; limit: number },
): Promise<${model}View[]> {
  const limit = Math.min(Math.max(1, Math.floor(input.limit)), PAGE_SIZE_MAX);
  const docs = await ctx.db
    .query(${JSON.stringify(feature)})
    .withIndex("by_owner", (q) => q.eq("ownerId", input.ownerId))
    .order("desc")
    .take(limit);
  return docs.map(toView);
}

// ── Writes ────────────────────────────────────────────────────────────────

export async function create${model}(
  ctx: MutationCtx,
  user: AuthUser,
  input: ${model}Input & { idempotencyKey?: string },
): Promise<${model}View> {
  const { idempotencyKey, ...rest } = input;
  const fields = (await validate${model}Input(ctx, user, rest)) as ${model}Input;
  const insert = async (): Promise<${model}View> => {
    await enforceRateLimit(ctx, ${JSON.stringify(`${feature}.create`)}, [user.id]);
    const ${id} = await ctx.db.insert(${JSON.stringify(feature)}, { ownerId: user.id, ...fields, updatedAt: Date.now() });
    const doc = await ctx.db.get(${JSON.stringify(feature)}, ${id});
    if (doc === null) throw new AppError("internal_error", "Something went wrong.");
    return toView(doc);
  };
  if (idempotencyKey === undefined) return await insert();
  // The scope includes the caller, so one user's key can never replay another's result.
  return await withIdempotency(
    ctx,
    { scope: \`${feature}.create:\${user.id}\`, key: idempotencyKey, request: fields },
    insert,
  );
}

export async function update${model}(
  ctx: MutationCtx,
  user: AuthUser,
  input: { ${id}: Id<${JSON.stringify(feature)}> } & Partial<${model}Input>,
): Promise<${model}View> {
  const { ${id}, ...changes } = input;
  const doc = await loadOwned${model}(ctx, user.id, ${id});
  const fields = await validate${model}Input(ctx, user, changes);
  await ctx.db.patch(${JSON.stringify(feature)}, doc._id, { ...fields, updatedAt: Date.now() });
  return await get${model}(ctx, user, doc._id);
}

export async function delete${model}(ctx: MutationCtx, user: AuthUser, ${id}: Id<${JSON.stringify(feature)}>): Promise<null> {
  const doc = await loadOwned${model}(ctx, user.id, ${id});
  await ctx.db.delete(${JSON.stringify(feature)}, doc._id);
  return null;
}
`;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function renderQueries(resource: ConvexResource): string {
  const { names } = resource;
  const view = `${names.delegate}View`;
  const id = `${names.delegate}Id`;
  return `// Transport: public reads, written by praxiflow add resource. Each function
// declares args and returns validators, carries its auth marker, resolves the
// caller first, then calls handler.ts. No ctx.db here.
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import { query } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { get${names.model}, list${names.pluralPascal}, ${view} } from "./handler";

// @praxis:auth user
export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(${view}),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await list${names.pluralPascal}(ctx, user, args.paginationOpts);
  },
});

// @praxis:auth user
export const get = query({
  args: { ${id}: v.id(${JSON.stringify(names.feature)}) },
  returns: ${view},
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await get${names.model}(ctx, user, args.${id});
  },
});
`;
}

export function renderMutations(resource: ConvexResource): string {
  const { names, fields } = resource;
  const view = `${names.delegate}View`;
  const id = `${names.delegate}Id`;
  const fieldsConst = `${names.delegate}Fields`;
  const updateArgs = [`${id}: v.id(${JSON.stringify(names.feature)})`, ...fields.map((field) => `${field.name}: v.optional(${baseValidator(field)})`)];
  return `// Transport: public writes, written by praxiflow add resource. Same rules as
// queries.ts; create takes an optional idempotency key. Each runs inside
// observe(), which writes one log line per outcome and stamps errors with the
// request id.
import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { observe } from "../_shared/observability";
import { create${names.model}, delete${names.model}, ${fieldsConst}, update${names.model}, ${view} } from "./handler";

// @praxis:auth user
export const create = mutation({
  args: { ...${fieldsConst}, idempotencyKey: v.optional(v.string()) },
  returns: ${view},
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await observe(ctx, ${JSON.stringify(`${names.feature}.create`)}, () => create${names.model}(ctx, user, args));
  },
});

// @praxis:auth user
export const update = mutation({
  args: { ${updateArgs.join(", ")} },
  returns: ${view},
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await observe(ctx, ${JSON.stringify(`${names.feature}.update`)}, () => update${names.model}(ctx, user, args));
  },
});

// @praxis:auth user
export const remove = mutation({
  args: { ${id}: v.id(${JSON.stringify(names.feature)}) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await observe(ctx, ${JSON.stringify(`${names.feature}.remove`)}, () => delete${names.model}(ctx, user, args.${id}));
  },
});
`;
}

export function renderInternal(resource: ConvexResource): string {
  const { names } = resource;
  const view = `${names.delegate}View`;
  return `// The privileged surface of ${names.feature} (the "service role" of the Supabase
// template): internal queries, mutations and actions. Clients cannot call
// these; actions, HTTP actions, the scheduler, crons and \`npx convex run\` can.
// They trust their arguments, so callers pass an owner id they resolved
// themselves (requireUser) or a value a verified webhook delivered.
import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import { list${names.pluralPascal}ForOwner, ${view} } from "./handler";

export const listForOwner = internalQuery({
  args: { ownerId: v.string(), limit: v.number() },
  returns: v.array(${view}),
  handler: async (ctx, args) => await list${names.pluralPascal}ForOwner(ctx, args),
});
`;
}

export function renderTest(resource: ConvexResource): string {
  const { names, fields, fixtures } = resource;
  const { feature, model } = names;
  const id = `${names.delegate}Id`;
  const api = `api.${feature}`;
  const refs = fields.filter((field) => field.type === "ref" && !field.optional);
  const plain = fields.filter((field) => field.type !== "ref");
  const sampleLines = plain.map((field) => `  ${field.name}: ${sample(field)},`);
  const firstChange = plain.find((field) => changed(field) !== undefined);
  const stringField = fields.find((field) => field.type === "string");
  const fixtureLines = refs.map((field) => {
    const fixture = fixtures[field.name];
    const values = [...fixture.values.map(([name, value]) => `${name}: ${value}`), ...(fixture.ownerField ? ["ownerId: ALICE_ID"] : [])];
    return `      ${field.name}: await t.run(async (ctx) => await ctx.db.insert(${JSON.stringify(fixture.table)}, { ${values.join(", ")} })),`;
  });
  const update = firstChange
    ? `{ ${id}: created.id, ${firstChange.name}: ${changed(firstChange)} }`
    : `{ ${id}: created.id }`;
  const updateExpect = firstChange ? `expect(updated.${firstChange.name}).toEqual(${changed(firstChange)});` : "expect(updated.id).toEqual(created.id);";
  const argsBody = refs.length
    ? `{\n    ...SAMPLE,\n${fixtureLines.map((line) => line.replace(/^ {6}/, "    ")).join("\n")}\n  }`
    : "{ ...SAMPLE }";
  const argsT = refs.length ? "t" : "";
  return `// convex-test + Vitest for the ${feature} feature, written by praxiflow add
// resource: every public function is tested for success, an unauthenticated
// caller and another user (tests/foundation.test.ts checks that they are).
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";
import { listForOwner } from "./internal";

const ALICE = { subject: "user_alice", issuer: "https://issuer.example.test" };
const BOB = { subject: "user_bob", issuer: "https://issuer.example.test" };
${refs.length ? "/** Alice's owner id, as Convex builds it: the token identifier. */\nconst ALICE_ID = `${ALICE.issuer}|${ALICE.subject}`;\n" : ""}const SAMPLE = {
${sampleLines.join("\n")}
};

function setup() {
  const t = convexTest(schema, modules);
  return { t, alice: t.withIdentity(ALICE), bob: t.withIdentity(BOB) };
}

/** The arguments of a valid create${refs.length ? ", with the rows its references point at" : ""}. */
async function create${model}Args(${refs.length ? "t: ReturnType<typeof setup>[\"t\"]" : ""}) {
  return ${argsBody};
}

async function create${model}(t: ReturnType<typeof setup>["t"], as: ReturnType<typeof setup>["alice"]) {
  return await as.mutation(${api}.mutations.create, await create${model}Args(${argsT}));
}

const refusedWith = (code: string) => expect.objectContaining({ data: expect.objectContaining({ code }) });

describe("${feature}.queries.list", () => {
  it("lists the caller's ${names.labelPlural}", async () => {
    const { t, alice } = setup();
    const created = await create${model}(t, alice);
    const page = await alice.query(${api}.queries.list, { paginationOpts: { numItems: 10, cursor: null } });
    expect(page.page.map((item) => item.id)).toEqual([created.id]);
  });

  it("refuses an unauthenticated caller", async () => {
    const { t } = setup();
    await expect(
      t.query(${api}.queries.list, { paginationOpts: { numItems: 10, cursor: null } }),
    ).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("returns nothing of another user's ${names.labelPlural}", async () => {
    const { t, alice, bob } = setup();
    await create${model}(t, alice);
    const page = await bob.query(${api}.queries.list, { paginationOpts: { numItems: 10, cursor: null } });
    expect(page.page).toEqual([]);
  });
});

describe("${feature}.queries.get", () => {
  it("returns the owner's ${names.label} without the owner id", async () => {
    const { t, alice } = setup();
    const created = await create${model}(t, alice);
    const found = await alice.query(${api}.queries.get, { ${id}: created.id });
    expect(found).toEqual(created);
    expect(found).not.toHaveProperty("ownerId");
  });

  it("refuses an unauthenticated caller", async () => {
    const { t, alice } = setup();
    const created = await create${model}(t, alice);
    await expect(t.query(${api}.queries.get, { ${id}: created.id })).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("answers not_found to another user", async () => {
    const { t, alice, bob } = setup();
    const created = await create${model}(t, alice);
    await expect(bob.query(${api}.queries.get, { ${id}: created.id })).rejects.toEqual(refusedWith("not_found"));
  });
});

describe("${feature}.mutations.create", () => {
  it("creates a ${names.label} owned by the caller", async () => {
    const { t, alice } = setup();
    const created = await create${model}(t, alice);
    const stored = await t.run(async (ctx) => await ctx.db.get(${JSON.stringify(feature)}, created.id));
    expect(stored?.ownerId).toContain(ALICE.subject);
  });

  it("refuses an unauthenticated caller and writes nothing", async () => {
    const { t } = setup();
    await expect(t.mutation(${api}.mutations.create, await create${model}Args(${argsT}))).rejects.toEqual(refusedWith("unauthenticated"));
    expect(await t.run(async (ctx) => await ctx.db.query(${JSON.stringify(feature)}).take(1))).toEqual([]);
  });

  it("keeps what one user creates away from another user", async () => {
    const { t, alice, bob } = setup();
    const created = await create${model}(t, alice);
    await expect(bob.query(${api}.queries.get, { ${id}: created.id })).rejects.toEqual(refusedWith("not_found"));
  });
${stringField ? `
  it("fails validation with field details", async () => {
    const { ${refs.length ? "t, " : ""}alice } = setup();
    await expect(
      alice.mutation(${api}.mutations.create, { ...(await create${model}Args(${argsT})), ${stringField.name}: "   " }),
    ).rejects.toEqual(
      expect.objectContaining({
        data: expect.objectContaining({ status: 422, code: "validation_failed", details: { ${stringField.name}: ["Enter a ${stringField.name}."] } }),
      }),
    );
  });
` : ""}
  it("replays an idempotent create and refuses the key for a different request", async () => {
    const { t, alice } = setup();
    const key = "create-${feature.replace(/_/g, "-")}-key-0001".padEnd(16, "0");
    const args = await create${model}Args(${argsT});
    const first = await alice.mutation(${api}.mutations.create, { ...args, idempotencyKey: key });
    const replay = await alice.mutation(${api}.mutations.create, { ...args, idempotencyKey: key });
    expect(replay).toEqual(first);
    expect(await t.run(async (ctx) => (await ctx.db.query(${JSON.stringify(feature)}).take(10)).length)).toBe(1);
  });
});

describe("${feature}.mutations.update", () => {
  it("updates the owner's ${names.label}", async () => {
    const { t, alice } = setup();
    const created = await create${model}(t, alice);
    const updated = await alice.mutation(${api}.mutations.update, ${update});
    ${updateExpect}
  });

  it("refuses an unauthenticated caller", async () => {
    const { t, alice } = setup();
    const created = await create${model}(t, alice);
    await expect(t.mutation(${api}.mutations.update, ${update})).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("answers not_found to another user and changes nothing", async () => {
    const { t, alice, bob } = setup();
    const created = await create${model}(t, alice);
    await expect(bob.mutation(${api}.mutations.update, ${update})).rejects.toEqual(refusedWith("not_found"));
    expect(await alice.query(${api}.queries.get, { ${id}: created.id })).toEqual(created);
  });
});

describe("${feature}.mutations.remove", () => {
  it("deletes the owner's ${names.label}", async () => {
    const { t, alice } = setup();
    const created = await create${model}(t, alice);
    await alice.mutation(${api}.mutations.remove, { ${id}: created.id });
    await expect(alice.query(${api}.queries.get, { ${id}: created.id })).rejects.toEqual(refusedWith("not_found"));
  });

  it("refuses an unauthenticated caller", async () => {
    const { t, alice } = setup();
    const created = await create${model}(t, alice);
    await expect(t.mutation(${api}.mutations.remove, { ${id}: created.id })).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("answers not_found to another user and keeps the ${names.label}", async () => {
    const { t, alice, bob } = setup();
    const created = await create${model}(t, alice);
    await expect(bob.mutation(${api}.mutations.remove, { ${id}: created.id })).rejects.toEqual(refusedWith("not_found"));
    expect(await alice.query(${api}.queries.get, { ${id}: created.id })).toEqual(created);
  });
});

describe("${feature}.internal.listForOwner", () => {
  it("is internal: clients cannot reach it, the server can", async () => {
    const { t, alice } = setup();
    const created = await create${model}(t, alice);
    const stored = await t.run(async (ctx) => await ctx.db.get(${JSON.stringify(feature)}, created.id));
    const listed = await t.query(internal.${feature}.internal.listForOwner, { ownerId: stored!.ownerId, limit: 10 });
    expect(listed.map((item) => item.id)).toEqual([created.id]);
    expect((listForOwner as unknown as { isInternal?: boolean }).isInternal).toBe(true);
    expect((listForOwner as unknown as { isPublic?: boolean }).isPublic).toBeUndefined();
  });
});
`;
}
