/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as _shared_auth from "../_shared/auth.js";
import type * as _shared_config from "../_shared/config.js";
import type * as _shared_errors from "../_shared/errors.js";
import type * as _shared_http from "../_shared/http.js";
import type * as _shared_idempotency from "../_shared/idempotency.js";
import type * as _shared_observability from "../_shared/observability.js";
import type * as _shared_rateLimit from "../_shared/rateLimit.js";
import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as notes_actions from "../notes/actions.js";
import type * as notes_handler from "../notes/handler.js";
import type * as notes_internal from "../notes/internal.js";
import type * as notes_mutations from "../notes/mutations.js";
import type * as notes_queries from "../notes/queries.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "_shared/auth": typeof _shared_auth;
  "_shared/config": typeof _shared_config;
  "_shared/errors": typeof _shared_errors;
  "_shared/http": typeof _shared_http;
  "_shared/idempotency": typeof _shared_idempotency;
  "_shared/observability": typeof _shared_observability;
  "_shared/rateLimit": typeof _shared_rateLimit;
  crons: typeof crons;
  http: typeof http;
  "notes/actions": typeof notes_actions;
  "notes/handler": typeof notes_handler;
  "notes/internal": typeof notes_internal;
  "notes/mutations": typeof notes_mutations;
  "notes/queries": typeof notes_queries;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
