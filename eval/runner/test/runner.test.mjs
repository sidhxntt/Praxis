// The runner's pieces that can be checked without running anything: the
// prompt, the agent command, the arms' launch descriptors and the overlay
// helpers.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ALLOWED_TOOLS, CLAUDE_CODE_VERSION, PRAXIS_MCP_TOOLS, agentCommand, allowedToolsFor, credentials, mcpConfig } from "../src/agent.mjs";
import { applyOverlay, helpers } from "../src/overlay.mjs";
import { promptFor } from "../src/run.mjs";
import { IMAGE_TAG, MCP_CONFIG_PATH, PRAXIS_CLI_ROOT, SANDBOXES, dockerRunArgs, praxisMcpServer, writeMcpConfig } from "../src/sandbox.mjs";
import { ARM_IDS, arm, shapeOf } from "../../arms/index.mjs";
import { nodeLaunch, postgresLaunch } from "../../arms/common.mjs";
import { loadTask } from "../src/tasks.mjs";

test("the prompt carries the task, the contract and the environment", () => {
  const task = loadTask("d2-background-job");
  const prompt = promptFor(task);
  assert.match(prompt, /background job/i);
  assert.match(prompt, /ORDER_TTL_SECONDS=3/);
  assert.match(prompt, /GET \/api\/v1\/orders\/:id after ORDER_TTL_SECONDS/);
  assert.match(prompt, /Hidden tests check the contract over HTTP/);
});

test("a sequence step's prompt replaces the task's own", () => {
  const task = loadTask("seq-orders-core");
  const prompt = promptFor(task, { step: task.steps[1] });
  assert.match(prompt, /receipt/i);
  assert.ok(!prompt.includes("Eight changes to the orders API"), "the step, not the whole sequence");
});

test("a step is told its own slice of the contract and nothing a later step will ask for", () => {
  for (const id of ["seq-orders-core", "seq-orders-growth"]) {
    const task = loadTask(id);
    // The whole contract is the union of the steps', so nothing is graded at
    // the end that no step ever asked for.
    assert.deepEqual(
      [...task.contract.endpoints].sort(),
      [...new Set(task.steps.flatMap((step) => step.contract.endpoints))].sort(),
      `${id}: the task contract is the union of the steps'`,
    );

    const first = promptFor(task, { step: task.steps[0] });
    for (const endpoint of task.steps[0].contract.endpoints) assert.ok(first.includes(endpoint), `${id}: step 1 is told its own line`);
    for (const step of task.steps.slice(1)) {
      for (const endpoint of step.contract.endpoints) {
        assert.ok(!first.includes(endpoint), `${id}: step 1 must not mention ${step.id}'s endpoint`);
      }
    }
    // The general rules and the start command still reach every step.
    for (const rule of task.contract.rules) assert.ok(first.includes(rule), `${id}: the general rules reach step 1`);
    assert.ok(first.includes(task.contract.start), `${id}: step 1 is told how the app is run`);
  }

  // seq-orders-core's quota step is the only one that names ORDER_CREATE_LIMIT,
  // so it is the only one told the value the graded run sets.
  const core = loadTask("seq-orders-core");
  assert.ok(!promptFor(core, { step: core.steps[0] }).includes("ORDER_CREATE_LIMIT"), "step 1 learns nothing about the quota step's variable");
  assert.match(promptFor(core, { step: core.steps.at(-1) }), /ORDER_CREATE_LIMIT=25/);
});

test("the agent command pins the version, the model and the limits", () => {
  const command = agentCommand({ prompt: "do the task", model: "test-model-id", maxTurns: 40, mcpConfig: "/run/mcp.json", allowedTools: ALLOWED_TOOLS });
  assert.equal(command[0], "claude");
  assert.ok(command.includes("--print"));
  assert.deepEqual(command.slice(command.indexOf("--model"), command.indexOf("--model") + 2), ["--model", "test-model-id"]);
  assert.deepEqual(command.slice(command.indexOf("--max-turns"), command.indexOf("--max-turns") + 2), ["--max-turns", "40"]);
  assert.ok(command.includes("--strict-mcp-config"));
  assert.equal(command.at(-1), "do the task", "the prompt is the last argument");
  assert.match(CLAUDE_CODE_VERSION, /^\d+\.\d+\.\d+$/);
});

test("the agent command refuses to run without a pinned model", () => {
  assert.throws(() => agentCommand({ prompt: "x", maxTurns: 10 }), /--model is required/);
  assert.throws(() => agentCommand({ prompt: "x", model: "m", maxTurns: 0 }), /maxTurns/);
});

test("credentials come from the API key or the subscription token, never both silently", () => {
  assert.equal(credentials({}).kind, "none");
  assert.equal(credentials({ ANTHROPIC_API_KEY: "x" }).kind, "api-key");
  assert.equal(credentials({ CLAUDE_CODE_OAUTH_TOKEN: "x" }).kind, "subscription");
  assert.equal(credentials({ CLAUDE_CODE_OAUTH_TOKEN: "x", ANTHROPIC_API_KEY: "y" }).variable, "CLAUDE_CODE_OAUTH_TOKEN");
});

