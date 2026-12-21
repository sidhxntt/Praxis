/**
 * The architecture rules of this backend (the Praxis layout contract), checked
 * by `depcruise src --config .dependency-cruiser.cjs` (the `arch` script, run in
 * CI). Each rule's comment says what it protects and how to fix a violation.
 *
 * Layers: src/server.ts and src/app.ts (composition root) → src/http →
 * src/platform → src/config; feature code in src/modules/<feature>; job
 * runtimes in src/jobs. Rule 4 (only src/server.ts reads process.env) is an
 * ESLint rule in eslint.config.js, because it is not an import.
 *
 * Praxis writes this file; change a rule deliberately and say why in review.
 */

/** @type {import("dependency-cruiser").IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "routes-not-repository",
      comment: "Rule 1: routes → service → repository. A route never calls a repository. Fix: call a function in the module's service.ts, which calls the repository.",
      severity: "error",
      from: { path: "^src/modules/[^/]+/routes\\.ts$" },
      to: { path: "^src/modules/[^/]+/repository\\.ts$" },
    },
    {
      name: "no-reverse-layering",
      comment: "Rule 1: dependencies point from routes to service to repository, never back. Fix: move the shared code down a layer, or into schemas.ts.",
      severity: "error",
      from: { path: "^src/modules/[^/]+/(service|repository)\\.ts$" },
      to: { path: "^src/modules/[^/]+/routes\\.ts$" },
    },
    {
      name: "repository-not-service",
      comment: "Rule 1: a repository is data access only; it never calls a service. Fix: let the service call the repository and do the logic itself.",
      severity: "error",
      from: { path: "^src/modules/[^/]+/repository\\.ts$" },
      to: { path: "^src/modules/[^/]+/service\\.ts$" },
    },
    {
      name: "database-only-in-repositories",
      comment: "Rule 1: only a module's repository.ts (and index.ts, which wires it) touches the database. Fix: move the query into repository.ts and call it through service.ts.",
      severity: "error",
      from: { path: "^src/modules/", pathNot: ["^src/modules/[^/]+/(repository|index)\\.ts$", "\\.test\\.ts$"] },
      to: { path: ["^src/platform/database\\.ts$", "^src/generated/", "@prisma/"] },
    },
    {
      name: "module-public-entry-only",
      comment: "Rule 2: a module reaches another module only through its public entry (index.ts). Fix: export what you need from that module's index.ts and import it from there.",
      severity: "error",
      from: { path: "^src/modules/([^/]+)/" },
      to: { path: "^src/modules/[^/]+/", pathNot: ["^src/modules/$1/", "^src/modules/[^/]+/index\\.ts$"] },
    },
    {
      name: "outside-code-uses-public-entry",
      comment: "Rule 2: code outside src/modules (the router, jobs) reaches a module only through its index.ts. Fix: export it from the module's index.ts.",
      severity: "error",
      from: { pathNot: "^src/modules/" },
      to: { path: "^src/modules/[^/]+/", pathNot: "^src/modules/[^/]+/index\\.ts$" },
    },
    {
      name: "foundation-not-modules",
      comment: "Rule 3: config, platform and http never import feature code. The one exception is src/http/router.ts, which mounts each module's router. Fix: pass what the foundation needs in from the composition root.",
      severity: "error",
      from: { path: "^src/(config|platform|http)/", pathNot: "^src/http/router\\.ts$" },
      to: { path: "^src/modules/" },
    },
    {
      name: "config-is-a-leaf",
      comment: "config depends on nothing in the application. Fix: keep config to reading and validating the environment.",
      severity: "error",
      from: { path: "^src/config/" },
      to: { path: "^src/(platform|http|modules|jobs)/|^src/(app|server)\\.ts$" },
    },
    {
      name: "platform-depends-on-config-only",
      comment: "platform adapters may use config only. Fix: keep HTTP and feature logic out of adapters; have the caller pass what the adapter needs.",
      severity: "error",
      from: { path: "^src/platform/" },
      to: { path: "^src/(http|modules|jobs)/|^src/(app|server)\\.ts$" },
    },
    {
      name: "http-not-jobs",
      comment: "the HTTP layer never imports job runtimes. Fix: enqueue through a module's public entry or a platform queue adapter.",
      severity: "error",
      from: { path: "^src/http/" },
      to: { path: "^src/jobs/|^src/(app|server)\\.ts$" },
    },
    {
      name: "modules-use-http-contract-only",
      comment: "a module may use the shared HTTP contract (errors.ts, validation.ts, pagination.ts) but not middleware, the router or the app. Fix: import from those three files only.",
      severity: "error",
      from: { path: "^src/modules/" },
      to: { path: "^src/http/", pathNot: "^src/http/(errors|validation|pagination)\\.ts$" },
    },
    {
      name: "composition-root-not-imported",
      comment: "src/server.ts is the composition root; nothing imports it. Fix: move what you need into the layer it belongs to.",
      severity: "error",
      from: {},
      to: { path: "^src/server\\.ts$" },
    },
    {
      name: "no-circular",
      comment: "Circular imports make start-up order fragile. Fix: move the shared part into a file both can import.",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    // Edges into node_modules and the generated Prisma client are recorded (the rules above
    // need them) but not followed.
    doNotFollow: { path: ["node_modules", "^src/generated/"] },
    exclude: { path: "\\.md$" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      extensions: [".ts", ".js", ".json"],
    },
  },
};
