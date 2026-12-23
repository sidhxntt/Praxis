import { spawnSync } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyAnswers } from "../../src/cli/answers";
import {
  backendScriptRunner,
  BUN_VERSION_GUARD,
  DEFAULT_PACKAGE_MANAGER_VERSIONS,
  installFrozen,
  lockfileName,
  usableToolVersion,
  workspaceInstallFiles,
  writePackageManagerPin,
} from "../../src/composer/packageManagers";
import {
  LegacyPraxisConfig,
  PackageManager,
  PACKAGE_MANAGERS,
  ProjectType,
  validateConfig,
} from "../../src/config/schema";
import { generateProject, GenerateOptions } from "../../src/generator/generate";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

/** A release per manager that differs from every default, so a test sees which one won. */
const INSTALLED: Record<PackageManager, string> = {
  npm: "10.9.4",
  pnpm: "10.34.10",
  yarn: "1.22.19",
  bun: "1.2.23",
};

type Input = Partial<LegacyPraxisConfig> & { projectType: ProjectType; packageManager: PackageManager };

function configFor(input: Input): LegacyPraxisConfig {
  const { projectType } = input;
  return validateConfig({
    schemaVersion: 3,
    name: `pin-${projectType}-${input.packageManager}`,
    language: "typescript",
    ...(projectType !== "backend" ? { frontend: { framework: "next", styling: "tailwind-shadcn" } } : {}),
    ...(projectType !== "frontend"
      ? { backend: { framework: "express", database: "postgres", auth: "none", cache: "none" } }
      : {}),
    deployment: projectType === "frontend"
      ? ["docker", "vercel"]
      : projectType === "backend" ? ["docker", "railway", "render"] : ["docker", "vercel", "railway", "render"],
    ...input,
    installDependencies: false,
    initializeGit: false,
  }) as LegacyPraxisConfig;
}

async function generate(input: Input, options: GenerateOptions = {}): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-pin-"));
  roots.push(root);
  return generateProject(configFor(input), {
    cwd: root,
    // The installed tool, unless a test says otherwise: the output must not
    // depend on the machine running the tests.
    findExecutable: (name) => `/usr/bin/${name}`,
    readToolVersion: (name) => INSTALLED[name as PackageManager],
    ...options,
  });
}

async function json(file: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
}

async function exists(file: string): Promise<boolean> {
  return access(file).then(() => true, () => false);
}

async function filesNamed(root: string, pattern: RegExp): Promise<string[]> {
  const found: string[] = [];
  const pending = [root];
  while (pending.length > 0) {
    const directory = pending.pop()!;
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) pending.push(full);
      else if (pattern.test(entry.name)) found.push(full);
    }
  }
  return found.sort();
}

const projectTypes: ProjectType[] = ["fullstack", "backend", "frontend"];
const cases = PACKAGE_MANAGERS.flatMap((packageManager) =>
  projectTypes.map((projectType) => ({ packageManager, projectType })));

