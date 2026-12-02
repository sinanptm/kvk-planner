import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "../_generated/server";
import {
  BATTLE_HOURS,
  DEFAULT_SEATS,
  MAX_SEATS,
  MAX_TEAMS,
  MAX_TEAM_NAME,
  fillTeams,
  movePlayers,
  swapPlayers,
} from "../lib/battle";
import { MAX_PLAYERS, canView, isAdmin, requireAdmin } from "../lib/data";
import { ALLIANCES } from "../lib/kvk";

// Castle battle teams. Players come from the alliance member lists (see lookup.ts).

const listTeams = (ctx: QueryCtx) => ctx.db.query("battleTeams").take(MAX_TEAMS);

// Every member of our alliances, strongest first, with what the admin noted about them.
async function listMembers(ctx: QueryCtx) {
  const [rosters, notes] = await Promise.all([
    ctx.db.query("rosters").take(ALLIANCES.length),
    ctx.db.query("battlePlayers").take(MAX_PLAYERS),
  ]);
  const noteOf = new Map(notes.map((n) => [n.gameId, n]));
  // A player who just changed alliance can be in two lists; keep one.
  const seen = new Map(
    rosters.flatMap((r) =>
      r.members.map((m) => {
        const note = noteOf.get(m.gameId);
        return [
          m.gameId,
          {
            gameId: m.gameId,
            name: m.name,
            alliance: r.alliance,
            tcLevel: m.tcLevel,
            power: m.power ?? 0,
            kills: m.kills ?? 0,
            hours: note?.hours ?? null,
            locked: note?.locked ?? false,
          },
        ] as const;
      }),
    ),
  );
  return [...seen.values()].sort((a, b) => b.power - a.power || b.tcLevel - a.tcLevel);
}

// Null for a wrong password.
export const board = query({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    if (!canView(password)) return null;
    const [teams, members] = await Promise.all([listTeams(ctx), listMembers(ctx)]);
    return {
      canEdit: isAdmin(password),
      teams: teams.map(({ _id, name, seats, members }) => ({ _id, name, seats, members })),
      players: members,
    };
  },
});

const cleanName = (raw: string) => {
  const name = raw.trim();
  if (!name || name.length > MAX_TEAM_NAME) throw new ConvexError(`Enter a team name (max ${MAX_TEAM_NAME} characters).`);
  return name;
};

async function teamOrThrow(ctx: QueryCtx, id: Id<"battleTeams">) {
  const team = await ctx.db.get("battleTeams", id);
  if (!team) throw new ConvexError("That team was deleted.");
  return team;
}

async function saveMembers(ctx: MutationCtx, before: Doc<"battleTeams">[], after: Doc<"battleTeams">[]) {
  for (const [i, team] of after.entries())
    if (team.members.join() !== before[i].members.join())
      await ctx.db.patch("battleTeams", team._id, { members: team.members });
}

const noteFor = (ctx: QueryCtx, gameId: string) =>
  ctx.db
    .query("battlePlayers")
    .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
    .unique();

async function saveNote(ctx: MutationCtx, gameId: string, fields: { hours?: number[]; locked?: boolean }) {
  const note = await noteFor(ctx, gameId);
  if (note) await ctx.db.patch("battlePlayers", note._id, fields);
  else await ctx.db.insert("battlePlayers", { gameId, ...fields });
}

async function lockedIds(ctx: QueryCtx) {
  const notes = await ctx.db.query("battlePlayers").take(MAX_PLAYERS);
  return new Set(notes.filter((n) => n.locked).map((n) => n.gameId));
}

export const addTeam = mutation({
  args: { password: v.string(), name: v.string() },
  handler: async (ctx, { password, name }) => {
    requireAdmin(password);
    if ((await listTeams(ctx)).length >= MAX_TEAMS) throw new ConvexError(`There can be at most ${MAX_TEAMS} teams.`);
    await ctx.db.insert("battleTeams", { name: cleanName(name), seats: DEFAULT_SEATS, members: [] });
    return null;
  },
});

