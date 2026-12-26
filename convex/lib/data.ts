import { ConvexError, v, type Infer } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { ALLIANCES, DAY_KEYS, MAX_TRUEGOLD, dayLabel, isValidSlot, type DayKey } from "./kvk";

// Upper bounds for reads. A kingdom never has anywhere near this many players.
export const MAX_PLAYERS = 2000;
export const MAX_TURNS = 200;

export const DEFAULT_SETTINGS = {
  eventName: "KvK",
  schedulePublished: false,
};

export type Settings = typeof DEFAULT_SETTINGS & {
  startDate: string | null;
  signupsOpen: boolean;
  closesAt: number | null;
  // The prep days with appointments this KvK, in order.
  openDays: DayKey[];
  // What players see on their page: their prep entry and turns, and their castle battle team.
  showPrep: boolean;
  battlePublished: boolean;
};

export async function readSettings(ctx: QueryCtx): Promise<Settings> {
  const row = await ctx.db.query("settings").first();
  if (!row)
    return { ...DEFAULT_SETTINGS, startDate: null, signupsOpen: true, closesAt: null, openDays: DAY_KEYS, showPrep: true, battlePublished: false };
  const { eventName, schedulePublished, startDate, submissionsOpen, closesAt, prepHidden, battlePublished, closedDays } = row;
  return {
    showPrep: !prepHidden,
    battlePublished: battlePublished ?? false,
    eventName,
    schedulePublished,
    startDate: startDate ?? null,
    signupsOpen: submissionsOpen !== false,
    closesAt: closesAt ?? null,
    openDays: DAY_KEYS.filter((day) => !closedDays?.includes(day)),
  };
}

export async function requireOpenDay(ctx: QueryCtx, day: DayKey) {
  const { openDays } = await readSettings(ctx);
  if (!openDays.includes(day)) throw new ConvexError(`${dayLabel(day)} is closed. Open it on the Overview page first.`);
}

// A real calendar date written as YYYY-MM-DD.
export const isDateString = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);

export async function settingsRow(ctx: MutationCtx): Promise<Doc<"settings">> {
  const row = await ctx.db.query("settings").first();
  if (row) return row;
  const id = await ctx.db.insert("settings", DEFAULT_SETTINGS);
  return (await ctx.db.get("settings", id))!;
}

export const listPlayers = (ctx: QueryCtx) => ctx.db.query("players").take(MAX_PLAYERS);

export const listAllTurns = (ctx: QueryCtx) => ctx.db.query("assignments").take(MAX_TURNS * 2);

export const listTurns = (ctx: QueryCtx, day: DayKey) =>
  ctx.db
    .query("assignments")
    .withIndex("by_day_and_slot", (q) => q.eq("day", day))
    .take(MAX_TURNS);

export const turnAt = (ctx: QueryCtx, day: DayKey, slot: number) =>
  ctx.db
    .query("assignments")
    .withIndex("by_day_and_slot", (q) => q.eq("day", day).eq("slot", slot))
    .first();

// What a player (or an admin on their behalf) fills in. The game ID is passed separately.
export const entryValidator = v.object({
  name: v.string(),
  alliance: v.string(),
  tcLevel: v.number(),
  truegold: v.number(),
  d1Construction: v.number(),
  d1General: v.number(),
  d2Research: v.number(),
  d2General: v.number(),
  d4Training: v.number(),
  d4General: v.number(),
  d1Slots: v.array(v.number()),
  d2Slots: v.array(v.number()),
  d4Slots: v.array(v.number()),
});

export const entryFields = entryValidator.fields;

const cleanMinutes = (n: number) => (Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 0), 10_000_000) : 0);

const cleanSlots = (slots: number[]) => [...new Set(slots.filter(isValidSlot))].sort((a, b) => a - b);

export function cleanEntry(args: Infer<typeof entryValidator>) {
  const name = args.name.trim();
  if (!name || name.length > 40) throw new ConvexError("Enter the in-game name (max 40 characters).");
  const alliance = args.alliance.trim();
  if (!(ALLIANCES as readonly string[]).includes(alliance))
    throw new ConvexError(`Pick an alliance: ${ALLIANCES.join(", ")}.`);
  // 0 means the game didn't report a level; sign-up must not fail because of it.
  if (!Number.isInteger(args.tcLevel) || args.tcLevel < 0 || args.tcLevel > 60)
    throw new ConvexError("Pick a Town Center level.");
  return {
    name,
    alliance,
    tcLevel: args.tcLevel,
    truegold: Number.isFinite(args.truegold) ? Math.min(Math.max(Math.round(args.truegold), 0), MAX_TRUEGOLD) : 0,
    d1Construction: cleanMinutes(args.d1Construction),
    d1General: cleanMinutes(args.d1General),
    d2Research: cleanMinutes(args.d2Research),
    d2General: cleanMinutes(args.d2General),
    d4Training: cleanMinutes(args.d4Training),
    d4General: cleanMinutes(args.d4General),
    d1Slots: cleanSlots(args.d1Slots),
    d2Slots: cleanSlots(args.d2Slots),
    d4Slots: cleanSlots(args.d4Slots),
  };
}

// Players saved before Town Center level and Truegold existed have neither; show them as 0.
export const withTc = <P extends { tcLevel?: number; truegold?: number }>(p: P) => ({
  ...p,
  tcLevel: p.tcLevel ?? 0,
  truegold: p.truegold ?? 0,
});
