import type { Logger } from "./logger.js";

/**
 * A platform adapter the lifecycle starts and stops: the database, and the
 * cache, queue, mailer or broker that capabilities add. `start` runs before
 * the server accepts traffic; `stop` runs after it has drained.
 */
export interface LifecycleComponent {
  readonly name: string;
  start?(): Promise<void>;
  stop?(): Promise<void>;
}

export interface Lifecycle {
  /** Adds a component; components start in registration order and stop in reverse. */
  register<T extends LifecycleComponent>(component: T): T;
  /** Starts every component once. When one fails, the started ones are stopped and the error is thrown. */
  start(): Promise<void>;
  /** Stops every started component once, in reverse order, each within the task timeout. */
  stop(): Promise<void>;
}

export interface LifecycleOptions {
  logger: Logger;
  /** Longest a single start or stop may take before it counts as failed. */
  taskTimeoutMs: number;
}

export class TimeoutError extends Error {
  constructor(label: string, timeoutMs: number) {
    super(`${label} did not finish within ${timeoutMs} ms`);
    this.name = "TimeoutError";
  }
}

/** Resolves or rejects with the task, or rejects with TimeoutError after timeoutMs. */
export async function withTimeout<T>(task: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(label, timeoutMs)), timeoutMs);
    timer.unref();
  });
  try {
    return await Promise.race([task, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export function createLifecycle(options: LifecycleOptions): Lifecycle {
  const { logger, taskTimeoutMs } = options;
  const components: LifecycleComponent[] = [];
  const started: LifecycleComponent[] = [];
  let starting: Promise<void> | undefined;
  let stopping: Promise<void> | undefined;

  async function stopStarted(): Promise<void> {
    const failures: unknown[] = [];
    for (const component of started.splice(0).reverse()) {
      if (!component.stop) continue;
      const begun = Date.now();
      try {
        await withTimeout(component.stop(), taskTimeoutMs, `stopping ${component.name}`);
        logger.info({ component: component.name, durationMs: Date.now() - begun }, "component stopped");
      } catch (error) {
        failures.push(error);
        logger.error({ component: component.name, err: error }, "component failed to stop");
      }
    }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, `${failures.length} components failed to stop`);
  }

  return {
    register(component) {
      if (starting) throw new Error(`cannot register ${component.name} after the lifecycle has started`);
      if (components.some((item) => item.name === component.name)) {
        throw new Error(`a component named ${component.name} is already registered`);
      }
      components.push(component);
      return component;
    },

    start() {
      starting ??= (async () => {
        for (const component of components) {
          if (stopping) return;
          const begun = Date.now();
          try {
            if (component.start) await withTimeout(component.start(), taskTimeoutMs, `starting ${component.name}`);
          } catch (error) {
            logger.error({ component: component.name, err: error }, "component failed to start");
            await stopStarted().catch(() => undefined);
            throw error;
          }
          started.push(component);
          logger.info({ component: component.name, durationMs: Date.now() - begun }, "component started");
        }
      })();
      return starting;
    },

    stop() {
      stopping ??= (async () => {
        // A stop during start waits for start to settle, so nothing is left half-open.
        await starting?.catch(() => undefined);
        await stopStarted();
      })();
      return stopping;
    },
  };
}

export interface ShutdownStep {
  readonly name: string;
  run(): Promise<void>;
}

export interface ShutdownOptions {
  logger: Logger;
  steps: ShutdownStep[];
}

/**
 * The shutdown sequence the composition root runs on SIGTERM or SIGINT. It
 * runs once: a second signal logs and waits for the first run instead of
 * starting another. Every step runs even when an earlier one fails; the
 * result is the process exit code (0 when every step succeeded).
 */
export function createShutdown(options: ShutdownOptions): (reason: string) => Promise<number> {
  const { logger, steps } = options;
  let running: Promise<number> | undefined;
  return (reason) => {
    if (running) {
      logger.warn({ reason }, "shutdown already in progress");
      return running;
    }
    running = (async () => {
      const begun = Date.now();
      logger.info({ reason }, "shutdown started");
      let exitCode = 0;
      for (const step of steps) {
        try {
          await step.run();
          logger.info({ step: step.name }, "shutdown step finished");
        } catch (error) {
          exitCode = 1;
          logger.error({ step: step.name, err: error }, "shutdown step failed");
        }
      }
      logger.info({ durationMs: Date.now() - begun, exitCode }, "shutdown finished");
      return exitCode;
    })();
    return running;
  };
}
