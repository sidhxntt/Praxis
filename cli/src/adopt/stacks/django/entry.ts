import type { StackEntry } from "../../stack";
import type { DjangoDetected } from "./detect";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** A Django API on its own: Django REST framework and PostgreSQL. */
export const django: StackEntry<DjangoDetected> = {
  id: "django",
  name: "Django",
  priority: 40,
  needs: "Django 6 with Django REST framework, psycopg 3 on PostgreSQL, migrations, and uv or PDM with its lockfile",
  summary: "Django REST framework on PostgreSQL",
  adopts: ({ shape, backend }) => shape === "backend" && backend?.architecture === "server" && backend.stack === "django",
  detected: (kit) => kit.server(["django", "djangorestframework", "python"], {
    stack: { const: "django" },
    apps: { type: "array", items: kit.object({ name: kit.text, label: kit.text, folder: kit.text }) },
    legacyModules: kit.strings,
    settings: kit.nullable,
    accounts: kit.strings,
    readme: { type: "boolean" },
  }),
  describe: ({ versions, app, packageManager, routes, migrations, apps }) => [
    `Django ${versions.django || "of an unknown version"}, Django REST framework ${versions.djangorestframework || "not used"}, Python ${versions.python || "of any version"}, ${packageManager}`,
    `Starts from ${app.entry ?? "an entry file that was not found"}. ${plural(apps.length, "app")}, ${plural(routes.length, "route")} found by reading the code, ${plural(migrations.length, "migration")}.`,
  ],
  manifest: () => "pyproject.toml",
  load: async () => (await import("./index")).DJANGO,
};
