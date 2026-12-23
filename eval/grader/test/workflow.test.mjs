import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "yaml";
import { evaluateExpression, planJob, shouldRunStep, splitShellWords, substitute, UNKNOWN } from "../src/lib/workflow.mjs";

test("expressions: env comparisons, || and &&, status functions", () => {
  const env = { PACKAGE_MANAGER: "npm" };
  assert.equal(evaluateExpression("env.PACKAGE_MANAGER == 'npm'", { env }), true);
  assert.equal(evaluateExpression("env.PACKAGE_MANAGER == 'pnpm' || env.PACKAGE_MANAGER == 'yarn'", { env }), false);
  assert.equal(evaluateExpression("${{ env.PACKAGE_MANAGER != 'bun' }}", { env }), true);
  assert.equal(evaluateExpression("always()", { env }), true);
  assert.equal(evaluateExpression("github.ref == 'refs/heads/main'", { env }), UNKNOWN);
  assert.equal(evaluateExpression("false && github.ref == 'x'", { env }), false);
  assert.equal(evaluateExpression("true || github.ref == 'x'", { env }), true);
  assert.equal(evaluateExpression("!(env.MISSING == '')", { env }), false);
});

test("step conditions: implicit success() and failures", () => {
  assert.equal(shouldRunStep(undefined, { env: {}, jobFailed: false }), true);
  assert.equal(shouldRunStep(undefined, { env: {}, jobFailed: true }), false);
  assert.equal(shouldRunStep("env.A == 'x'", { env: { A: "x" }, jobFailed: true }), false);
  assert.equal(shouldRunStep("always()", { env: {}, jobFailed: true }), true);
  assert.equal(shouldRunStep("failure()", { env: {}, jobFailed: true }), true);
  assert.equal(shouldRunStep("github.event_name == 'push'", { env: {}, jobFailed: false }), UNKNOWN);
});

test("substitute resolves env and reports other contexts", () => {
  assert.deepEqual(substitute("npm@${{ env.V }}", { V: "11" }), { value: "npm@11", unresolved: [] });
  assert.deepEqual(substitute("echo ${{ github.sha }}", {}).unresolved, ["${{ github.sha }}"]);
});

test("docker options split like a shell", () => {
  assert.deepEqual(splitShellWords('--health-cmd "pg_isready -U app -d app" --health-interval 5s'), ["--health-cmd", "pg_isready -U app -d app", "--health-interval", "5s"]);
});

const WORKFLOW = parse(`
env:
  PACKAGE_MANAGER: npm
jobs:
  check:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:17-alpine
        env: { POSTGRES_PASSWORD: app }
        options: >-
          --health-cmd "pg_isready -U app"
    steps:
      - uses: actions/checkout@abc
      - uses: actions/setup-node@def
        with: { node-version: 22 }
      - run: npm ci
      - uses: gitleaks/gitleaks-action@123
        env: { GITHUB_TOKEN: "\${{ secrets.GITHUB_TOKEN }}" }
      - name: Praxis doctor
        run: npx praxiflow@1.4.6 doctor
      - uses: some/action@1
      - uses: ./.github/actions/setup
      - uses: docker/login-action@1
        with: { password: "\${{ secrets.TOKEN }}" }
  mac:
    runs-on: macos-latest
    steps: [{ run: echo hi }]
  sast:
    runs-on: ubuntu-latest
    container: { image: "semgrep/semgrep:1" }
    steps: [{ run: semgrep scan }]
`);

test("plans: services, node image, skipped steps and stand-ins", () => {
  const plan = planJob({ jobId: "check", job: WORKFLOW.jobs.check, workflowEnv: WORKFLOW.env, emulate: { "./.github/actions/setup": { commands: ["pnpm install"] } } });
  assert.equal(plan.runnable, true);
  assert.match(plan.image, /^node:22\./);
  assert.equal(plan.services[0].image, "postgres:17-alpine");
  assert.deepEqual(plan.services[0].options, ["--health-cmd", "pg_isready -U app"]);
  assert.deepEqual(plan.steps.map((step) => step.action), ["builtin", "builtin", "run", "skip", "skip", "skip", "run", "skip"]);
  assert.match(plan.steps[7].reason, /secrets/);
  assert.match(plan.steps[3].reason, /check 5/);
  assert.match(plan.steps[4].reason, /Praxis tool/);
  assert.match(plan.steps[5].reason, /not emulated/);
  assert.deepEqual(plan.steps[6].commands, ["pnpm install"]);
});

test("plans: non-Linux runners are not runnable; job containers are used", () => {
  assert.equal(planJob({ jobId: "mac", job: WORKFLOW.jobs.mac }).runnable, false);
  assert.equal(planJob({ jobId: "sast", job: WORKFLOW.jobs.sast }).image, "semgrep/semgrep:1");
});
