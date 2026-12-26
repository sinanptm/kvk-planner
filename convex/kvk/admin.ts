import { ConvexError, v } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx } from "../_generated/server";
import { dayValidator } from "../schema";
import {
  cleanEntry,
  entryFields,
  isDateString,
  listAllTurns,
  listPlayers,
  listTurns,
  readSettings,
  requireOpenDay,
  settingsRow,
  withTc,
  turnAt,
} from "../lib/data";
import { cleanLookupId } from "./lookup";
import { getAccess, requireAccess } from "../lib/access";
import { DAY_KEYS, assignDay, isValidSlot } from "../lib/kvk";

// Admin functions take the password on every call; lib/access.ts says what it may do.

export const verify = query({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    return (await getAccess(ctx, password)) !== null;
  },
});

// Everything the admin page needs. Returns null for a wrong password so the page can log out.
export const dashboard = query({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    const access = await getAccess(ctx, password);
    if (!access) return null;
    const [settings, players, turns] = await Promise.all([readSettings(ctx), listPlayers(ctx), listAllTurns(ctx)]);
    return {
      access,
      settings,
      players: players.map(({ _id, ...p }) => withTc(p)),
      turns: turns.map(({ day, slot, gameId, locked }) => ({ day, slot, gameId, locked })),
    };
  },
});

export const updateSettings = mutation({
  args: {
    password: v.string(),
    eventName: v.optional(v.string()),
    schedulePublished: v.optional(v.boolean()),
    signupsOpen: v.optional(v.boolean()),
    startDate: v.optional(v.string()),
    showPrep: v.optional(v.boolean()),
    battlePublished: v.optional(v.boolean()),
  },
  handler: async (ctx, { password, eventName, schedulePublished, signupsOpen, startDate, showPrep, battlePublished }) => {
    // The castle battle switch is a battle change; the rest are appointment changes.
    if (battlePublished !== undefined) await requireAccess(ctx, password, "battle");
    if ([eventName, schedulePublished, signupsOpen, startDate, showPrep].some((x) => x !== undefined))
      await requireAccess(ctx, password, "appointments");
    const row = await settingsRow(ctx);
    const name = eventName?.trim();
    if (name !== undefined && (!name || name.length > 60)) throw new ConvexError("Event name must be 1–60 characters.");
    if (startDate !== undefined && !isDateString(startDate)) throw new ConvexError("Pick a valid date.");
    await ctx.db.patch("settings", row._id, {
      ...(schedulePublished !== undefined && { schedulePublished }),
      ...(showPrep !== undefined && { prepHidden: !showPrep }),
      ...(battlePublished !== undefined && { battlePublished }),
      // Opening or closing by hand replaces any planned close time.
      ...(signupsOpen !== undefined && { submissionsOpen: signupsOpen, ...(await cancelClose(ctx, row)) }),
      ...(startDate !== undefined && { startDate }),
      ...(name !== undefined && { eventName: name }),
    });
  },
});

// Opens or closes appointments for one prep day. Closing hides the day; sign-ups and turns for it are kept.
export const setDayOpen = mutation({
  args: { password: v.string(), day: dayValidator, open: v.boolean() },
  handler: async (ctx, { password, day, open }) => {
    await requireAccess(ctx, password, "appointments");
    const row = await settingsRow(ctx);
    const closedDays = DAY_KEYS.filter((d) => (d === day ? !open : row.closedDays?.includes(d)));
    if (closedDays.length === DAY_KEYS.length)
      throw new ConvexError("Keep at least one day open. To stop all sign-ups, close sign-ups instead.");
    await ctx.db.patch("settings", row._id, { closedDays });
    return null;
  },
});

// Cancels the planned automatic close, if any. Returns the fields to clear on the settings row.
export async function cancelClose(ctx: MutationCtx, row: Doc<"settings">) {
  if (row.closeJob) {
    const job = await ctx.db.system.get("_scheduled_functions", row.closeJob);
    if (job?.state.kind === "pending") await ctx.scheduler.cancel(row.closeJob);
  }
  return { closesAt: undefined, closeJob: undefined };
}

// Plans when sign-ups close by themselves (closesAt in ms, UTC), or removes the plan (null).
export const setCloseTime = mutation({
  args: { password: v.string(), closesAt: v.union(v.number(), v.null()) },
  handler: async (ctx, { password, closesAt }) => {
    await requireAccess(ctx, password, "appointments");
    const row = await settingsRow(ctx);
    const cleared = await cancelClose(ctx, row);
    if (closesAt === null) return void (await ctx.db.patch("settings", row._id, cleared));
    if (row.submissionsOpen === false) throw new ConvexError("Sign-ups are already closed. Reopen them first.");
    if (!Number.isFinite(closesAt) || closesAt <= Date.now()) throw new ConvexError("Pick a time in the future.");
    const closeJob = await ctx.scheduler.runAt(closesAt, internal.kvk.admin.closeSignups, { closesAt });
    await ctx.db.patch("settings", row._id, { closesAt, closeJob });
  },
});

// Runs at the planned time. Does nothing if the plan was changed since.
export const closeSignups = internalMutation({
  args: { closesAt: v.number() },
  handler: async (ctx, { closesAt }) => {
    const row = await ctx.db.query("settings").first();
    if (!row || row.closesAt !== closesAt) return null;
    await ctx.db.patch("settings", row._id, { submissionsOpen: false, closesAt: undefined, closeJob: undefined });
    return null;
  },
});

