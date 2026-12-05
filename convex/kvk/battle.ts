import { ConvexError, v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "../_generated/server";
import { ratioValidator } from "../schema";
import { MAX_SEATS, MAX_TEAMS, MAX_TEAM_NAME, assignJoinHeroes, byLevel, isRatio } from "../lib/battle";
import { HERO_BY_ID } from "../lib/heroes";
import { MAX_PLAYERS } from "../lib/data";
import { getAccess, requireAccess } from "../lib/access";
import { ALLIANCES } from "../lib/kvk";

// Castle battle teams. Players come from the alliance member lists (see lookup.ts).

const listTeams = (ctx: QueryCtx) => ctx.db.query("battleTeams").take(MAX_TEAMS);

// Every member of our alliances, best Mystic Trial score first, with what the admin noted about them.
async function listMembers(ctx: QueryCtx) {
  const [rosters, notes, mystic] = await Promise.all([
    ctx.db.query("rosters").take(ALLIANCES.length),
    ctx.db.query("battlePlayers").take(MAX_PLAYERS),
    ctx.db.query("mysticScores").take(ALLIANCES.length),
  ]);
  const mysticOf = new Map(mystic.flatMap((a) => a.scores.map((x) => [x.gameId, x.score] as const)));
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
            // 0 when the game has no score for them.
            mystic: mysticOf.get(m.gameId) ?? 0,
            power: m.power ?? 0,
            kills: m.kills ?? 0,
            locked: note?.locked ?? false,
            leave: note?.leave ?? false,
            rallyHero: note?.rallyHero ?? null,
            garrisonHero: note?.garrisonHero ?? null,
          },
        ] as const;
      }),
    ),
  );
  return [...seen.values()].sort(byLevel);
}

