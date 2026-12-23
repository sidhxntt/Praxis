import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { composeProject } from "../../src/composer/compose";
import {
  CloudProvider,
  ProCapability,
  ProStack,
  proCapabilities,
  recommendedProCapabilities,
  resolveProCapabilities,
} from "../../src/config/pro";
import { resolveModules } from "../../src/config/resolver";
import { ProPraxisConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
import { proNextSteps } from "../../src/workflow/proNextSteps";

const templatesRoot = path.resolve("templates");
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function tempRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-pro-stacks-"));
  roots.push(root);
  return root;
}

function proConfig(
  stack: ProStack,
  requested: ProCapability[],
  overrides: Partial<ProPraxisConfig> = {},
): ProPraxisConfig {
  const resolved = resolveProCapabilities(requested);
  return {
    schemaVersion: 2,
    name: "stack-api",
    projectType: "pro-backend",
    pro: {
      stack,
      requestedCapabilities: requested,
      resolvedCapabilities: resolved,
      ...(resolved.includes("terraform") ? { cloud: "aws" as CloudProvider } : {}),
    },
    installDependencies: false,
    initializeGit: false,
    ...overrides,
  };
}

async function generate(stack: ProStack, requested: ProCapability[] = [], cloud?: CloudProvider) {
  const config = proConfig(stack, requested);
  if (cloud) config.pro.cloud = cloud;
  return generateProject(config, { cwd: await tempRoot() });
}

async function snapshot(directory: string, relative = ""): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const entry of await readdir(path.join(directory, relative), { withFileTypes: true })) {
    const name = path.join(relative, entry.name);
    if (entry.isDirectory()) {
      for (const [key, value] of await snapshot(directory, name)) files.set(key, value);
    } else if (name !== "praxis.config.json" && name !== "README.md") {
      // The README and config only restate the capability list; every capability must change
      // something else in the project.
      files.set(name, await readFile(path.join(directory, name), "utf8"));
    }
  }
  return files;
}

describe("F10: every Pro capability writes executable output", () => {
  it.each(["python-django", "go-gin"] as const)(
    "each %s capability changes the composed project beyond its prerequisites",
    async (stack) => {
      const quiet: ProCapability[] = [];
      for (const capability of proCapabilities) {
        const withCapability = proConfig(stack, [capability]);
        const modules = resolveModules(withCapability);
        const withoutCapability: ProPraxisConfig = {
          ...withCapability,
          pro: {
            ...withCapability.pro,
            resolvedCapabilities: withCapability.pro.resolvedCapabilities
              .filter((item) => item !== capability),
          },
        };
        const root = await tempRoot();
        await composeProject(withCapability, modules, { templatesRoot, destination: path.join(root, "with") });
        try {
          await composeProject(withoutCapability, modules, { templatesRoot, destination: path.join(root, "without") });
        } catch {
          continue; // Other modules depend on files this capability writes: it is load-bearing.
        }
        const left = await snapshot(path.join(root, "with"));
        const right = await snapshot(path.join(root, "without"));
        const same = left.size === right.size
          && [...left].every(([name, contents]) => right.get(name) === contents);
        if (same) quiet.push(capability);
      }
      expect(quiet).toEqual([]);
    },
    60_000,
  );

  it("makes Kubernetes-only capabilities imply Kubernetes and cloud ones imply Terraform", () => {
    for (const capability of ["autoscaling", "high-availability", "cloud-secrets"] as const) {
      expect(resolveProCapabilities([capability])).toEqual(["kubernetes", capability]);
    }
    for (const capability of ["edge-protection", "database-resilience", "disaster-recovery"] as const) {
      const resolved = resolveProCapabilities([capability]);
      expect(resolved).toContain("terraform");
      expect(resolved).toContain("kubernetes");
    }
    expect(resolveProCapabilities(["disaster-recovery"])).toContain("disaster-recovery");
    expect(resolveProCapabilities(["terraform"])).not.toContain("disaster-recovery");
  });

  it("never pre-ticks a capability that needs infrastructure the user has not chosen", () => {
    // Kubernetes reliability options are pre-ticked only in the follow-up prompt shown after
    // Kubernetes is chosen; nothing recommended implies Terraform and a cloud account.
    expect(resolveProCapabilities(recommendedProCapabilities)).not.toContain("terraform");
  });

  it.each(["aws", "azure", "gcp"] as const)(
    "writes edge protection, database resilience and disaster recovery for %s",
    async (cloud) => {
      const destination = await generate("go-gin", ["terraform", "disaster-recovery"], cloud);
      const terraform = path.join(destination, "infra/terraform");
      const names = await readdir(terraform);
      expect(names).toEqual(expect.arrayContaining(["edge.tf", "disaster-recovery.tf"]));
      const main = await readFile(path.join(terraform, "main.tf"), "utf8");
      const recovery = await readFile(path.join(terraform, "disaster-recovery.tf"), "utf8");
      const runbook = await readFile(path.join(destination, "docs/disaster-recovery.md"), "utf8");
      expect(runbook).toContain("Restore into the recovery region");
      if (cloud === "aws") {
        expect(main).toMatch(/multi_az\s+= true/);
        expect(main).toMatch(/backup_retention_period\s+= 35/);
        expect(recovery).toContain("aws_db_instance_automated_backups_replication");
        expect(recovery).toContain("aws_ecr_replication_configuration");
      } else if (cloud === "gcp") {
        expect(main).toContain('availability_type = "REGIONAL"');
        expect(recovery).toContain("master_instance_name");
      } else {
        expect(main).toContain('mode                      = "ZoneRedundant"');
        expect(main).toMatch(/geo_redundant_backup_enabled = true/);
        expect(main).toContain("georeplications {");
      }
      const readme = await readFile(path.join(destination, "README.md"), "utf8");
      expect(readme).toContain("## Disaster recovery");

      const withoutRecovery = await generate("go-gin", ["terraform"], cloud);
      expect(await readdir(path.join(withoutRecovery, "infra/terraform")))
        .not.toContain("disaster-recovery.tf");
    },
  );
});

