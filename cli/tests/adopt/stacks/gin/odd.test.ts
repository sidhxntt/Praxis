import { afterAll, describe, expect, it } from "vitest";
import { findRoutes } from "../../../../src/adopt/stacks/gin/routes";
import { readGoUnits, renamedFunctions } from "../../../../src/adopt/stacks/gin/logic";
import { readSettings } from "../../../../src/adopt/stacks/gin/settings";
import { GoProject } from "../../../../src/adopt/stacks/gin/source";
import { adopt, cleanupScratch } from "../../helpers";
import { shed, withGoose } from "./handAdopted";

/* Odd input: nothing a reader is given may stop it or keep it busy, and odd repositories get an answer. */

afterAll(cleanupScratch);

describe("reading odd Go", () => {
  it.each<[string, string]>([
    ["an empty file", ""],
    ["a file that ends in the middle", "package a\n\nimport (\n\t\"fmt\"\n\nfunc b(c *gin.Context) { if x := y(; ok"],
    ["brackets that do not match", "package a\nfunc a() }}}) ((( [[[ { \"open"],
    ["a merge conflict", "package a\n<<<<<<< HEAD\nfunc a() {}\n=======\nfunc a() int { return 1 }\n>>>>>>> other\n"],
    ["middleware that is made of itself", 'package main\n\nimport "github.com/gin-gonic/gin"\n\nfunc run() {\n\tm := list(m)\n\tm = append(m, m...)\n\to := Options{Middleware: o.Middleware}\n\tr := gin.New()\n\tr.Use(m...)\n\tr.Use(o.Middleware...)\n\tr.Use()\n\tr.GET("/a", h)\n\tr.GET()\n\tr.Group()\n\trun()\n}\n'],
    ["generics, labels and channels", "package a\n\ntype S[T any, K comparable] struct{ m map[K][]T }\n\nfunc (s *S[T, K]) Each(f func(K, []T) bool) {\nouter:\n\tfor k, v := range s.m {\n\t\tselect {\n\t\tcase x := <-c:\n\t\t\tbreak outer\n\t\tdefault:\n\t\t}\n\t\tif !f(k, v) { return }\n\t}\n}\n"],
    ["names JavaScript knows", "package a\n\nfunc constructor() { x.toString = 1; x.y.hasOwnProperty = 2; __proto__() }\n"],
  ])("%s", (_name, source) => {
    const project = new GoProject(new Map([["main.go", source]]), "example.org/app");
    expect(() => {
      findRoutes(project);
      readSettings(project, new Set([""]));
      renamedFunctions(project, new GoProject(new Map([["b.go", source.replace(/run|constructor/g, "other")]]), "example.org/app"));
      readGoUnits("main.go", source, "example.org/app");
    }).not.toThrow();
  });
  it("a long file in little time", () => {
    const source = `package a\n\n${Array.from({ length: 4000 }, (_, index) => `func f${index}(a int) int {\n\tif a > ${index} && b(a) != nil {\n\t\treturn f${(index + 1) % 4000}(a) * ${index}\n\t}\n\treturn a\n}\n`).join("\n")}`;
    const started = Date.now();
    const project = new GoProject(new Map([["a.go", source]]), "example.org/app");
    findRoutes(project);
    renamedFunctions(project, project);
    readGoUnits("a.go", source, "example.org/app");
    expect(Date.now() - started).toBeLessThan(20_000);
  }, 60_000);
});

describe("odd repositories", () => {
  it.each<[string, Record<string, string | null>]>([
    ["a go.mod that says nothing", { "go.mod": "\n" }],
    ["a go.mod without a module line", { "go.mod": "go 1.25\n\nrequire github.com/gin-gonic/gin v1.12.0\n" }],
    ["no main and no migrations", { "cmd/server/main.go": null, migrations: null }],
    ["migrations with odd names", { "migrations/000002_x.up.sql": "SELECT 1;\n", "migrations/99999999999999999999999_big.up.sql": "SELECT 1;\n", "migrations/readme.sql": "" }],
    ["Go that does not parse", { "internal/api/loans.go": "package api\nfunc (((\n" }],
    ["a Dockerfile that is not one", { Dockerfile: "CMD [\"a\", \nENTRYPOINT [}\n" }],
  ])("%s", async (_name, changes) => {
    const { data, exitCode } = await adopt(await shed(changes), "--check");
    expect([0, 1, 2]).toContain(exitCode);
    expect(JSON.stringify(data)).not.toMatch(/TypeError|RangeError|Cannot read/);
  }, 60_000);
  it("goose files that are numbered by date stay so", async () => {
    const goose = withGoose();
    const changes = { ...goose, "internal/store/migrations/00001_init.sql": null, "internal/store/migrations/00002_loans.sql": null, "internal/store/migrations/20990101000000_init.sql": goose["internal/store/migrations/00001_init.sql"]! };
    const { data } = await adopt(await shed(changes), "--check");
    // After the last one, though that is in the future.
    expect(data.changes.files.filter((file: string) => file.endsWith(".sql"))).toEqual(["internal/store/migrations/20990101000001_praxis_core.sql"]);
  }, 60_000);
});
