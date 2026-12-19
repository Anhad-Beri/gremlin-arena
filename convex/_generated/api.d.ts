/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as audit from "../audit.js";
import type * as copilot from "../copilot.js";
import type * as copilotActions from "../copilotActions.js";
import type * as coverage from "../coverage.js";
import type * as coverageLive from "../coverageLive.js";
import type * as crons from "../crons.js";
import type * as cronsNode from "../cronsNode.js";
import type * as detection from "../detection.js";
import type * as detectionMutations from "../detectionMutations.js";
import type * as drill from "../drill.js";
import type * as events from "../events.js";
import type * as fixState from "../fixState.js";
import type * as fixes from "../fixes.js";
import type * as flags from "../flags.js";
import type * as fulfillment from "../fulfillment.js";
import type * as fulfillmentNode from "../fulfillmentNode.js";
import type * as gremlinActions from "../gremlinActions.js";
import type * as http from "../http.js";
import type * as lib_crypto from "../lib/crypto.js";
import type * as lib_monitors from "../lib/monitors.js";
import type * as lib_sentry from "../lib/sentry.js";
import type * as lib_sentryApi from "../lib/sentryApi.js";
import type * as liveFire from "../liveFire.js";
import type * as preflight from "../preflight.js";
import type * as raidActions from "../raidActions.js";
import type * as raids from "../raids.js";
import type * as runState from "../runState.js";
import type * as scoring from "../scoring.js";
import type * as secrets from "../secrets.js";
import type * as seed from "../seed.js";
import type * as seer from "../seer.js";
import type * as seerState from "../seerState.js";
import type * as shop from "../shop.js";
import type * as shopActions from "../shopActions.js";
import type * as shopWrites from "../shopWrites.js";
import type * as workspaces from "../workspaces.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  audit: typeof audit;
  copilot: typeof copilot;
  copilotActions: typeof copilotActions;
  coverage: typeof coverage;
  coverageLive: typeof coverageLive;
  crons: typeof crons;
  cronsNode: typeof cronsNode;
  detection: typeof detection;
  detectionMutations: typeof detectionMutations;
  drill: typeof drill;
  events: typeof events;
  fixState: typeof fixState;
  fixes: typeof fixes;
  flags: typeof flags;
  fulfillment: typeof fulfillment;
  fulfillmentNode: typeof fulfillmentNode;
  gremlinActions: typeof gremlinActions;
  http: typeof http;
  "lib/crypto": typeof lib_crypto;
  "lib/monitors": typeof lib_monitors;
  "lib/sentry": typeof lib_sentry;
  "lib/sentryApi": typeof lib_sentryApi;
  liveFire: typeof liveFire;
  preflight: typeof preflight;
  raidActions: typeof raidActions;
  raids: typeof raids;
  runState: typeof runState;
  scoring: typeof scoring;
  secrets: typeof secrets;
  seed: typeof seed;
  seer: typeof seer;
  seerState: typeof seerState;
  shop: typeof shop;
  shopActions: typeof shopActions;
  shopWrites: typeof shopWrites;
  workspaces: typeof workspaces;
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

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  workpool: import("@convex-dev/workpool/_generated/component.js").ComponentApi<"workpool">;
};
