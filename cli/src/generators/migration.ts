import { ChangeSet } from "./changes";
import { checkMigrationName } from "./names";
import { generatorClock, migrationsNamed, nextMigrationTimestamp } from "./prisma";
import { ginMigration } from "./gin";
import { folders, isConvexProject, loadGeneratorProject } from "./project";
import { generateConvexMigration } from "./convex/generate";
import { alreadyExists, finish, GeneratorOptions } from "./shared";
import { isSupabaseProject } from "./supabase/project";
import { GeneratorResult } from "./types";
import { generateDjangoMigration, isDjango } from "./django";

/**
 * `praxiflow add migration <name>` on Express: an empty Prisma migration,
 * prisma/migrations/<timestamp>_<name>/migration.sql, with a header that
 * says how it is applied. The folder name is deterministic (see
 * nextMigrationTimestamp), and a name is used once.
 */
export async function generateMigration(name: string, options: GeneratorOptions = {}): Promise<GeneratorResult> {
  if (await isSupabaseProject(options.cwd ?? process.cwd())) {
    return (await import("./supabase/generators")).generateSupabaseMigration(name, options);
  }
  const project = await loadGeneratorProject(options.cwd ?? process.cwd(), "migration");
  if (isDjango(project)) return generateDjangoMigration(project, name, options);
  if (isConvexProject(project)) return generateConvexMigration(project, name, options);
  const migration = checkMigrationName(name);
  if (project.record.architecture === "server" && project.record.stack === "gin") return ginMigration(project, migration, options);
  const changes = new ChangeSet(project.root, project.served);
  const migrationsDir = project.path(project.migrations);
  const existing = await folders(changes.absolute(migrationsDir));
  const reused = migrationsNamed(existing, migration);
  if (reused.length) {
    throw alreadyExists(`${migrationsDir}/${reused[0]}`, "A migration name is used once; choose another name for a new migration.");
  }
  const folder = `${migrationsDir}/${nextMigrationTimestamp(existing, options.now ?? generatorClock())}_${migration}`;
  const file = `${folder}/migration.sql`;
  const migrate = project.record.commands.migrate ?? "prisma migrate deploy";
  await changes.create(file, [
    `-- Migration ${migration}, written by praxiflow add migration.`,
    "--",
    "-- Write the SQL below. Migrations run in folder order, once each, with:",
    `--   ${migrate}`,
    "-- Never edit a migration that may have been applied somewhere: add a new one.",
    `-- Keep ${project.schema} in step: CI fails when the migrated database and the schema differ.`,
    "",
  ].join("\n"));
  return finish("migration", project, changes, options, {
    module: null,
    summary: { migration: folder },
    notes: [],
    nextSteps: [
      `Write the SQL in ${file}, and change ${project.path(project.schema)} to match.`,
      `Apply it: ${migrate}`,
      `Check the project: ${project.record.commands.verify}`,
    ],
  });
}
