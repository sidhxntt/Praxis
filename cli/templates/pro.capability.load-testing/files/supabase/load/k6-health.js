// k6 load test (load-testing) of the health Edge Function. k6 exits non-zero
// when a threshold breaks: more than 1% failed requests, a 95th percentile over
// 500 ms, or a failed check. Run it against the local stack with
// `npm run load:smoke` (Docker), or against a deployed project:
//
//   docker run --rm -i -e TARGET_URL=https://<ref>.supabase.co grafana/k6:1.3.0 run - < load/k6-health.js
//
// The health function is rate-limited per client IP (operational_policy.json),
// so keep REQUEST_RATE x 60 under its limit or raise the limit for the test.

import http from "k6/http";
import { check } from "k6";

const TARGET_URL = (__ENV.TARGET_URL || "http://host.docker.internal:54321").replace(/\/$/, "");

export const options = {
  scenarios: {
    health: {
      executor: "constant-arrival-rate",
      rate: Number(__ENV.REQUEST_RATE || "1"),
      timeUnit: "1s",
      duration: __ENV.DURATION || "30s",
      preAllocatedVUs: 5,
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
    checks: ["rate==1"],
  },
};

export default function () {
  const response = http.get(`${TARGET_URL}/functions/v1/health`);
  check(response, {
    "status is 200": (r) => r.status === 200,
    "body is ok": (r) => r.json("status") === "ok",
  });
}
