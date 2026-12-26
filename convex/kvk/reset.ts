import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx } from "../_generated/server";
import type { TableNames } from "../_generated/dataModel";
import { getAccess, requireAccess } from "../lib/access";
import { MAX_PLAYERS, MAX_TURNS, settingsRow } from "../lib/data";
import { MAX_TEAMS } from "../lib/battle";
import { MAX_TRANSFERS } from "../lib/transfer";
import { RESET_WORD } from "../lib/reset";
import { cancelClose } from "./admin";

// Starting a new KvK: the main admin wipes what the last one left behind.
// Passwords, the event name, transfer limits and game data fetched from MightPulse are always kept.

const part = v.union(v.literal("signups"), v.literal("battle"), v.literal("heroes"), v.literal("transfers"));

// How much each part holds, so the page can say what a reset deletes. Null unless the main admin asks.
export const preview = query({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    const access = await getAccess(ctx, password);
    if (!access?.owner) return null;
    const [players, turns, teams, notes, heroPlan, transfers, settings] = await Promise.all([
      ctx.db.query("players").take(MAX_PLAYERS),
      ctx.db.query("assignments").take(MAX_TURNS * 2),
      ctx.db.query("battleTeams").take(MAX_TEAMS),
      ctx.db.query("battlePlayers").take(MAX_PLAYERS),
      ctx.db.query("heroPlan").first(),
      ctx.db.query("transfers").take(MAX_TRANSFERS),
      ctx.db.query("settings").first(),
    ]);
    return {
      signups: players.length,
      turns: turns.length,
      teams: teams.length,
      teamPlayers: teams.reduce((sum, t) => sum + t.members.length, 0),
      battleNotes: notes.length,
      heroPlan: heroPlan !== null,
      transfers: transfers.length,
      eventName: settings?.eventName ?? null,
    };
  },
});

async function wipe(ctx: MutationCtx, table: TableNames, limit: number) {
  const rows = await ctx.db.query(table).take(limit);
  for (const row of rows) await ctx.db.delete(table, row._id);
  return rows.length;
}

export const run = mutation({
  args: { password: v.string(), parts: v.array(part), confirm: v.string() },
  handler: async (ctx, { password, parts, confirm }) => {
    await requireAccess(ctx, password, "owner");
    if (confirm.trim() !== RESET_WORD) throw new ConvexError(`Type ${RESET_WORD} to confirm.`);
    const chosen = new Set(parts);
    if (chosen.size === 0) throw new ConvexError("Pick what to reset.");
    const deleted = { signups: 0, turns: 0, teams: 0, battleNotes: 0, heroPlan: 0, transfers: 0 };
    const row = await settingsRow(ctx);

    if (chosen.has("signups")) {
      deleted.signups = await wipe(ctx, "players", MAX_PLAYERS);
      deleted.turns = await wipe(ctx, "assignments", MAX_TURNS * 2);
      // Back to a fresh start: sign-ups open, nothing published, every day open, no date or planned close.
      await ctx.db.patch("settings", row._id, {
        ...(await cancelClose(ctx, row)),
        submissionsOpen: undefined,
        schedulePublished: false,
        startDate: undefined,
        closedDays: undefined,
        prepHidden: undefined,
      });
    }
    if (chosen.has("battle")) {
      deleted.teams = await wipe(ctx, "battleTeams", MAX_TEAMS);
      deleted.battleNotes = await wipe(ctx, "battlePlayers", MAX_PLAYERS);
      await ctx.db.patch("settings", row._id, { battlePublished: undefined });
    }
    if (chosen.has("heroes")) deleted.heroPlan = await wipe(ctx, "heroPlan", 10);
    if (chosen.has("transfers")) {
      deleted.transfers = await wipe(ctx, "transfers", MAX_TRANSFERS);
      await wipe(ctx, "transferLinkRosters", 100);
      await wipe(ctx, "transferLinks", 100);
    }
    return deleted;
  },
});