describe("F2: Django connects to PostgreSQL with pooling", () => {
  it("never combines persistent connections with the psycopg pool", async () => {
    const destination = await generate("python-django", [...recommendedProCapabilities]);
    const base = await readFile(path.join(destination, "config/settings/base.py"), "utf8");
    expect(base).toContain('DATABASES = {"default": database_settings(APP_CONFIG.database)}');
    const database = await readFile(path.join(destination, "core/platform/database.py"), "utf8");
    expect(database).toContain('"pool": {"min_size": 1, "max_size": config.pool_max');
    expect(database).not.toMatch(/"CONN_MAX_AGE"\s*:\s*[1-9]/);
    expect(base).not.toMatch(/"CONN_MAX_AGE"\s*:\s*[1-9]/);
    for (const file of ["development.py", "production.py", "test.py"]) {
      expect(await readFile(path.join(destination, "config/settings", file), "utf8"))
        .not.toMatch(/CONN_MAX_AGE\s*[=:]\s*[1-9]/);
    }
  });

  it("runs tests and migration checks against PostgreSQL in generated CI", async () => {
    const destination = await generate("python-django");
    const test = await readFile(path.join(destination, "config/settings/test.py"), "utf8");
    expect(test).not.toContain("sqlite");
    const ci = await readFile(path.join(destination, ".github/workflows/ci.yml"), "utf8");
    expect(ci).toContain("services:");
    expect(ci).toContain("image: postgres:");
    expect(ci).toContain("DJANGO_SETTINGS_MODULE: config.settings.test");
    const makemigrations = ci.indexOf("makemigrations --check");
    expect(makemigrations).toBeGreaterThan(0);
    expect(ci.indexOf("run: pdm run migrate")).toBeGreaterThan(makemigrations);
  });

  it("refuses a production start without a database URL", async () => {
    const destination = await generate("python-django");
    const config = await readFile(path.join(destination, "core/config.py"), "utf8");
    expect(config).toContain('raise ConfigError("DATABASE_URL", "is required in production")');
  });
});

describe("F9: Go dependencies resolve before the first build", () => {
  it("runs go mod tidy as the install step", async () => {
    const runCommand = vi.fn(async () => undefined);
    const config = proConfig("go-gin", [], { installDependencies: true });
    await generateProject(config, { cwd: await tempRoot(), runCommand });
    expect(runCommand).toHaveBeenCalledWith("go", ["mod", "tidy"], expect.any(String));
  });

  it("prints go mod tidy before the API is started", () => {
    const steps = proNextSteps(proConfig("go-gin", []));
    expect(steps[0]).toBe("go mod tidy");
    expect(steps.indexOf("go run ./cmd/api")).toBeGreaterThan(steps.indexOf("docker compose run --rm migrate"));
    expect(proNextSteps(proConfig("go-gin", [], { installDependencies: true }))).not.toContain("go mod tidy");
  });

  it("fails generated CI with a clear message when go.sum is missing", async () => {
    const destination = await generate("go-gin");
    const ci = await readFile(path.join(destination, ".github/workflows/ci.yml"), "utf8");
    const guard = ci.indexOf("go.sum is missing");
    expect(guard).toBeGreaterThan(0);
    expect(ci).toContain("go mod tidy -diff");
    expect(guard).toBeLessThan(ci.indexOf("go mod download"));
    expect(guard).toBeLessThan(ci.indexOf("go vet ./..."));
    expect(ci).not.toContain("@latest");
  });
});

