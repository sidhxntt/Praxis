# convex/_shared/

Code every function may import. Nothing here imports a feature folder
(ESLint: `praxis/no-cross-feature-imports`).

| File | Job |
|---|---|
| `config.ts` | the only place that reads the environment: `requireEnv()`, `optionalEnv()`, `featureEnabled()` gates, `corsAllowList()`, and `limits` from `limits.json` |
| `limits.json` | operational limits as data: rate-limit policies, idempotency retention, body size, page sizes |
| `errors.ts` | `AppError` (a `ConvexError`) carrying the shared envelope: `status`, `code`, `message`, `details`, `requestId` |
| `http.ts` | `json()`, `errorResponse()`, `requireMethod()`, `readJsonText()`, `parseJson()`, CORS allow-list, `handleHttp()` for httpAction routes |
| `auth.ts` | `requireUser`, `requireRole`, `verifyWebhookSecret`, `verifyStandardWebhook`, `requireOperator`, `timingSafeEqual` |
| `observability.ts` | one JSON log line per outcome (`schema`, `fn`, `event`, `requestId`, `elapsedMs`), redaction, `observe()` |
| `rateLimit.ts` | hashed subjects, `takeRateLimit` (internal mutation), `enforceRateLimit` (mutations), `enforceRateLimitFromAction` |
| `idempotency.ts` | key validation, canonical fingerprints, `withIdempotency()`, expiry cleanup |

`rateLimit.ts` and `idempotency.ts` are the only files outside a feature's
`handler.ts` that use `ctx.db`, and the only ones that touch the private
`rateLimits` and `idempotencyKeys` tables. Their functions are internal;
`tests/foundation.test.ts` proves no client can reach them.

Do not add feature logic here. Something two features need belongs in the
feature that owns the data, exported from its `handler.ts`.
