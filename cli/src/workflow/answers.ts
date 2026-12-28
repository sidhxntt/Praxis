import { Capability, CloudProvider, resolveCapabilities, ServerlessPlatform } from "../config/capabilities";
import { PraxisConfig, validateConfig } from "../config/schema";
import {
  Architecture,
  DeploymentTargetV4,
  Environment,
  FrontendFrameworkV4,
  FrontendLanguage,
  PackageManagerV4,
  ServerStack,
  serverRoots,
  Shape,
} from "../config/v4";
import { UiStyleId } from "../ui/catalog";

/**
 * Every answer the interactive builder collects (spec 4.1), keyed by the
 * question that asks it. An answer stays here when a change makes its
 * question stop applying (a backend answer after switching to a frontend-only
 * project), so switching back finds it again; only the questions that apply
 * are turned into the configuration.
 */
export interface BuilderAnswers {
  name?: string;
  shape?: Shape;
  architecture?: Architecture;
  stack?: ServerStack;
  platform?: ServerlessPlatform;
  /** none | jwt | clerk | supabase on a server backend; platform | clerk on a serverless one. */
  auth?: string;
  authOptions?: Array<"social" | "fine-grained">;
  capabilities?: Capability[];
  infrastructure?: "compose" | "kubernetes" | "terraform";
  cloud?: CloudProvider;
  environments?: Environment[];
  backendDeploy?: DeploymentTargetV4[];
  framework?: FrontendFrameworkV4;
  language?: FrontendLanguage;
  /** "starter", or the landing-page template chosen in the gallery. */
  design?: "starter" | UiStyleId;
  frontendDeploy?: DeploymentTargetV4[];
  packageManager?: PackageManagerV4;
  install?: boolean;
  git?: boolean;
}

export const hasBackend = (answers: BuilderAnswers): boolean => answers.shape !== undefined && answers.shape !== "frontend";
export const hasFrontend = (answers: BuilderAnswers): boolean => answers.shape !== undefined && answers.shape !== "backend";
export const isServer = (answers: BuilderAnswers): boolean => hasBackend(answers) && answers.architecture === "server";
export const isServerless = (answers: BuilderAnswers): boolean => hasBackend(answers) && answers.architecture === "serverless";

/** Whether the project has Node parts, which need a package manager. */
export function hasNodeParts(answers: BuilderAnswers): boolean {
  if (hasFrontend(answers)) return true;
  if (isServerless(answers)) return true;
  return isServer(answers) && answers.stack === "express";
}

/** The server backend's capabilities with everything they imply, from the answers so far. */
export function serverResolved(answers: BuilderAnswers): Capability[] {
  return resolveCapabilities(
    serverRoots({
      auth: {
        provider: (answers.auth ?? "none") as never,
        social: answers.authOptions?.includes("social") ?? false,
        fineGrained: answers.authOptions?.includes("fine-grained") ?? false,
      },
      capabilities: { requested: answers.capabilities ?? [], resolved: [] },
      infrastructure: {
        kubernetes: answers.infrastructure === "kubernetes",
        terraform: answers.infrastructure === "terraform" ? answers.cloud ?? "aws" : null,
      },
    }),
  );
}

/** Terraform is chosen, or implied by a capability, so it needs a cloud. */
export function needsCloud(answers: BuilderAnswers): boolean {
  return isServer(answers) && serverResolved(answers).includes("terraform");
}

/**
 * A full-stack server project writes one Docker setup for both sides: the
 * engine keeps a single deployment list, so Docker cannot be on one side
 * only. The backend deploy targets answer decides it.
 */
export function sharesDocker(answers: BuilderAnswers): boolean {
  return isServer(answers) && answers.shape === "fullstack";
}

/** The frontend's deploy targets, with Docker taken from the backend answer when the two share it. */
export function frontendDeployment(answers: BuilderAnswers): DeploymentTargetV4[] {
  const chosen = answers.frontendDeploy ?? [];
  if (!sharesDocker(answers)) return chosen;
  const others = chosen.filter((target) => target !== "docker");
  return answers.backendDeploy?.includes("docker") ? [...others, "docker"] : others;
}

/** Per-run choices the builder does not ask when a flag already decided them. */
export interface RunChoices {
  /** False with --no-install. */
  installDependencies: boolean;
  /** False with --no-git. */
  initializeGit: boolean;
}

/**
 * The schema version 4 configuration the answers describe, not yet
 * validated. Only the questions that apply contribute.
 */
export function answersToRecord(answers: BuilderAnswers, run: RunChoices = { installDependencies: false, initializeGit: false }): Record<string, unknown> {
  const record: Record<string, unknown> = { schemaVersion: 4, name: answers.name, shape: answers.shape };
  const authOptions = answers.authOptions ?? [];
  const auth = {
    provider: answers.auth,
    social: authOptions.includes("social"),
    fineGrained: authOptions.includes("fine-grained"),
  };
  if (isServer(answers)) {
    record.backend = {
      architecture: "server",
      stack: answers.stack,
      database: "postgres",
      auth,
      capabilities: { requested: answers.capabilities ?? [] },
      infrastructure: {
        kubernetes: answers.infrastructure === "kubernetes",
        terraform: needsCloud(answers) ? answers.cloud ?? null : null,
      },
      deployment: answers.backendDeploy ?? [],
    };
  } else if (isServerless(answers)) {
    record.backend = {
      architecture: "serverless",
      platform: answers.platform,
      auth,
      capabilities: { requested: answers.capabilities ?? [] },
      environments: answers.environments ?? ["dev", "prod"],
    };
  }
  if (hasFrontend(answers)) {
    const design = answers.framework === "next" || answers.framework === "vite" ? answers.design ?? "starter" : "starter";
    record.frontend = {
      framework: answers.framework,
      language: answers.language ?? "typescript",
      styling: "tailwind-shadcn",
      ui: design === "starter" ? { mode: "starter" } : { mode: "template", style: design },
      deployment: frontendDeployment(answers),
    };
  }
  if (hasNodeParts(answers)) record.packageManager = answers.packageManager ?? "npm";
  record.installDependencies = run.installDependencies && answers.install !== false;
  record.initializeGit = run.initializeGit && answers.git !== false;
  return record;
}

/** The validated configuration (the engine view the generator reads). */
export function answersToConfig(answers: BuilderAnswers, run?: RunChoices): PraxisConfig {
  return validateConfig(answersToRecord(answers, run));
}
