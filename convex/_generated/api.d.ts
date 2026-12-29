/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as crons from "../crons.js";
import type * as kvk_access from "../kvk/access.js";
import type * as kvk_admin from "../kvk/admin.js";
import type * as kvk_battle from "../kvk/battle.js";
import type * as kvk_heroes from "../kvk/heroes.js";
import type * as kvk_kingdoms from "../kvk/kingdoms.js";
import type * as kvk_lookup from "../kvk/lookup.js";
import type * as kvk_nap from "../kvk/nap.js";
import type * as kvk_players from "../kvk/players.js";
import type * as kvk_reset from "../kvk/reset.js";
import type * as kvk_schedule from "../kvk/schedule.js";
import type * as kvk_transferLinks from "../kvk/transferLinks.js";
import type * as kvk_transfers from "../kvk/transfers.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_battle from "../lib/battle.js";
import type * as lib_data from "../lib/data.js";
import type * as lib_heroes from "../lib/heroes.js";
import type * as lib_kingdoms from "../lib/kingdoms.js";
import type * as lib_kvk from "../lib/kvk.js";
import type * as lib_nap from "../lib/nap.js";
import type * as lib_reset from "../lib/reset.js";
import type * as lib_search from "../lib/search.js";
import type * as lib_transfer from "../lib/transfer.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  crons: typeof crons;
  "kvk/access": typeof kvk_access;
  "kvk/admin": typeof kvk_admin;
  "kvk/battle": typeof kvk_battle;
  "kvk/heroes": typeof kvk_heroes;
  "kvk/kingdoms": typeof kvk_kingdoms;
  "kvk/lookup": typeof kvk_lookup;
  "kvk/nap": typeof kvk_nap;
  "kvk/players": typeof kvk_players;
  "kvk/reset": typeof kvk_reset;
  "kvk/schedule": typeof kvk_schedule;
  "kvk/transferLinks": typeof kvk_transferLinks;
  "kvk/transfers": typeof kvk_transfers;
  "lib/access": typeof lib_access;
  "lib/battle": typeof lib_battle;
  "lib/data": typeof lib_data;
  "lib/heroes": typeof lib_heroes;
  "lib/kingdoms": typeof lib_kingdoms;
  "lib/kvk": typeof lib_kvk;
  "lib/nap": typeof lib_nap;
  "lib/reset": typeof lib_reset;
  "lib/search": typeof lib_search;
  "lib/transfer": typeof lib_transfer;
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