export const updateTeam = mutation({
  args: { password: v.string(), teamId: v.id("battleTeams"), name: v.optional(v.string()), seats: v.optional(v.number()) },
  handler: async (ctx, { password, teamId, name, seats }) => {
    requireAdmin(password);
    const team = await teamOrThrow(ctx, teamId);
    if (seats !== undefined) {
      if (!Number.isInteger(seats) || seats < 1 || seats > MAX_SEATS)
        throw new ConvexError(`Seats must be a whole number from 1 to ${MAX_SEATS}.`);
      if (seats < team.members.length)
        throw new ConvexError(`This team already has ${team.members.length} players. Take some out first.`);
    }
    await ctx.db.patch("battleTeams", teamId, {
      ...(name !== undefined && { name: cleanName(name) }),
      ...(seats !== undefined && { seats }),
    });
    return null;
  },
});

export const deleteTeam = mutation({
  args: { password: v.string(), teamId: v.id("battleTeams") },
  handler: async (ctx, { password, teamId }) => {
    requireAdmin(password);
    await teamOrThrow(ctx, teamId);
    await ctx.db.delete("battleTeams", teamId);
    return null;
  },
});

// Moves players into a team, or out of every team (teamId null). Returns how many stayed put.
export const move = mutation({
  args: { password: v.string(), gameIds: v.array(v.string()), teamId: v.union(v.id("battleTeams"), v.null()) },
  handler: async (ctx, { password, gameIds, teamId }) => {
    requireAdmin(password);
    if (teamId) await teamOrThrow(ctx, teamId);
    const [teams, locked] = await Promise.all([listTeams(ctx), lockedIds(ctx)]);
    const result = movePlayers(teams, gameIds, teamId, locked);
    await saveMembers(ctx, teams, result.teams);
    return { skipped: result.skipped.length };
  },
});

export const swap = mutation({
  args: { password: v.string(), a: v.string(), b: v.string() },
  handler: async (ctx, { password, a, b }) => {
    requireAdmin(password);
    const [teams, locked] = await Promise.all([listTeams(ctx), lockedIds(ctx)]);
    if (locked.has(a) || locked.has(b)) throw new ConvexError("Unlock both players before swapping them.");
    await saveMembers(ctx, teams, swapPlayers(teams, a, b));
    return null;
  },
});

export const makeLeader = mutation({
  args: { password: v.string(), teamId: v.id("battleTeams"), gameId: v.string() },
  handler: async (ctx, { password, teamId, gameId }) => {
    requireAdmin(password);
    const team = await teamOrThrow(ctx, teamId);
    if (!team.members.includes(gameId)) throw new ConvexError("That player is no longer in this team.");
    await ctx.db.patch("battleTeams", teamId, { members: [gameId, ...team.members.filter((m) => m !== gameId)] });
    return null;
  },
});

export const setLocked = mutation({
  args: { password: v.string(), gameId: v.string(), locked: v.boolean() },
  handler: async (ctx, { password, gameId, locked }) => {
    requireAdmin(password);
    await saveNote(ctx, gameId, { locked });
    return null;
  },
});

export const setHours = mutation({
  args: { password: v.string(), gameId: v.string(), hours: v.array(v.number()) },
  handler: async (ctx, { password, gameId, hours }) => {
    requireAdmin(password);
    await saveNote(ctx, gameId, { hours: BATTLE_HOURS.filter((h) => hours.includes(h)) });
    return null;
  },
});

// Fills empty seats from the chosen alliances (none chosen means all of them).
export const autoFill = mutation({
  args: { password: v.string(), alliances: v.array(v.string()) },
  handler: async (ctx, { password, alliances }) => {
    requireAdmin(password);
    const [teams, members] = await Promise.all([listTeams(ctx), listMembers(ctx)]);
    // Players from other alliances keep their seats and still count towards their team's power.
    const players = members.map((m) =>
      alliances.length === 0 || alliances.includes(m.alliance) ? m : { ...m, locked: true },
    );
    const result = fillTeams(teams, players);
    await saveMembers(ctx, teams, result.teams);
    return { added: result.added };
  },
});

// Empties every team. Locked players stay.
export const clearPlayers = mutation({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    requireAdmin(password);
    const [teams, locked] = await Promise.all([listTeams(ctx), lockedIds(ctx)]);
    await saveMembers(
      ctx,
      teams,
      teams.map((t) => ({ ...t, members: t.members.filter((m) => locked.has(m)) })),
    );
    return null;
  },
});
