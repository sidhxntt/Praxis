# supabase/functions/_shared

Code every function may import. Nothing here imports from a function folder.

| File                      | Job                                                                                                                                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config.ts`               | Typed env access (`requireEnv`, `optionalEnv`, `featureEnabled`), the CORS allow-list parser, platform config, and the operational policy loaded from `operational_policy.json`. Errors name the key, never the value. |
| `http.ts`                 | `json()`, the error envelope (`HttpError`, `errorResponse`), the method guard, bounded JSON body parsing, CORS headers and preflight.                                                                                  |
| `auth.ts`                 | `callerFromJwt`, `verifyWebhookSecret`, `verifySecretValue`, `verifyStandardWebhook`, `verifyServiceRoleBearer`; constant-time comparison.                                                                             |
| `clients.ts`              | `userClient(request, config)` and `serviceClient(config)`: the two-identity pattern.                                                                                                                                   |
| `observability.ts`        | One JSON log line per event (`schema`, `fn`, `event`, `requestId`, `elapsedMs`) with redaction; request ids.                                                                                                           |
| `rate_limit.ts`           | Hashed subjects and the database limiter (`take_rate_limit`); 429 with `Retry-After`.                                                                                                                                  |
| `idempotency.ts`          | `Idempotency-Key` validation, canonical request fingerprints, the database store and `withIdempotency`.                                                                                                                |
| `operational_policy.json` | Rate limits, idempotency TTL and body size cap. The database holds the same JSON (`private.operational_policy`); `config_test.ts` fails when they differ.                                                              |

What does not belong here: feature logic, anything that reads `Deno.env` outside `config.ts`, and anything a single
function alone uses.