export const autoAssign = mutation({
  args: { password: v.string(), day: dayValidator },
  handler: async (ctx, { password, day }) => {
    await requireAccess(ctx, password, "appointments");
    await requireOpenDay(ctx, day);
    const [players, current] = await Promise.all([listPlayers(ctx), listTurns(ctx, day)]);
    const { turns, waitlist } = assignDay(players, day, current.filter((t) => t.locked));

    for (const t of current) if (!t.locked) await ctx.db.delete("assignments", t._id);
    for (const t of turns) if (!t.locked) await ctx.db.insert("assignments", { day, ...t });

    return { filled: turns.length, waitlisted: waitlist.length };
  },
});

// Put a player on a turn by hand (always locked), or empty the turn with gameId null.
// A player has at most one turn per day, so any other turn they had that day is removed.
export const setTurn = mutation({
  args: { password: v.string(), day: dayValidator, slot: v.number(), gameId: v.union(v.string(), v.null()) },
  handler: async (ctx, { password, day, slot, gameId }) => {
    await requireAccess(ctx, password, "appointments");
    if (!isValidSlot(slot)) throw new ConvexError("Invalid turn.");
    if (gameId !== null) await requireOpenDay(ctx, day);

    const existing = await turnAt(ctx, day, slot);
    if (existing) await ctx.db.delete("assignments", existing._id);
    if (gameId === null) return;

    const player = await ctx.db
      .query("players")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
      .unique();
    if (!player) throw new ConvexError("Player not found.");

    const theirs = await ctx.db
      .query("assignments")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
      .take(100);
    for (const t of theirs) if (t.day === day) await ctx.db.delete("assignments", t._id);

    await ctx.db.insert("assignments", { day, slot, gameId, locked: true });
  },
});

export const setLocked = mutation({
  args: { password: v.string(), day: dayValidator, slot: v.number(), locked: v.boolean() },
  handler: async (ctx, { password, day, slot, locked }) => {
    await requireAccess(ctx, password, "appointments");
    const turn = await turnAt(ctx, day, slot);
    if (turn) await ctx.db.patch("assignments", turn._id, { locked });
  },
});

export const clearDay = mutation({
  args: { password: v.string(), day: dayValidator },
  handler: async (ctx, { password, day }) => {
    await requireAccess(ctx, password, "appointments");
    for (const t of await listTurns(ctx, day)) await ctx.db.delete("assignments", t._id);
  },
});

// Take a player off a day (or put them back). Excluded players are skipped by auto-assign,
// and any unlocked turn they hold that day is removed.
export const setExcluded = mutation({
  args: { password: v.string(), gameId: v.string(), day: dayValidator, excluded: v.boolean() },
  handler: async (ctx, { password, gameId, day, excluded }) => {
    await requireAccess(ctx, password, "appointments");
    const player = await ctx.db
      .query("players")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
      .unique();
    if (!player) throw new ConvexError("Player not found.");
    const days = new Set(player.excluded ?? []);
    if (excluded) days.add(day);
    else days.delete(day);
    await ctx.db.patch("players", player._id, { excluded: DAY_KEYS.filter((d) => days.has(d)) });
    if (excluded) {
      const turns = await ctx.db
        .query("assignments")
        .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
        .take(100);
      for (const t of turns) if (t.day === day && !t.locked) await ctx.db.delete("assignments", t._id);
    }
    return null;
  },
});

// Mark whether a player has been told their turns.
export const setInformed = mutation({
  args: { password: v.string(), gameId: v.string(), informed: v.boolean() },
  handler: async (ctx, { password, gameId, informed }) => {
    await requireAccess(ctx, password, "appointments");
    const player = await ctx.db
      .query("players")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
      .unique();
    if (!player) throw new ConvexError("Player not found.");
    await ctx.db.patch("players", player._id, { informed });
    return null;
  },
});

// Players cannot edit their own entry after signing up; this is the only way to change one.
// Turns the player already has are kept.
// Adds a player on their behalf (for players who can't or won't use the sign-up page).
export const addPlayer = mutation({
  args: { password: v.string(), gameId: v.string(), ...entryFields },
  handler: async (ctx, { password, gameId: rawId, ...args }) => {
    await requireAccess(ctx, password, "appointments");
    const gameId = cleanLookupId(rawId);
    const existing = await ctx.db
      .query("players")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
      .unique();
    if (existing) throw new ConvexError(`${existing.name} (ID ${gameId}) is already signed up.`);
    await ctx.db.insert("players", { gameId, ...cleanEntry(args) });
    return null;
  },
});

export const updatePlayer = mutation({
  args: { password: v.string(), gameId: v.string(), ...entryFields },
  handler: async (ctx, { password, gameId, ...args }) => {
    await requireAccess(ctx, password, "appointments");
    const player = await ctx.db
      .query("players")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
      .unique();
    if (!player) throw new ConvexError("Player not found.");
    await ctx.db.patch("players", player._id, cleanEntry(args));
    return null;
  },
});

export const deletePlayer = mutation({
  args: { password: v.string(), gameId: v.string() },
  handler: async (ctx, { password, gameId }) => {
    await requireAccess(ctx, password, "appointments");
    const player = await ctx.db
      .query("players")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
      .unique();
    if (player) await ctx.db.delete("players", player._id);
    const turns = await ctx.db
      .query("assignments")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
      .take(100);
    for (const t of turns) await ctx.db.delete("assignments", t._id);
  },
});
