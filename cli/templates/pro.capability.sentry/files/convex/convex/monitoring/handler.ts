// Monitoring checks an operator runs (sentry): `npx convex run
// monitoring/internal:sentryCheck` sends one test error to the Sentry project
// SENTRY_DSN names, so you can see the integration works end to end. No
// table, no ctx.db.
import { captureException } from "../_shared/sentry";

export const SENTRY_CHECK_MESSAGE = "Praxis Sentry check: this error was sent on purpose";

export async function sendSentryCheck(deps: { fetch: typeof fetch }): Promise<{ sent: boolean }> {
  const error = new Error(SENTRY_CHECK_MESSAGE);
  error.name = "PraxisSentryCheck";
  return { sent: await captureException(error, { fn: "monitoring.sentryCheck" }, deps) };
}