test("the MCP configuration runs the project's own Praxis tools", () => {
  const config = mcpConfig(["node", "/repo/cli/dist/index.js"]);
  assert.deepEqual(config.mcpServers.praxis, { command: "node", args: ["/repo/cli/dist/index.js", "mcp"] });
});

test("only an arm with the MCP server is allowed to call it", () => {
  assert.deepEqual(allowedToolsFor(), ALLOWED_TOOLS);
  assert.deepEqual(allowedToolsFor({ mcp: false }), ALLOWED_TOOLS);
  assert.deepEqual(allowedToolsFor({ mcp: true }), [...ALLOWED_TOOLS, PRAXIS_MCP_TOOLS]);
  // Headless mode denies what is not listed, so arm C would otherwise be arm D
  // with instruction files.
  assert.ok(allowedToolsFor({ mcp: true }).includes("mcp__praxis"));
});

test("the Praxis MCP server is reachable inside the container", () => {
  const published = praxisMcpServer({ praxisVersion: "1.4.6" });
  assert.deepEqual(published.command, ["npx", "--yes", "praxiflow@1.4.6"]);
  assert.deepEqual(published.mounts, [], "the published package needs nothing from the host");

  // The 2.0 build is not on npm, so its package is mounted at a fixed path.
  const built = praxisMcpServer({ praxisVersion: "2.0" });
  assert.deepEqual(built.command, ["node", `${PRAXIS_CLI_ROOT}/dist/index.js`]);
  const targets = built.mounts.map((mount) => mount.target);
  assert.ok(targets.includes(`${PRAXIS_CLI_ROOT}/dist`), targets.join(" "));
  assert.ok(targets.includes(`${PRAXIS_CLI_ROOT}/package.json`));
  assert.ok(targets.includes(`${PRAXIS_CLI_ROOT}/templates`));
  assert.ok(targets.includes("/opt/node_modules"), "the five dependencies resolve from the workspace root");
  assert.ok(built.mounts.every((mount) => mount.readOnly === true), "nothing the agent runs can write to the package");
  assert.ok(!targets.some((target) => target.includes("/src") || target.includes("/tests")), "the repository's own source stays out of the container");

  assert.throws(() => praxisMcpServer({ praxisVersion: "2.0", cliEntry: "/nowhere/dist/index.js" }), /does not exist/);
});

test("the docker arguments mount the repository, the MCP configuration and the package", () => {
  const runDir = mkdtempSync(join(tmpdir(), "p7-mcp-"));
  const written = writeMcpConfig(runDir, mcpConfig(["node", `${PRAXIS_CLI_ROOT}/dist/index.js`]));
  assert.equal(written.containerPath, MCP_CONFIG_PATH);
  assert.equal(JSON.parse(readFileSync(written.path, "utf8")).mcpServers.praxis.args.at(-1), "mcp");

  const server = praxisMcpServer({ praxisVersion: "2.0" });
  const command = agentCommand({
    prompt: "do it",
    model: "test-model-id",
    maxTurns: 10,
    mcpConfig: written.containerPath,
    allowedTools: allowedToolsFor({ mcp: true }),
  });
  const args = dockerRunArgs({
    command,
    repo: join(runDir, "repo"),
    env: { ANTHROPIC_API_KEY: "x", CI: "true" },
    name: "Praxis-Eval-GF-Bookings-C-R1",
    mounts: [written.mount, ...server.mounts],
  });

  const volumes = args.filter((_, index) => args[index - 1] === "--volume");
  assert.ok(volumes.includes(`${join(runDir, "repo")}:/workspace`), volumes.join("\n"));
  assert.ok(volumes.includes(`${written.path}:${MCP_CONFIG_PATH}:ro`), "the configuration the container reads is a path inside it");
  assert.ok(volumes.some((volume) => volume.endsWith(`:${PRAXIS_CLI_ROOT}/dist:ro`)), volumes.join("\n"));
  // The configuration names a command that the mounts make real.
  const configured = JSON.parse(readFileSync(written.path, "utf8")).mcpServers.praxis;
  assert.ok(volumes.some((volume) => volume.endsWith(`:${configured.args[0].replace(/\/index\.js$/, "")}:ro`)), `nothing mounts ${configured.args[0]}`);
  assert.deepEqual(args.slice(args.indexOf("--name"), args.indexOf("--name") + 2), ["--name", "praxis-eval-gf-bookings-c-r1"]);
  assert.ok(args.includes(IMAGE_TAG));
  assert.ok(args.indexOf(IMAGE_TAG) < args.indexOf("claude"), "the image comes before the command");
  for (const key of ["ANTHROPIC_API_KEY", "CI"]) assert.ok(args.includes(key), `${key} is passed by name, never by value`);
  assert.ok(!args.includes("x"), "the credential's value never reaches the argument list");
  assert.ok(args.includes("--allowed-tools"));
  assert.match(args[args.indexOf("--allowed-tools") + 1], /mcp__praxis/);
});

