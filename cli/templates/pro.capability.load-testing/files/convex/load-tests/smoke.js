/* global __ENV */
// Load test (load-testing) for the Convex HTTP routes, run with k6:
//
//   npm run load:test                         against the local backend
//   BASE_URL=https://<deployment>.convex.site npm run load:test
//
// k6 runs in a Docker container, where 127.0.0.1 is the container itself, so
// the default reaches the local backend's HTTP actions (port 3211) on the
// host through host.docker.internal (`npm run load:test` maps it with
// --add-host=host.docker.internal:host-gateway).
//
// It holds REQUEST_RATE requests per second on /health for DURATION and fails
// when the 95th percentile exceeds 500 ms or more than 1% of requests fail.
// Load-test a deployment you own and are allowed to load (Convex's limits
// apply per deployment); never production at peak time.
import http from "k6/http";
import { check } from "k6";

const baseUrl = (__ENV.BASE_URL || "http://host.docker.internal:3211").replace(/\/+$/, "");

export const options = {
  scenarios: {
    health: {
      executor: "constant-arrival-rate",
      rate: Number(__ENV.REQUEST_RATE || 10),
      timeUnit: "1s",
      duration: __ENV.DURATION || "30s",
      preAllocatedVUs: 10,
      maxVUs: 50,
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
  },
};

export default function () {
  const response = http.get(`${baseUrl}/health`);
  check(response, {
    "status is 200": (r) => r.status === 200,
    "body is ok": (r) => r.body !== null && r.body.includes('"status":"ok"'),
  });
}
