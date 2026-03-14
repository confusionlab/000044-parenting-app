/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as character from "../character.js";
import type * as characterNode from "../characterNode.js";
import type * as config from "../config.js";
import type * as dashboard from "../dashboard.js";
import type * as events from "../events.js";
import type * as families from "../families.js";
import type * as kid from "../kid.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_clerk from "../lib/clerk.js";
import type * as lib_config from "../lib/config.js";
import type * as lib_events from "../lib/events.js";
import type * as lib_projections from "../lib/projections.js";
import type * as lib_quest_queue from "../lib/quest_queue.js";
import type * as lib_security from "../lib/security.js";
import type * as lib_serializers from "../lib/serializers.js";
import type * as media from "../media.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  character: typeof character;
  characterNode: typeof characterNode;
  config: typeof config;
  dashboard: typeof dashboard;
  events: typeof events;
  families: typeof families;
  kid: typeof kid;
  "lib/auth": typeof lib_auth;
  "lib/clerk": typeof lib_clerk;
  "lib/config": typeof lib_config;
  "lib/events": typeof lib_events;
  "lib/projections": typeof lib_projections;
  "lib/quest_queue": typeof lib_quest_queue;
  "lib/security": typeof lib_security;
  "lib/serializers": typeof lib_serializers;
  media: typeof media;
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