test("every arm resolves, with a shape per Praxis version", () => {
  assert.deepEqual(ARM_IDS, ["a", "b", "c", "d"]);
  assert.equal(shapeOf("a"), "bare");
  assert.equal(shapeOf("b"), "bare");
  assert.equal(shapeOf("c"), "praxis");
  assert.equal(shapeOf("c", { praxisVersion: "1.4.6" }), "praxis-1x");
  assert.equal(shapeOf("d", { praxisVersion: "1.4.6" }), "praxis-1x");
  assert.throws(() => arm("z"), /unknown arm/);
  assert.deepEqual(SANDBOXES, ["docker", "host"]);
});

test("the launch descriptors install development dependencies and bind the port", () => {
  for (const id of ARM_IDS) assert.equal(typeof arm(id).setup, "function", `${id} has a setup`);

  const node = nodeLaunch();
  const install = node.steps.find((step) => step.name === "install");
  assert.ok(install.command.includes("--include=dev"), "NODE_ENV=production must not drop the type definitions");
  assert.deepEqual(node.start.command, ["npm", "start"]);
  assert.equal(node.env.PORT, "{{port}}");
  assert.equal(node.database, null);

  const pnpm = nodeLaunch({ packageManager: "pnpm", healthPath: "/health-check" });
  assert.ok(pnpm.steps[0].command.includes("--prod=false"));
  assert.equal(pnpm.healthPath, "/health-check");

  const postgres = postgresLaunch({ env: { JWT_SIGNING_KEY: "{{secret}}" } });
  assert.deepEqual(postgres.database, { kind: "postgres" });
  assert.equal(postgres.env.DATABASE_URL, "{{databaseUrl}}");
  assert.equal(postgres.env.JWT_SIGNING_KEY, "{{secret}}");
  assert.deepEqual(postgres.steps.map((step) => step.name), ["install", "build", "migrate"]);
  assert.equal(postgres.steps.find((step) => step.name === "build").optional, false, "a build that fails is a failed run, not a warning");
});

test("every arm's adapter is one the grader accepts", async () => {
  const { validateAdapter } = await import("../../grader/src/adapter.mjs");
  for (const id of ARM_IDS) {
    for (const praxisVersion of ["2.0", "1.4.6"]) {
      const adapter = arm(id).adapter({ praxisVersion });
      assert.deepEqual(validateAdapter(adapter), [], `${id}@${praxisVersion}: ${JSON.stringify(adapter)}`);
      assert.match(adapter.name, /^arm-[a-d]-/);
    }
  }
});

test("overlay helpers insert, replace and refuse to guess", async () => {
  const repo = mkdtempSync(join(tmpdir(), "p7-overlay-"));
  mkdirSync(join(repo, "src", "http"), { recursive: true });
  writeFileSync(join(repo, "src", "http", "router.ts"), [
    'import { Router } from "express";',
    "// @praxis:imports",
    "",
    "/**",
    ' *   import { createOrdersRouter } from "../modules/orders/index.js";',
    " *   router.use(createOrdersRouter(deps));",
    " */",
    "export function createApiRouter(deps) {",
    "  const router = Router();",
    "  // @praxis:routes",
    "  return router;",
    "}",
  ].join("\n"));
  writeFileSync(join(repo, "package.json"), `${JSON.stringify({ scripts: { start: "node ." } }, null, 2)}\n`);

  const tools = helpers(repo);
  assert.equal(tools.mountPraxisModule("orders", "createOrdersRouter"), true);
  const router = readFileSync(join(repo, "src", "http", "router.ts"), "utf8");
  const lines = router.split("\n");
  assert.equal(lines.filter((line) => line.trim() === 'import { createOrdersRouter } from "../modules/orders/index.js";').length, 1, "the example in the comment is not counted as the import");
  assert.equal(lines.filter((line) => line.trim() === "router.use(createOrdersRouter(deps));").length, 1);
  assert.equal(tools.mountPraxisModule("orders", "createOrdersRouter"), false, "mounting twice changes nothing");

  tools.insertBefore("src/http/router.ts", "// @praxis:routes", 'router.get("/x", handler);');
  assert.match(readFileSync(join(repo, "src", "http", "router.ts"), "utf8"), /\n {2}router\.get\("\/x", handler\);\n {2}\/\/ @praxis:routes/);
  assert.throws(() => tools.insertBefore("src/http/router.ts", "// @praxis:missing", "x"), /no anchor line/);
  assert.throws(() => tools.replace("package.json", "not there", "x"), /does not contain/);

  tools.script("verify-eval", "node ./verify.mjs");
  assert.equal(JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).scripts["verify-eval"], "node ./verify.mjs");

  await assert.rejects(applyOverlay(join(repo, "nowhere"), { repo, shape: "bare" }), /does not exist/);
});