describe("Pro smaller points: local runs, secrets and module path", () => {
  it.each(["python-django", "go-gin"] as const)(
    "keeps credential values out of the %s .env.example",
    async (stack) => {
      const destination = await generate(stack, [...proCapabilities].filter((item) => item !== "terraform"));
      const environment = await readFile(path.join(destination, ".env.example"), "utf8");
      expect(environment).not.toMatch(/\{\{[^}]+\}\}/);
      expect(environment).toContain("OTEL_SERVICE_NAME=stack-api\n");
      for (const line of environment.trim().split("\n")) {
        const [name, value] = [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)];
        // Empty, or empty and quoted with what to set (`KEY="" # ...`), which a secret
        // scanner does not join to the next line.
        if (/(PASSWORD|SECRET|SIGNING_KEY|TOKEN|DSN)$/.test(name)) expect(`${name}=${value.replace(/^"" # .*$/, "")}`).toBe(`${name}=`);
        expect(value).not.toMatch(/:\/\/[^/\s]+:[^@\s]+@/);
      }
    },
  );

  it("lets Django run outside Compose against the published database", async () => {
    const destination = await generate("python-django");
    // Without DATABASE_URL, development connects to the Compose PostgreSQL on localhost:5432.
    expect(await readFile(path.join(destination, ".env.example"), "utf8")).toContain("DATABASE_URL=\n");
    expect(await readFile(path.join(destination, "core/config.py"), "utf8")).toContain('LOCAL_DATABASE_URL = "postgresql://app:app@localhost:5432/app"');
    const compose = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
    expect(compose).toContain('"127.0.0.1:${POSTGRES_PORT:-5432}:5432"');
    expect(proNextSteps(proConfig("python-django", []))).toEqual([
      "pdm install",
      "docker compose up -d --wait postgres",
      "pdm run python manage.py migrate",
      "pdm run python manage.py runserver",
    ]);
    const readme = await readFile(path.join(destination, "README.md"), "utf8");
    expect(readme).toContain("pdm run dev");
  });

  it("derives the Go module path from the project name and documents the rename", async () => {
    const destination = await generate("go-gin");
    expect(await readFile(path.join(destination, "go.mod"), "utf8")).toContain("module example.com/stack-api\n");
    const readme = await readFile(path.join(destination, "README.md"), "utf8");
    expect(readme).toContain("make module MODULE=github.com/your-org/stack-api");
    expect(readme).not.toMatch(/TODO/);
    expect(await readFile(path.join(destination, "Makefile"), "utf8")).toContain("go mod edit -module");
  });
});

describe("F25: dependency updates and pinned actions", () => {
  it.each([
    ["python-django", "pip"],
    ["go-gin", "gomod"],
  ] as const)("writes a Dependabot config for %s", async (stack, ecosystem) => {
    const destination = await generate(stack, ["terraform"], "gcp");
    const dependabot = await readFile(path.join(destination, ".github/dependabot.yml"), "utf8");
    for (const expected of ["github-actions", "docker", ecosystem, "terraform"]) {
      expect(dependabot).toContain(`package-ecosystem: ${expected}`);
    }
    const minimal = await generate(stack);
    expect(await readFile(path.join(minimal, ".github/dependabot.yml"), "utf8"))
      .not.toContain("package-ecosystem: terraform");
  });

  it.each(["python-django", "go-gin"] as const)(
    "pins every GitHub Action in the %s workflow to a commit SHA",
    async (stack) => {
      const destination = await generate(stack);
      const ci = await readFile(path.join(destination, ".github/workflows/ci.yml"), "utf8");
      const uses = [...ci.matchAll(/uses:\s*(\S+)/g)].map((match) => match[1]);
      expect(uses.length).toBeGreaterThan(4);
      for (const action of uses) expect(action).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    },
  );
});
