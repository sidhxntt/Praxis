/**
 * Feature generators (spec 10.2) for every backend: Express, Django, Gin,
 * Convex and Supabase (Convex adds `add function` and `add internal`,
 * patterns 3.9; Supabase adds `add function` and `add rpc`):
 *
 *   praxiflow add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]
 *   praxiflow add endpoint <module> <METHOD> <path>
 *   praxiflow add job <module> <name> [--schedule "0 3 * * *"]
 *   praxiflow add migration <name>
 *
 * Each reads the layout from praxis.architecture.json, refuses before writing
 * anything when it would overwrite a file or cannot find an anchor (exit code
 * 4), and is deterministic. The CLI (lifecycle/cli.ts) and the MCP tools
 * (add_resource, add_endpoint, add_job, add_migration) call these functions
 * with the same inputs and get the same result.
 */
export { generateResource } from "./resource";
export type { ResourceOptions } from "./resource";
export { generateEndpoint, ENDPOINT_METHODS, operationName, parseEndpoint } from "./endpoint";
export { generateJob, checkSchedule } from "./job";
export type { JobOptions } from "./job";
export { generateMigration } from "./migration";
export {
  generateSupabaseFunction,
  generateSupabaseJob,
  generateSupabaseMigration,
  generateSupabaseResource,
  generateSupabaseRpc,
} from "./supabase/generators";
export type { SupabaseTools } from "./supabase/tools";
export { generateFunction, generateInternal } from "./function";
export type { FunctionOptions } from "./function";
export { GeneratorPostError } from "./shared";
export type { GeneratorOptions } from "./shared";
export { defaultPrismaTools } from "./tools";
export type { PrismaTools } from "./tools";
export { FIELD_TYPES, FIELD_TYPE_HELP, parseFields } from "./fields";
export { buildGeneratorSchema, formatGeneratorSchema, GENERATOR_OUTPUT_VERSION, GENERATOR_SCHEMA_OUTPUTS, isGeneratorSchemaOutput } from "./schema";
export { GENERATOR_KINDS, GeneratorError, generatorErrorDocument, isGeneratorKind } from "./types";
export type { GeneratorChange, GeneratorErrorCode, GeneratorKind, GeneratorResult, GeneratorSummary } from "./types";