describe("packageManager pin", () => {
  it.each(cases)("pins $packageManager in the $projectType install root, records it and guards the major", async ({ packageManager, projectType }) => {
    const output = await generate({ projectType, packageManager });
    const version = INSTALLED[packageManager];
    const major = version.split(".")[0];

    const root = await json(path.join(output, "package.json"));
    expect(root.packageManager).toBe(`${packageManager}@${version}`);
    expect(root.engines).toMatchObject({ [packageManager]: `${major}.x` });
    // The pin lives at the install root only.
    if (projectType === "fullstack") {
      for (const workspace of ["frontend", "backend"]) {
        const member = await json(path.join(output, workspace, "package.json"));
        expect(member.packageManager, workspace).toBeUndefined();
      }
    }

    // Only npm needs engine-strict to refuse another major: pnpm and Yarn 1
    // enforce the root package's engines themselves, Bun reads neither.
    const npmrc = path.join(output, ".npmrc");
    expect(await exists(npmrc)).toBe(packageManager === "npm");
    if (packageManager === "npm") expect(await readFile(npmrc, "utf8")).toMatch(/^engine-strict=true$/m);

    const record = await json(path.join(output, "praxis.config.json"));
    expect(record.packageManagerVersion).toBe(version);

    const readme = await readFile(path.join(output, "README.md"), "utf8");
    expect(readme).toContain(`\`${packageManager}@${version}\``);
    expect(readme).toContain(`engines.${packageManager}: "${major}.x"`);
  });

  it.each(cases)("installs the pinned $packageManager in every $projectType Dockerfile and in CI", async ({ packageManager, projectType }) => {
    const output = await generate({ projectType, packageManager });
    const version = INSTALLED[packageManager];
    const dockerfiles = await filesNamed(output, /^Dockerfile(\.|$)/);
    expect(dockerfiles.length).toBeGreaterThan(0);
    const setup = {
      npm: `npm install --global npm@${version}`,
      pnpm: "corepack enable",
      yarn: "corepack enable",
      bun: `npm install --global bun@${version}`,
    }[packageManager];
    for (const file of dockerfiles) {
      const text = await readFile(file, "utf8");
      const name = path.relative(output, file);
      expect(text, name).toContain(`# The package manager is ${packageManager}@${version}`);
      expect(text, name).toMatch(new RegExp(`(RUN |&& )${setup.replace(/[.@]/g, "\\$&")}\\n`));
      expect(text, name).not.toMatch(/bun@1\b(?!\.)/);
      expect(text, name).not.toContain("PACKAGE_MANAGER");
    }

    const ci = await readFile(path.join(output, ".github/workflows/ci.yml"), "utf8");
    expect(ci).toContain(`  PACKAGE_MANAGER: ${packageManager}\n`);
    expect(ci).toContain(`  PACKAGE_MANAGER_VERSION: ${version}\n`);
    expect(ci).toContain("        if: env.PACKAGE_MANAGER == 'npm'\n        run: npm install --global \"npm@$PACKAGE_MANAGER_VERSION\"\n");
    expect(ci).toMatch(/uses: oven-sh\/setup-bun@\S+ # \S+\n {8}with:\n {10}bun-version: \$\{\{ env\.PACKAGE_MANAGER_VERSION \}\}\n/);
    expect(ci).toContain(`        run: ${installFrozen(packageManager)}\n`);
  });

  it("uses the default release when the tool is not installed, without running anything", async () => {
    const readToolVersion = vi.fn(() => "9.9.9");
    const output = await generate(
      { projectType: "backend", packageManager: "pnpm" },
      { findExecutable: () => undefined, readToolVersion },
    );
    expect(readToolVersion).not.toHaveBeenCalled();
    expect((await json(path.join(output, "package.json"))).packageManager)
      .toBe(`pnpm@${DEFAULT_PACKAGE_MANAGER_VERSIONS.pnpm}`);
    expect((await json(path.join(output, "praxis.config.json"))).packageManagerVersion)
      .toBe(DEFAULT_PACKAGE_MANAGER_VERSIONS.pnpm);
  });

  it("keeps the recorded release, so a regenerated project pins the same one", async () => {
    const readToolVersion = vi.fn(() => "12.0.0");
    const output = await generate(
      { projectType: "fullstack", packageManager: "pnpm", packageManagerVersion: "9.15.9" },
      { readToolVersion },
    );
    expect(readToolVersion).not.toHaveBeenCalled();
    expect((await json(path.join(output, "package.json"))).packageManager).toBe("pnpm@9.15.9");
    expect((await json(path.join(output, "package.json"))).engines).toEqual({ pnpm: "9.x" });
  });

  it.each([
    { packageManager: "yarn" as const, reported: "4.5.1" },
    { packageManager: "bun" as const, reported: "1.3.0-canary.12+abc" },
    { packageManager: "npm" as const, reported: undefined },
  ])("falls back to the default when $packageManager reports $reported", async ({ packageManager, reported }) => {
    // With --no-install, Yarn 2+ is not refused: it is simply not the pin.
    const output = await generate({ projectType: "backend", packageManager }, { readToolVersion: () => reported });
    expect((await json(path.join(output, "package.json"))).packageManager)
      .toBe(`${packageManager}@${DEFAULT_PACKAGE_MANAGER_VERSIONS[packageManager]}`);
  });

  it("keeps every default exact, and Yarn's on Yarn 1", () => {
    for (const packageManager of PACKAGE_MANAGERS) {
      expect(DEFAULT_PACKAGE_MANAGER_VERSIONS[packageManager]).toMatch(/^\d+\.\d+\.\d+$/);
    }
    expect(DEFAULT_PACKAGE_MANAGER_VERSIONS.yarn).toMatch(/^1\./);
  });

  it("reads usable versions only", () => {
    expect(usableToolVersion("pnpm", "10.34.10\n")).toBe("10.34.10");
    expect(usableToolVersion("npm", "v11.17.0")).toBe("11.17.0");
    expect(usableToolVersion("yarn", "1.22.22")).toBe("1.22.22");
    expect(usableToolVersion("yarn", "4.5.1")).toBeUndefined();
    expect(usableToolVersion("bun", "1.3.0-canary.1")).toBeUndefined();
    expect(usableToolVersion("bun", undefined)).toBeUndefined();
  });

  it("validates a recorded release", () => {
    const base = { ...configFor({ projectType: "backend", packageManager: "yarn" }) };
    expect(() => validateConfig({ ...base, packageManagerVersion: "1.22" })).toThrow(/exact release/);
    expect(() => validateConfig({ ...base, packageManagerVersion: "^1.22.0" })).toThrow(/exact release/);
    expect(() => validateConfig({ ...base, packageManagerVersion: "4.5.1" })).toThrow(/not Yarn 1/);
    expect(() => validateConfig({ ...base, packageManagerVersion: "1.22.22" })).not.toThrow();
  });

  it("drops the recorded release when an answer flag changes the package manager", () => {
    const base = { name: "acme", projectType: "backend", packageManager: "pnpm", packageManagerVersion: "10.34.10" };
    expect(applyAnswers({}, base).packageManagerVersion).toBe("10.34.10");
    expect(applyAnswers({ packageManager: "pnpm" }, base).packageManagerVersion).toBe("10.34.10");
    expect(applyAnswers({ packageManager: "npm" }, base).packageManagerVersion).toBeUndefined();
  });
});

describe("deploy files install from the lockfile (Vercel, Render)", () => {
  it.each(cases.filter(({ projectType }) => projectType !== "backend"))(
    "Vercel runs the frozen $packageManager install for a $projectType project",
    async ({ packageManager, projectType }) => {
      const output = await generate({ projectType, packageManager });
      const vercel = await json(path.join(output, projectType === "fullstack" ? "frontend/vercel.json" : "vercel.json"));
      expect(vercel.installCommand).toBe(installFrozen(packageManager));
      expect(vercel.installCommand).toMatch(/^(npm ci|(pnpm|yarn|bun) install --frozen-lockfile)$/);
    },
  );

  it.each(PACKAGE_MANAGERS)("Render builds a backend-only %s project at its root with a frozen install", async (packageManager) => {
    const output = await generate({ projectType: "backend", packageManager });
    const render = await readFile(path.join(output, "render.yaml"), "utf8");
    expect(render).toContain(`    buildCommand: ${installFrozen(packageManager)} && ${packageManager} run build\n`);
    expect(render).toContain(`    startCommand: NODE_ENV=production ${packageManager} run start\n`);
    expect(render).toContain(`    preDeployCommand: ${packageManager} run migrate\n`);
    expect(render).not.toMatch(/rootDir|buildFilter/);
  });

  it.each(PACKAGE_MANAGERS)("Render builds a full-stack %s backend from the workspace root", async (packageManager) => {
    const output = await generate({ projectType: "fullstack", packageManager });
    const render = await readFile(path.join(output, "render.yaml"), "utf8");
    const run = backendScriptRunner(configFor({ projectType: "fullstack", packageManager }));
    // The root holds the lockfile and the install policy, so no rootDir.
    expect(render).not.toContain("rootDir");
    expect(render).toContain(
      `    buildCommand: ${installFrozen(packageManager, { workspace: "backend" })} && ${run} build\n`,
    );
    expect(render).toContain(`    startCommand: NODE_ENV=production ${run} start\n`);
    expect(render).toContain(`    preDeployCommand: ${run} migrate\n`);
    const paths = ["backend/**", ...workspaceInstallFiles(packageManager)];
    expect(render).toContain(`    buildFilter:\n      paths:\n${paths.map((item) => `        - ${item}\n`).join("")}`);
    expect(paths).toContain(lockfileName(packageManager));
    expect(render.includes(`      - key: BUN_VERSION\n        value: "${INSTALLED.bun}"\n`)).toBe(packageManager === "bun");
  });
});

describe("Railway builds from the root that holds the lockfile", () => {
  it.each(PACKAGE_MANAGERS)("filters a full-stack %s service to the backend and watches the root install files", async (packageManager) => {
    const output = await generate({ projectType: "fullstack", packageManager });
    const railway = await readFile(path.join(output, ".railway/railway.ts"), "utf8");
    const run = backendScriptRunner(configFor({ projectType: "fullstack", packageManager }));
    expect(railway).not.toContain("rootDirectory");
    const watch = ["/backend/**", ...workspaceInstallFiles(packageManager).map((file) => `/${file}`)];
    expect(railway).toContain(
      `    build: {\n      buildCommand: "${run} build",\n      // Deploy only when the backend or a root install file changes.\n      watchPatterns: [${watch.map((item) => JSON.stringify(item)).join(", ")}],\n    },\n`,
    );
    expect(railway).toContain(`    start: "${run} start",\n`);
    expect(railway).toContain(`    preDeploy: "${run} migrate",\n`);
    // Railpack installs pnpm, Yarn and Bun with a frozen lockfile by itself;
    // npm needs to be told.
    expect(railway.includes('RAILPACK_NODE_NPM_INSTALL: "npm ci",')).toBe(packageManager === "npm");
    expect(railway).toContain(`(${packageManager}@${INSTALLED[packageManager]})`);
  });

  it.each(PACKAGE_MANAGERS)("keeps a backend-only %s service on plain commands", async (packageManager) => {
    const output = await generate({ projectType: "backend", packageManager });
    const railway = await readFile(path.join(output, ".railway/railway.ts"), "utf8");
    expect(railway).toContain(`    build: "${packageManager} run build",\n    start: "${packageManager} run start",\n`);
    expect(railway).not.toMatch(/rootDirectory|watchPatterns/);
    expect(railway.includes('RAILPACK_NODE_NPM_INSTALL: "npm ci",')).toBe(packageManager === "npm");
  });

  it("runs backend scripts in the backend workspace from the root", () => {
    const fullstack = (packageManager: PackageManager) =>
      backendScriptRunner(configFor({ projectType: "fullstack", packageManager }));
    expect(fullstack("npm")).toBe("npm run --workspace backend");
    expect(fullstack("pnpm")).toBe("pnpm --filter ./backend run");
    expect(fullstack("yarn")).toBe("yarn workspace pin-fullstack-yarn-backend run");
    // bun run --filter does not pass SIGTERM on to the server; --cwd does.
    expect(fullstack("bun")).toBe("bun run --cwd backend");
    expect(backendScriptRunner(configFor({ projectType: "backend", packageManager: "bun" }))).toBe("bun run");
  });
});

/** Runs a package.json script line as a lifecycle script runs it, with the given user agent. */
function runScript(command: string, cwd: string, userAgent: string | undefined) {
  const env = { ...process.env };
  delete env.npm_config_user_agent;
  if (userAgent !== undefined) env.npm_config_user_agent = userAgent;
  return spawnSync("sh", ["-c", command], { cwd, env, encoding: "utf8" });
}

describe("Bun refuses another major locally (root preinstall)", () => {
  it.each(cases)("writes the guard for $packageManager only, at the $projectType install root", async ({ packageManager, projectType }) => {
    const output = await generate({ projectType, packageManager });
    const root = await json(path.join(output, "package.json"));
    const scripts = root.scripts as Record<string, string>;
    if (packageManager === "bun") {
      expect(scripts.preinstall).toBe(BUN_VERSION_GUARD);
      // It leads the scripts, so a reader sees it first.
      expect(Object.keys(scripts)[0]).toBe("preinstall");
      const readme = await readFile(path.join(output, "README.md"), "utf8");
      expect(readme).toContain("`preinstall` script");
      expect(readme).not.toContain("nothing stops another release locally");
    } else {
      expect(scripts.preinstall).toBeUndefined();
    }
    if (projectType === "fullstack") {
      for (const workspace of ["frontend", "backend"]) {
        const member = await json(path.join(output, workspace, "package.json"));
        expect((member.scripts as Record<string, string>).preinstall, workspace).toBeUndefined();
      }
    }
  });

  it.each(["fullstack", "backend", "frontend"] as const)("passes the pinned major and refuses another Bun major with a clear message (%s)", async (projectType) => {
    const output = await generate({ projectType, packageManager: "bun" });
    const guard = ((await json(path.join(output, "package.json"))).scripts as Record<string, string>).preinstall;
    // INSTALLED.bun is 1.2.23, so engines.bun is 1.x.
    for (const agent of ["bun/1.2.23 npm/? node/v24.3.0 linux x64", "bun/1.3.14 npm/? node/v24.3.0 darwin arm64"]) {
      const result = runScript(guard, output, agent);
      expect(result.status, `${agent}: ${result.stderr}`).toBe(0);
      expect(result.stderr).toBe("");
    }
    const refused = runScript(guard, output, "bun/2.0.1 npm/? node/v24.3.0 linux x64");
    expect(refused.status).toBe(1);
    expect(refused.stderr.trim()).toBe(
      "This project pins bun@1.2.23 and installs only with Bun 1.x (engines.bun in package.json), not Bun 2.0.1. Install the pinned release: https://bun.sh/docs/installation",
    );
    expect(runScript(guard, output, "bun/0.8.1 npm/? node/v20.0.0 linux x64").status).toBe(1);
    // Only Bun is checked: another package manager, or none, passes.
    expect(runScript(guard, output, "npm/11.17.0 node/v24.3.0 linux x64 workspaces/false").status).toBe(0);
    expect(runScript(guard, output, undefined).status).toBe(0);
  });

  it("follows the pin when engines.bun is raised", async () => {
    const output = await generate({ projectType: "backend", packageManager: "bun" });
    const packagePath = path.join(output, "package.json");
    const packageJson = await json(packagePath);
    packageJson.engines = { bun: "2.x" };
    await writeFile(packagePath, JSON.stringify(packageJson));
    const guard = (packageJson.scripts as Record<string, string>).preinstall;
    expect(runScript(guard, output, "bun/2.0.1 npm/? node/v24.3.0 linux x64").status).toBe(0);
    expect(runScript(guard, output, "bun/1.3.14 npm/? node/v24.3.0 linux x64").status).toBe(1);
  });

  it("refuses to overwrite a preinstall script the project already has", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-pin-"));
    roots.push(root);
    await writeFile(path.join(root, "package.json"), JSON.stringify({ name: "x", scripts: { preinstall: "echo hi" } }));
    await expect(writePackageManagerPin(root, configFor({ projectType: "backend", packageManager: "bun" })))
      .rejects.toThrow(/already has a "preinstall" script/);
  });

  it("keeps the guard free of characters a shell or the Bun shell would expand", () => {
    expect(BUN_VERSION_GUARD).toMatch(/^node -e ".*"$/);
    const body = BUN_VERSION_GUARD.slice('node -e "'.length, -1);
    expect(body).not.toMatch(/["$`\\]/);
  });
});

/** The Dockerfile's `RUN node -e` line, joined as Docker joins continuation lines. */
function lockCheckCommand(dockerfile: string): string | undefined {
  const joined = dockerfile.replace(/\\\n/g, "");
  return joined.split("\n").find((line) => line.startsWith("RUN node -e "))?.slice("RUN ".length);
}

const YARN_LOCK = `# THIS IS AN AUTOGENERATED FILE. DO NOT EDIT THIS FILE DIRECTLY.
# yarn lockfile v1


"@types/node@*", "@types/node@22.20.7":
  version "22.20.7"
  resolved "https://registry.yarnpkg.com/@types/node/-/node-22.20.7.tgz#abc"
  dependencies:
    undici-types "~6.21.0"

cors@2.8.6:
  version "2.8.6"

undici-types@~6.21.0:
  version "6.21.0"
`;

describe("Yarn checks every workspace against yarn.lock", () => {
  // A backend-only Express project is one package (its own CI, server.express): Yarn's frozen
  // install already compares its package.json with yarn.lock, so it needs no workspace check.
  it.each(cases.filter(({ projectType }) => projectType !== "backend"))("CI runs yarn check --integrity after the $packageManager $projectType install", async ({ packageManager, projectType }) => {
    const output = await generate({ projectType, packageManager });
    const ci = await readFile(path.join(output, ".github/workflows/ci.yml"), "utf8");
    // Every Flow CI file is the same text: the step runs only for Yarn.
    expect(ci).toContain(
      `        run: ${installFrozen(packageManager)}\n      - name: Check yarn.lock matches every workspace\n`,
    );
    expect(ci).toMatch(/ {8}if: env\.PACKAGE_MANAGER == 'yarn'\n {8}run: \|\n {10}if ! yarn check --integrity; then\n {12}echo "::error file=yarn\.lock::[^\n]+"\n {12}exit 1\n {10}fi\n {6}- name: Lint\n/);
    // The 1.x agent files of a frontend project list the check only where it runs; an Express
    // project's agent files come from its architecture record, which lists commands, not CI steps.
    if (projectType === "frontend") {
      const agents = await readFile(path.join(output, "AGENTS.md"), "utf8");
      expect(agents.includes("| Check yarn.lock matches every workspace | yarn.lock matches every workspace's package.json"))
        .toBe(packageManager === "yarn");
    }
  });

  it.each(cases)("only a full-stack Yarn image checks its workspace's manifest ($packageManager, $projectType)", async ({ packageManager, projectType }) => {
    const output = await generate({ projectType, packageManager });
    for (const file of await filesNamed(output, /^Dockerfile(\.|$)/)) {
      const text = await readFile(file, "utf8");
      const name = path.relative(output, file);
      const command = lockCheckCommand(text);
      if (packageManager === "yarn" && projectType === "fullstack") {
        const workspace = name.split(path.sep)[0];
        expect(command, name).toContain(`fs.readFileSync("${workspace}/package.json", "utf8")`);
        // After the workspace manifest is copied, before the install.
        const check = text.indexOf("RUN node -e ");
        expect(check, name).toBeGreaterThan(text.indexOf(`COPY ${workspace}/package.json ./${workspace}/`));
        expect(check, name).toBeLessThan(text.indexOf("yarn install --frozen-lockfile"));
      } else {
        expect(command, name).toBeUndefined();
      }
    }
    const readme = await readFile(path.join(output, "README.md"), "utf8");
    expect(readme.includes("CI therefore also runs `yarn check --integrity`"))
      .toBe(packageManager === "yarn" && projectType === "fullstack");
  });

  it.each(["backend", "frontend"])("the %s image's check passes a complete yarn.lock and refuses a missing entry", async (workspace) => {
    const output = await generate({ projectType: "fullstack", packageManager: "yarn" });
    const command = lockCheckCommand(await readFile(path.join(output, workspace, workspace === "backend" ? "Dockerfile" : "Dockerfile.frontend"), "utf8"))!;
    expect(command).toBeDefined();
    const context = await mkdtemp(path.join(os.tmpdir(), "praxis-yarn-check-"));
    roots.push(context);
    await mkdir(path.join(context, workspace));
    const manifest = (dependencies: Record<string, string>) =>
      writeFile(path.join(context, workspace, "package.json"), JSON.stringify({
        name: `acme-${workspace}`,
        version: "0.1.0",
        dependencies,
        devDependencies: { "@types/node": "22.20.7" },
        optionalDependencies: { "local-tool": "link:../tools/local" },
      }));
    const run = () => spawnSync("sh", ["-c", command], { cwd: context, encoding: "utf8" });

    // No yarn.lock: the check passes and the next step reports the missing file.
    await manifest({ cors: "2.8.6" });
    expect(run().status).toBe(0);

    // CRLF line endings, as a Windows checkout may write them.
    await writeFile(path.join(context, "yarn.lock"), YARN_LOCK.replace(/\n/g, "\r\n"));
    expect(run().status).toBe(0);
    await writeFile(path.join(context, "yarn.lock"), YARN_LOCK);
    const complete = run();
    expect(complete.status, complete.stderr).toBe(0);

    // A new dependency, and a changed range, that yarn.lock does not pin.
    await manifest({ cors: "2.8.5", "left-pad": "1.3.0" });
    const stale = run();
    expect(stale.status).toBe(1);
    expect(stale.stderr.trim()).toBe(
      `yarn.lock has no entry for cors@2.8.5, left-pad@1.3.0 from ${workspace}/package.json. Run yarn install at the repository root and commit yarn.lock.`,
    );
  });
});
