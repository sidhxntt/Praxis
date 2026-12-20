import { ProPraxisConfig } from "../config/schema";

/**
 * Commands that take a freshly generated Pro project from its directory to a running API.
 * Only PostgreSQL runs in Docker; the API itself runs on the host. The generated README
 * repeats the same sequence, and `docker compose up --build` remains the all-in-Docker path.
 */
export function proNextSteps(config: ProPraxisConfig): string[] {
  // The API checks Redis on readiness (Django) or at startup (Go), so start it with PostgreSQL.
  const services = config.pro.resolvedCapabilities.includes("redis-cache")
    ? "postgres redis"
    : "postgres";
  if (config.pro.stack === "python-django") {
    return [
      ...(config.installDependencies ? [] : ["pdm install"]),
      `docker compose up -d --wait ${services}`,
      "pdm run python manage.py migrate",
      "pdm run python manage.py runserver",
    ];
  }
  // go.mod lists direct dependencies only; tidy resolves the rest and writes go.sum.
  const tidy = config.installDependencies ? [] : ["go mod tidy"];
  // The Go API verifies object storage and Elasticsearch, with their Compose credentials, at startup.
  if (config.pro.resolvedCapabilities.some((item) => item === "object-storage" || item === "search")) {
    return [...tidy, "docker compose up --build"];
  }
  return [
    ...tidy,
    `docker compose up -d --wait ${services}`,
    "docker compose run --rm migrate",
    "go run ./cmd/api",
  ];
}

/** The install step that runs during generation when dependencies are installed. */
export function proInstallCommand(config: ProPraxisConfig): { command: string; args: string[] } {
  return config.pro.stack === "python-django"
    ? { command: "pdm", args: ["install"] }
    : { command: "go", args: ["mod", "tidy"] };
}