// Null for a wrong password.
export const board = query({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    const access = await getAccess(ctx, password);
    if (!access) return null;
    const [teams, members, round, heroPlan] = await Promise.all([
      listTeams(ctx),
      listMembers(ctx),
      ctx.db.query("mysticRound").first(),
      ctx.db.query("heroPlan").first(),
    ]);
    return {
      // Set while Mystic Trial scores are loading: how many alliances are done.
      loading: round && round.left.length > 0 ? { done: round.total - round.left.length, total: round.total } : null,
      canEdit: access.battle,
      teams: teams.map(({ _id, name, seats, members, locked, rallyRatio, garrisonRatio, alliance }) => ({
        _id,
        name,
        seats: seats ?? null,
        members,
        locked: locked ?? false,
        rallyRatio: rallyRatio ?? null,
        garrisonRatio: garrisonRatio ?? null,
        alliance: alliance ?? null,
      })),
      // The joiner heroes picked on the Heroes page.
      joinHeroes: { rally: heroPlan?.rallyJoin ?? [], garrison: heroPlan?.garrisonJoin ?? [] },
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

const noteFor = (ctx: QueryCtx, gameId: string) =>
  ctx.db
    .query("battlePlayers")
    .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
    .unique();

export const addTeam = mutation({
  args: { password: v.string(), name: v.string() },
  handler: async (ctx, { password, name }) => {
    await requireAccess(ctx, password, "battle");
    if ((await listTeams(ctx)).length >= MAX_TEAMS) throw new ConvexError(`There can be at most ${MAX_TEAMS} teams.`);
    await ctx.db.insert("battleTeams", { name: cleanName(name), members: [] });
    return null;
  },
});

export const updateTeam = mutation({
  args: {
    password: v.string(),
    teamId: v.id("battleTeams"),
    name: v.optional(v.string()),
    // null takes the limit away.
    seats: v.optional(v.nullable(v.number())),
    locked: v.optional(v.boolean()),
    // null takes a ratio or the host alliance away.
    rallyRatio: v.optional(v.nullable(ratioValidator)),
    garrisonRatio: v.optional(v.nullable(ratioValidator)),
    alliance: v.optional(v.nullable(v.string())),
  },
  handler: async (ctx, { password, teamId, name, seats, locked, rallyRatio, garrisonRatio, alliance }) => {
    await requireAccess(ctx, password, "battle");
    const team = await teamOrThrow(ctx, teamId);
    if (seats !== undefined && team.locked) throw new ConvexError(`${team.name} is locked. Unlock it first.`);
    if (seats != null) {
      if (!Number.isInteger(seats) || seats < 1 || seats > MAX_SEATS)
        throw new ConvexError(`Seats must be a whole number from 1 to ${MAX_SEATS}.`);
      if (seats < team.members.length)
        throw new ConvexError(`This team already has ${team.members.length} players. Take some out first.`);
    }
    if ((rallyRatio && !isRatio(rallyRatio)) || (garrisonRatio && !isRatio(garrisonRatio)))
      throw new ConvexError("A troop ratio must be whole numbers that add up to 100.");
    if (alliance && !(ALLIANCES as readonly string[]).includes(alliance)) throw new ConvexError("Unknown alliance.");
    await ctx.db.patch("battleTeams", teamId, {
      ...(rallyRatio !== undefined && { rallyRatio: rallyRatio ?? undefined }),
      ...(garrisonRatio !== undefined && { garrisonRatio: garrisonRatio ?? undefined }),
      ...(alliance !== undefined && { alliance: alliance ?? undefined }),
      ...(name !== undefined && { name: cleanName(name) }),
      ...(seats !== undefined && { seats: seats ?? undefined }),
      ...(locked !== undefined && { locked }),
    });
    return null;
  },
});

export const deleteTeam = mutation({
  args: { password: v.string(), teamId: v.id("battleTeams") },
  handler: async (ctx, { password, teamId }) => {
    await requireAccess(ctx, password, "battle");
    const team = await teamOrThrow(ctx, teamId);
    if (team.locked) throw new ConvexError(`${team.name} is locked. Unlock it first.`);
    await ctx.db.delete("battleTeams", teamId);
    return null;
  },
});

// The page moves players around on its own and saves the teams that changed, together, a moment later.
// A player saved into one team leaves any other.
export const saveLayout = mutation({
  args: {
    password: v.string(),
    teams: v.array(v.object({ teamId: v.id("battleTeams"), members: v.array(v.string()) })),
  },
  handler: async (ctx, { password, teams: changes }) => {
    await requireAccess(ctx, password, "battle");
    const placed = new Set<string>();
    const wanted = new Map<Id<"battleTeams">, string[]>();
    for (const { teamId, members } of changes) {
      const fresh = [...new Set(members)].filter((m) => !placed.has(m));
      fresh.forEach((m) => placed.add(m));
      wanted.set(teamId, fresh);
    }
    // Players on leave are never added to a team.
    const onLeave = new Set((await ctx.db.query("battlePlayers").take(MAX_PLAYERS)).filter((n) => n.leave).map((n) => n.gameId));
    for (const team of await listTeams(ctx)) {
      const before = new Set(team.members);
      const next = (wanted.get(team._id) ?? team.members.filter((m) => !placed.has(m))).filter(
        (m) => before.has(m) || !onLeave.has(m),
      );
      // Growing past the seats is refused; a team that is already too big may still shrink.
      if (team.seats !== undefined && next.length > team.seats && next.length > team.members.length)
        throw new ConvexError(`${team.name} has only ${team.seats} seats.`);
      if (next.join() === team.members.join()) continue;
      if (team.locked) throw new ConvexError(`${team.name} is locked. Unlock it to change its players.`);
      await ctx.db.patch("battleTeams", team._id, { members: next });
    }
    return null;
  },
});

export const setLocked = mutation({
  args: { password: v.string(), gameId: v.string(), locked: v.boolean() },
  handler: async (ctx, { password, gameId, locked }) => {
    await requireAccess(ctx, password, "battle");
    const note = await noteFor(ctx, gameId);
    if (note) await ctx.db.patch("battlePlayers", note._id, { locked });
    else await ctx.db.insert("battlePlayers", { gameId, locked });
    return null;
  },
});

// Marks a player as not coming to the castle battle (and takes them out of their team), or back again.
export const setLeave = mutation({
  args: { password: v.string(), gameId: v.string(), leave: v.boolean() },
  handler: async (ctx, { password, gameId, leave }) => {
    await requireAccess(ctx, password, "battle");
    const teams = await listTeams(ctx);
    const fixed = teams.find((t) => t.locked && t.members.includes(gameId));
    if (leave && fixed) throw new ConvexError(`${fixed.name} is locked. Unlock it first.`);
    const note = await noteFor(ctx, gameId);
    if (note) await ctx.db.patch("battlePlayers", note._id, { leave });
    else await ctx.db.insert("battlePlayers", { gameId, leave });
    if (leave)
      for (const team of teams)
        if (team.members.includes(gameId))
          await ctx.db.patch("battleTeams", team._id, { members: team.members.filter((m) => m !== gameId) });
    return null;
  },
});

const heroKind = v.union(v.literal("rally"), v.literal("garrison"));
const HERO_FIELD = { rally: "rallyHero", garrison: "garrisonHero" } as const;

async function saveHero(ctx: MutationCtx, gameId: string, kind: "rally" | "garrison", hero: string | undefined) {
  const note = await noteFor(ctx, gameId);
  if (note) await ctx.db.patch("battlePlayers", note._id, { [HERO_FIELD[kind]]: hero });
  else if (hero) await ctx.db.insert("battlePlayers", { gameId, [HERO_FIELD[kind]]: hero });
}

// Gives every team member a rally and a garrison joiner hero from the Heroes page, mixed within each team.
export const assignHeroes = mutation({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    await requireAccess(ctx, password, "battle");
    const plan = await ctx.db.query("heroPlan").first();
    const rally = plan?.rallyJoin ?? [];
    const garrison = plan?.garrisonJoin ?? [];
    if (rally.length === 0 && garrison.length === 0)
      throw new ConvexError("Pick joiner heroes on the Heroes page first.");
    let count = 0;
    for (const team of await listTeams(ctx)) {
      for (const pick of assignJoinHeroes(team.members, rally, garrison)) {
        if (rally.length) await saveHero(ctx, pick.gameId, "rally", pick.rally);
        if (garrison.length) await saveHero(ctx, pick.gameId, "garrison", pick.garrison);
      }
      count += team.members.length;
    }
    return count;
  },
});

// Sets (or with null, clears) one player's rally or garrison hero.
export const setHero = mutation({
  args: { password: v.string(), gameId: v.string(), kind: heroKind, hero: v.nullable(v.string()) },
  handler: async (ctx, { password, gameId, kind, hero }) => {
    await requireAccess(ctx, password, "battle");
    if (hero !== null && !HERO_BY_ID.has(hero)) throw new ConvexError("Unknown hero.");
    await saveHero(ctx, gameId, kind, hero ?? undefined);
    // A hero on both joiner lists is used for both attack and defense.
    const plan = await ctx.db.query("heroPlan").first();
    const other = kind === "rally" ? "garrison" : "rally";
    const otherList = (other === "rally" ? plan?.rallyJoin : plan?.garrisonJoin) ?? [];
    if (hero !== null && otherList.includes(hero)) await saveHero(ctx, gameId, other, hero);
    return null;
  },
});

// A player's own castle battle plan, once the admin shows the teams. Null when hidden or not in a team.
// Like the rest of the players' page, anyone who knows a game ID can see it.
export const mine = query({
  args: { gameId: v.string() },
  handler: async (ctx, { gameId: raw }) => {
    const settings = await ctx.db.query("settings").first();
    if (!settings?.battlePublished) return null;
    const gameId = raw.trim();
    const team = (await listTeams(ctx)).find((t) => t.members.includes(gameId));
    if (!team) return null;
    const [rosters, note, plan] = await Promise.all([
      ctx.db.query("rosters").take(ALLIANCES.length),
      noteFor(ctx, gameId),
      ctx.db.query("heroPlan").first(),
    ]);
    const leads = team.members[0] === gameId;
    const nameOf = (id: string) => {
      for (const r of rosters) {
        const m = r.members.find((x) => x.gameId === id);
        if (m) return { name: m.name, alliance: r.alliance };
      }
      return null;
    };
    return {
      player: nameOf(gameId),
      team: team.name,
      // Host alliance: the player moves there if they are in another one.
      alliance: team.alliance ?? null,
      rallyRatio: team.rallyRatio ?? null,
      garrisonRatio: team.garrisonRatio ?? null,
      leader: leads ? null : (nameOf(team.members[0])?.name ?? null),
      rallyHero: note?.rallyHero ?? null,
      garrisonHero: note?.garrisonHero ?? null,
      // The alliance's joiner heroes, best first: backups for players without their own hero at 5 stars.
      joinHeroes: { rally: plan?.rallyJoin ?? [], garrison: plan?.garrisonJoin ?? [] },
      // The team's leader uses the leader heroes, the same for every team.
      leadHeroes: leads ? { rally: plan?.rallyLead ?? [], garrison: plan?.garrisonLead ?? [] } : null,
    };
  },
});

// Every team for the player page, once the admin shows the teams: names and alliances only, no game IDs.
// gameId (optional) marks the player looking, so they can spot themselves.
export const teams = query({
  args: { gameId: v.optional(v.string()) },
  handler: async (ctx, { gameId }) => {
    const settings = await ctx.db.query("settings").first();
    if (!settings?.battlePublished) return null;
    const [teams, rosters] = await Promise.all([listTeams(ctx), ctx.db.query("rosters").take(ALLIANCES.length)]);
    const who = new Map<string, { name: string; alliance: string }>();
    for (const r of rosters) for (const m of r.members) who.set(m.gameId, { name: m.name, alliance: r.alliance });
    const me = gameId?.trim();
    return teams
      .filter((t) => t.members.length > 0)
      .map((t) => ({
        name: t.name,
        alliance: t.alliance ?? null,
        rallyRatio: t.rallyRatio ?? null,
        garrisonRatio: t.garrisonRatio ?? null,
        members: t.members.flatMap((id, i) => {
          const p = who.get(id);
          return p ? [{ ...p, leader: i === 0, you: id === me }] : [];
        }),
      }));
  },
});
