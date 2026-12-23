import { ConvexError, v } from "convex/values";
import { mutation, query, type QueryCtx } from "../_generated/server";
import { getAccess, requireAccess } from "../lib/access";
import { MAX_NAP_EVENT, MAX_NAP_PLAYERS, timelineOf, type NapMark, type NapStep } from "../lib/nap";
import { napStep } from "../schema";

// The Warnings page: players who overspent on events and the step each one is on. Every admin password
// can look; changing needs the "nap" access.

// Newest first. Null for a wrong password so the page can log out.
export const board = query({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    const access = await getAccess(ctx, password);
    if (!access) return null;
    return { canEdit: access.nap, players: await ctx.db.query("napPlayers").order("desc").take(MAX_NAP_PLAYERS) };
  },
});

async function getPlayer(ctx: QueryCtx, id: string) {
  const key = ctx.db.normalizeId("napPlayers", id);
  const row = key && (await ctx.db.get("napPlayers", key));
  if (!row) throw new ConvexError("This player was removed. Reload the page.");
  return row;
}

// Both optional so pages opened before they existed keep working: then it's today, for no named event.
const markArgs = { date: v.optional(v.string()), event: v.optional(v.string()) };

function cleanMark(step: NapStep, { date, event }: { date?: string; event?: string }): NapMark {
  const day = date ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) throw new ConvexError("Pick a valid date.");
  const name = event?.trim();
  if (name && name.length > MAX_NAP_EVENT) throw new ConvexError(`Event can be at most ${MAX_NAP_EVENT} characters.`);
  return { step, date: day, ...(name && { event: name }) };
}

// Puts a player on the list with a 1st warning.
export const add = mutation({
  args: { password: v.string(), gameId: v.string(), name: v.string(), alliance: v.string(), ...markArgs },
  returns: v.null(),
  handler: async (ctx, { password, gameId, name, alliance, ...mark }) => {
    await requireAccess(ctx, password, "nap");
    if (!/^\d{3,15}$/.test(gameId)) throw new ConvexError("Game IDs are numbers only.");
    const clean = name.trim();
    if (!clean || clean.length > 60 || alliance.length > 10) throw new ConvexError("This player's name can't be saved.");
    const known = await ctx.db
      .query("napPlayers")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
      .unique();
    if (known) throw new ConvexError(`${known.name} is already on the list.`);
    if ((await ctx.db.query("napPlayers").take(MAX_NAP_PLAYERS)).length >= MAX_NAP_PLAYERS)
      throw new ConvexError(`At most ${MAX_NAP_PLAYERS} players. Remove some first.`);
    await ctx.db.insert("napPlayers", {
      gameId,
      name: clean,
      alliance: alliance.trim() || undefined,
      step: 1,
      changedAt: Date.now(),
      timeline: [cleanMark(1, mark)],
    });
    return null;
  },
});

// Moves a player to a step and notes when and why. Moving down drops the steps above it.
export const setStep = mutation({
  args: { password: v.string(), id: v.string(), step: napStep, ...markArgs },
  returns: v.null(),
  handler: async (ctx, { password, id, step, ...mark }) => {
    await requireAccess(ctx, password, "nap");
    const player = await getPlayer(ctx, id);
    const timeline = [...timelineOf(player).filter((m) => m.step < step), cleanMark(step, mark)];
    await ctx.db.patch("napPlayers", player._id, { step, changedAt: Date.now(), timeline });
    return null;
  },
});

// Corrects the date or event of a step the player already has, without moving them.
export const setMark = mutation({
  args: { password: v.string(), id: v.string(), step: napStep, ...markArgs },
  returns: v.null(),
  handler: async (ctx, { password, id, step, ...mark }) => {
    await requireAccess(ctx, password, "nap");
    const player = await getPlayer(ctx, id);
    if (step > player.step) throw new ConvexError(`${player.name}'s status just changed. Check it and try again.`);
    const timeline = [...timelineOf(player).filter((m) => m.step !== step), cleanMark(step, mark)];
    await ctx.db.patch("napPlayers", player._id, { timeline: timeline.sort((a, b) => a.step - b.step) });
    return null;
  },
});

export const remove = mutation({
  args: { password: v.string(), id: v.string() },
  returns: v.null(),
  handler: async (ctx, { password, id }) => {
    await requireAccess(ctx, password, "nap");
    const player = await getPlayer(ctx, id);
    await ctx.db.delete("napPlayers", player._id);
    return null;
  },
});

// Empties the whole list. Returns how many players were on it.
export const reset = mutation({
  args: { password: v.string() },
  returns: v.number(),
  handler: async (ctx, { password }) => {
    await requireAccess(ctx, password, "nap");
    const players = await ctx.db.query("napPlayers").take(MAX_NAP_PLAYERS);
    for (const p of players) await ctx.db.delete("napPlayers", p._id);
    return players.length;
  },
});
