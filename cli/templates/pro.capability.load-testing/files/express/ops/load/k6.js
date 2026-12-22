// The API's load test (k6). docker compose run --rm load-test runs it against the Compose stack;
// npm run load:smoke is a 15-second run. A broken threshold makes k6 exit non-zero, so CI or a
// release check can gate on it. Add the routes your users call most to SCENARIO below; each
// path must be one openapi/openapi.yaml describes (test/unit/load-test.test.ts checks it).
/* global __ENV -- k6 provides the run's environment variables */
import http from "k6/http";
import { check } from "k6";

const TARGET_URL = __ENV.TARGET_URL || "http://api:4000";

/** The requests one iteration makes, in order, and the status and JSON `status` each must answer. */
export const SCENARIO = [
  { name: "live", method: "GET", path: "/api/v1/health/live", status: 200, body: "ok" },
  { name: "ready", method: "GET", path: "/api/v1/health/ready", status: 200, body: "ready" },
];

export const options = {
  scenarios: {
    steady: {
      executor: "constant-arrival-rate",
      rate: Number(__ENV.REQUEST_RATE || 10),
      timeUnit: "1s",
      duration: __ENV.DURATION || "1m",
      preAllocatedVUs: 10,
      maxVUs: 100,
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
    checks: ["rate>0.99"],
  },
};

export default function () {
  for (const step of SCENARIO) {
    const response = http.request(step.method, `${TARGET_URL}${step.path}`, null, { tags: { name: step.name } });
    check(response, {
      [`${step.name} answers ${step.status}`]: (result) => result.status === step.status,
      [`${step.name} reports ${step.body}`]: (result) => result.status === step.status && result.json("status") === step.body,
    });
  }
}
