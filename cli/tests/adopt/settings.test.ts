import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { logicText } from "../../src/adopt/logic";
import { broughtAlong } from "../../src/adopt/stacks/express/settings";

/*
 * An application takes over Praxis's configuration, database adapter and
 * server in stage 3, and with them limits it never had. No answer changes, so
 * only this list says so.
 */

const TEMPLATE = path.resolve(__dirname, "../../templates/server.express/files/typescript/src");
const template = (file: string) => readFileSync(path.join(TEMPLATE, file), "utf8");
const now = (config = template("config/index.ts"), server = template("server.ts")) => new Map([["backend/src/config/index.ts", config], ["backend/src/server.ts", server]]);
const POOL = 'import { PrismaPg } from "@prisma/adapter-pg";\nexport const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });\n';
const lines = (before: Record<string, string>, after = now()) => logicText({ compared: 0, same: 0, moved: 0, unread: [], functions: broughtAlong(new Map(Object.entries(before)), after) }).filter((line) => line.startsWith("  ")).map((line) => line.trim().replace(/ \(backend[^)]*\)\.$/, ""));

describe("what the template's defaults bring along", () => {
  it("lists every limit of the untouched template that the old code did not have", () => {
    expect(lines({ "server/src/db.ts": POOL, "server/src/index.ts": "const server = app.listen(port);\nserver.requestTimeout = 90_000;\nserver.keepAliveTimeout = 65 * 1000;\n" })).toEqual([
      "New number: `DATABASE_STATEMENT_TIMEOUT_MS: 5000`",
      "New number: `DATABASE_CONNECT_TIMEOUT_MS: 5000`",
      "Changed number: `requestTimeout: 90000` is now `HTTP_REQUEST_TIMEOUT_MS: 30000`",
      "Changed number: `headersTimeout: 60000 (Node's own)` is now `HTTP_HEADERS_TIMEOUT_MS: 10000`",
      "Changed number: `keepAliveTimeout: 65000` is now `HTTP_KEEP_ALIVE_TIMEOUT_MS: 5000`",
      "New call: `lifecycle.register(createDatabase())`",
    ]);
  });

  it("says nothing once each one is what it was", () => {
    const config = template("config/index.ts")
      .replace("DATABASE_STATEMENT_TIMEOUT_MS: duration(5_000, 0)", "DATABASE_STATEMENT_TIMEOUT_MS: duration(0, 0)")
      .replace("DATABASE_CONNECT_TIMEOUT_MS: duration(5_000)", "DATABASE_CONNECT_TIMEOUT_MS: z.coerce.number().int().default(0)")
      .replace("HTTP_REQUEST_TIMEOUT_MS: duration(30_000)", "HTTP_REQUEST_TIMEOUT_MS: duration(300_000)")
      .replace("HTTP_HEADERS_TIMEOUT_MS: duration(10_000)", "HTTP_HEADERS_TIMEOUT_MS: duration(60_000)");
    const server = template("server.ts").replace("lifecycle.register(createDatabase(config.database, logger));", "createDatabase(config.database, logger);\n  lifecycle.register({ name: database.name, stop: () => database.stop() });");
    expect(lines({ "src/db.ts": POOL }, now(config, server))).toEqual([]);
  });

  it("lists a proxy the old code trusted and the new one does not: every caller would share one address", () => {
    const trusting = (value: string, config = template("config/index.ts")) => lines({ "src/index.ts": `app.set("trust proxy", ${value});\nserver.requestTimeout = LONG;\nserver.headersTimeout = LONG;\nserver.keepAliveTimeout = LONG;\nawait prisma.$connect();\nconst statement_timeout = 1;\n` }, now(config));
    expect(trusting("1")).toEqual(['Changed text: `trust proxy: 1` is now `TRUSTED_PROXIES: ""`']);
    expect(trusting('"loopback"')).toEqual(['Changed text: `trust proxy: loopback` is now `TRUSTED_PROXIES: ""`']);
    expect(trusting("1", template("config/index.ts").replace(/TRUSTED_PROXIES: .*,\n/, 'TRUSTED_PROXIES: withDefault(z.string(), "1"),\n'))).toEqual([]);
    expect(trusting("false")).toEqual([]);
    expect(trusting("config.PROXIES")).toEqual([]);
  });

  it("leaves alone what the old code decided itself, or what cannot be read", () => {
    const old = { "src/db.ts": `${POOL}const options = { statement_timeout: 8000, connectionTimeoutMillis: 2000 };\nawait prisma.$connect();\n`, "src/index.ts": "server.requestTimeout = config.LONGEST;\nserver.headersTimeout = 10_000;\nserver.keepAliveTimeout = 5000;\n" };
    expect(lines(old)).toEqual([]);
    // Prisma's own engine gives up on a connection after five seconds too.
    expect(lines({ "src/db.ts": "export const prisma = new PrismaClient();\n// new Pool()\n" }).filter((line) => /CONNECT/.test(line))).toEqual([]);
    expect(lines({}, new Map([["src/config/index.ts", "export const config = {};\n"]]))).toEqual([]);
  });
});
