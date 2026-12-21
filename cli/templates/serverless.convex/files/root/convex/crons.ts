// Scheduled work (the Convex mirror of pg_cron). Crons call internal
// functions only. Times are UTC; avoid the top of the hour, when every other
// job on the internet runs.
import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.hourly(
  "delete expired idempotency keys",
  { minuteUTC: 17 },
  internal._shared.idempotency.deleteExpired,
  {},
);

crons.hourly(
  "delete expired rate-limit windows",
  { minuteUTC: 47 },
  internal._shared.rateLimit.deleteExpiredWindows,
  {},
);

// @praxis:crons

export default crons;
