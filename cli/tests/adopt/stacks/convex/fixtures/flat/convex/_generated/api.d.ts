/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin_reports from "../admin/reports.js";
import type * as crons from "../crons.js";
import type * as http from "../http.js";
import type * as labels from "../labels.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_limits from "../lib/limits.js";
import type * as lib_members from "../lib/members.js";
import type * as loans from "../loans.js";
import type * as memberNotes from "../memberNotes.js";
import type * as tools from "../tools.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "admin/reports": typeof admin_reports;
  crons: typeof crons;
  http: typeof http;
  labels: typeof labels;
  "lib/errors": typeof lib_errors;
  "lib/limits": typeof lib_limits;
  "lib/members": typeof lib_members;
  loans: typeof loans;
  memberNotes: typeof memberNotes;
  tools: typeof tools;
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
