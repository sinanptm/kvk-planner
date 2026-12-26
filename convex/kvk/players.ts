import { ConvexError, v } from "convex/values";
import { mutation, query } from "../_generated/server";
import { cleanEntry, entryValidator, readSettings, withTc } from "../lib/data";
import { MIN_SLOTS, type DayKey } from "../lib/kvk";
import { LOOKUP_TTL_MS, cleanLookupId } from "./lookup";

// Game ID is the only "login". Not secure on purpose: anyone who knows an ID can see that entry.
// Players sign up once; after that only an admin can change the entry (admin.updatePlayer).
// Name, alliance and Town Center level come from the game (see lookup.ts), not from the player.
// A lookup is trusted for as long as it is reused (24 hours).
const LOOKUP_VALID_MS = LOOKUP_TTL_MS;

export const get = query({
  args: { gameId: v.string() },
  handler: async (ctx, { gameId }) => {
    const player = await ctx.db
      .query("players")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId.trim()))
      .unique();
    if (!player) return null;
    const { _id, ...entry } = player;
    return withTc(entry);
  },
});

export const save = mutation({
  args: { gameId: v.string(), ...entryValidator.omit("name", "alliance", "tcLevel").fields },
  handler: async (ctx, { gameId: rawGameId, ...args }) => {
    // Admins close sign-ups before confirming turns; admins can still add players by hand.
    // closesAt also counts here, in case the scheduled close runs a moment late.
    const settings = await readSettings(ctx);
    if (!settings.signupsOpen || (settings.closesAt !== null && Date.now() >= settings.closesAt))
      throw new ConvexError("Sign-ups are closed. Message your R4/R5 if you still need a turn.");
    const gameId = cleanLookupId(rawGameId);
    const lookup = await ctx.db
      .query("playerLookups")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
      .unique();
    // A saved "wrong_alliance" may predate a newly added alliance; cleanEntry checks the alliance below.
    const allowed = lookup?.status === "ok" || lookup?.status === "wrong_alliance";
    if (!lookup || !allowed || Date.now() - lookup.fetchedAt > LOOKUP_VALID_MS)
      throw new ConvexError("Check your game ID again before signing up.");
    // Nothing is saved for a closed day, even from a page opened before it was closed.
    const open = (day: DayKey) => settings.openDays.includes(day);
    const entry = cleanEntry({
      ...args,
      ...(!open("d1") && { d1Construction: 0, d1General: 0, truegold: 0, d1Slots: [] }),
      ...(!open("d2") && { d2Research: 0, d2General: 0, d2Slots: [] }),
      ...(!open("d4") && { d4Training: 0, d4General: 0, d4Slots: [] }),
      name: lookup.name ?? "",
      alliance: lookup.alliance ?? "",
      tcLevel: lookup.tcLevel ?? 0,
    });
    // A day with no times is skipped (no turn needed). Days taken need at least MIN_SLOTS times.
    const daySlots = [entry.d1Slots, entry.d2Slots, entry.d4Slots];
    if (daySlots.every((slots) => slots.length === 0)) throw new ConvexError("Pick times for at least one day.");
    if (daySlots.some((slots) => slots.length > 0 && slots.length < MIN_SLOTS))
      throw new ConvexError(`Pick at least ${MIN_SLOTS} times for each day you take part in.`);

    const existing = await ctx.db
      .query("players")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
      .unique();
    if (existing)
      throw new ConvexError("This game ID is already signed up. Entries can't be edited — message your R4/R5.");

    await ctx.db.insert("players", { gameId, ...entry });
    return null;
  },
});

// The player's own turns, only once the schedule is published.
export const myTurns = query({
  args: { gameId: v.string() },
  handler: async (ctx, { gameId }) => {
    const settings = await readSettings(ctx);
    if (!settings.schedulePublished || !settings.showPrep) return null;
    const turns = await ctx.db
      .query("assignments")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId.trim()))
      .take(100);
    return turns
      .filter((t) => settings.openDays.includes(t.day))
      .map(({ day, slot }) => ({ day, slot }))
      .sort((a, b) => a.day.localeCompare(b.day) || a.slot - b.slot);
  },
});
