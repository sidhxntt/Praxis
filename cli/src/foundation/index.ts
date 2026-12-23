/**
 * The Praxis 2.0 agent foundation as a library of pure functions: stack
 * descriptors, the architecture record, agent files, enforcement configs,
 * explain and the architecture checks. Commands (sync, explain, doctor
 * --architecture) are wired on top of these elsewhere.
 */
export * from "./types";
export {
  FOLDER_NOTE_FILE,
  isServerlessPlatform,
  isServerStack,
  SERVERLESS_LAYOUT_STATEMENT,
  STACK_DESCRIPTORS,
  stackDescriptor,
} from "./stacks";
export type { GeneratorDescriptor, LayerDescriptor, StackDescriptor } from "./stacks";
export {
  ARCHITECTURE_RECORD_FILE,
  ARCHITECTURE_VERSION,
  ArchitectureInputError,
  architectureRecordJsonSchema,
  architectureRecordSchema,
  architectureSchemaUrl,
  buildArchitectureRecord,
  canonicalArchitectureRecord,
  parseArchitectureRecord,
  serializeArchitectureRecord,
  verifyCommand,
} from "./record";
export type { ArchitectureInput } from "./record";
export {
  changeDecisionFile,
  DECISION_FILE,
  DECISION_TEMPLATE_FILE,
  DECISIONS_DIRECTORY,
  FIRST_DECISION_FILE,
  renderAgentsMd,
  renderChangeDecisionRecord,
  renderArchitectureMd,
  renderClaudeMd,
  renderDecisionRecord,
  renderDecisionTemplate,
  renderFolderNote,
  renderFolderNotes,
  renderFoundationDocs,
} from "./render";
export type { ChangeDecisionOptions, DecisionReason, DecisionRecordOptions, FoundationDocsOptions, RenderOptions } from "./render";
export {
  convexEslintConfig,
  dependencyCruiserConfig,
  enforcementFiles,
  goArchLintConfig,
  importLinterConfig,
  mergeTomlSection,
  readTomlSection,
  renderConvexEslintConfig,
  renderDependencyCruiserConfig,
  renderGoArchLintConfig,
  renderImportLinterConfig,
  supabaseChecks,
} from "./enforcement";
export type {
  ConvexEslintConfig,
  DependencyCruiserConfig,
  DependencyCruiserRule,
  EnforcementFile,
  GoArchLintConfig,
  ImportLinterConfig,
  ImportLinterContract,
  SupabaseCheck,
} from "./enforcement";
export { explain, EXPLAIN_SCHEMA_VERSION } from "./explain";
export type { Explanation } from "./explain";
export {
  CHECK_RULES,
  checkAnchors,
  checkConvexAuthMarkers,
  checkConvexDataAccess,
  checkConvexValidators,
  checkEnvOutsideConfig,
  checkModules,
  checkOutsideLayers,
  checkSupabaseMigrationHeaders,
  checkSupabaseRls,
  checkSupabaseServiceRole,
  checkSupabaseTypes,
  checkSupabaseVerifyJwt,
  compareFindings,
  runArchitectureChecks,
} from "./checks";
export { featureForPath, layerForPath } from "./model";
export { globSource, globToRegExp, matchesAnyGlob, matchesGlob, normalizePath } from "./glob";
