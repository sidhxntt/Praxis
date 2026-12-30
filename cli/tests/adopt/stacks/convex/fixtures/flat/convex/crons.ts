import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily("mark late loans", { hourUTC: 3, minuteUTC: 0 }, internal.loans.markLate, {});

export default crons;
