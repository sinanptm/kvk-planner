import { ConvexError, v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { action, internalAction, internalMutation, internalQuery, query, type ActionCtx, type QueryCtx } from "../_generated/server";
import { listPlayers } from "../lib/data";
import { getAccess } from "../lib/access";
import { ALLIANCES, KINGDOM_ID } from "../lib/kvk";
import { searchPlayers } from "../lib/search";
import { rosterMemberValidator } from "../schema";

// Game IDs are looked up in the MightPulse API (https://api.mightpulse.com) so sign-ups use the
// player's real name, alliance and Town Center level, and only members of our alliances in our
// kingdom can sign up. The key lives in the Convex env var MIGHTPULSE_API_KEY and never reaches the browser.

const API = "https://api.mightpulse.com/v1";
// How long a saved answer is reused before asking the API again. "Not found" is retried sooner,
// since a mistyped or brand-new ID may become valid.
export const LOOKUP_TTL_MS = 24 * 60 * 60 * 1000;
const NOT_FOUND_TTL_MS = 60 * 60 * 1000;

// Game IDs are digits; checked before calling the API so junk input costs nothing.
export const cleanLookupId = (raw: string) => {
  const id = raw.trim();
  if (!/^\d{3,15}$/.test(id)) throw new ConvexError("Enter your game ID (numbers only).");
  return id;
};

export async function callApi(path: string, timeoutMs = 40_000): Promise<{ status: number; body: unknown }> {
  const key = process.env.MIGHTPULSE_API_KEY;
  if (!key) throw new ConvexError("MIGHTPULSE_API_KEY is not set in the Convex dashboard.");
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(timeoutMs),
  });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {}
  return { status: res.status, body };
}

export const asRecord = (x: unknown): Record<string, unknown> =>
  x && typeof x === "object" ? (x as Record<string, unknown>) : {};
export const asString = (x: unknown) => (typeof x === "string" ? x : typeof x === "number" ? String(x) : "");
export const asNumber = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);

const lookupStatus = v.union(
  v.literal("ok"),
  v.literal("not_found"),
  v.literal("wrong_kingdom"),
  v.literal("wrong_alliance"),
);

const lookupResult = v.object({
  status: v.union(lookupStatus, v.literal("pending"), v.literal("error")),
  name: v.optional(v.string()),
  alliance: v.optional(v.string()),
  tcLevel: v.optional(v.number()),
  kid: v.optional(v.number()),
});
type LookupResult = Infer<typeof lookupResult>;

export const getLookup = internalQuery({
  args: { gameId: v.string() },
  handler: async (ctx, { gameId }) =>
    ctx.db
      .query("playerLookups")
      .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
      .unique(),
});

export const storeLookup = internalMutation({
  args: {
    gameId: v.string(),
    status: lookupStatus,
    name: v.optional(v.string()),
    alliance: v.optional(v.string()),
    tcLevel: v.optional(v.number()),
    kid: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("playerLookups")
      .withIndex("by_gameId", (q) => q.eq("gameId", args.gameId))
      .unique();
    const row = { ...args, fetchedAt: Date.now() };
    if (existing) await ctx.db.replace("playerLookups", existing._id, row);
    else await ctx.db.insert("playerLookups", row);
    return null;
  },
});

// The alliance check is redone on every read, so a change to ALLIANCES applies to saved lookups too.
const fromRow = (row: Doc<"playerLookups">): LookupResult => ({
  status:
    row.status === "ok" || row.status === "wrong_alliance"
      ? (ALLIANCES as readonly string[]).includes(row.alliance ?? "")
        ? "ok"
        : "wrong_alliance"
      : row.status,
  name: row.name,
  alliance: row.alliance,
  tcLevel: row.tcLevel,
  kid: row.kid,
});

// A member of one of our alliances, from the saved member lists (no API call).
export const findMember = internalQuery({
  args: { gameId: v.string() },
  handler: async (ctx, { gameId }) => {
    for (const roster of await ctx.db.query("rosters").take(ALLIANCES.length)) {
      const m = roster.members.find((x) => x.gameId === gameId);
      if (m) return { name: m.name, alliance: roster.alliance, tcLevel: m.tcLevel };
    }
    return null;
  },
});

// Says whether a game ID may sign up, using as few API calls as possible:
// 1. the saved member lists of our alliances (refreshed daily), which cover nearly everyone;
// 2. a saved answer from the last 24 hours (1 hour for "not found");
// 3. only then the MightPulse API.
export const player = action({
  args: { gameId: v.string() },
  returns: lookupResult,
  handler: async (ctx, args): Promise<LookupResult> => {
    const gameId = cleanLookupId(args.gameId);
    // The member lists come first: they are free and newer than an older saved answer
    // (e.g. a player who has since moved into one of our alliances).
    const member = await ctx.runQuery(internal.kvk.lookup.findMember, { gameId });
    if (member) {
      const result = { status: "ok", ...member, kid: KINGDOM_ID } as const;
      await ctx.runMutation(internal.kvk.lookup.storeLookup, { gameId, ...result });
      return result;
    }

    const cached: Doc<"playerLookups"> | null = await ctx.runQuery(internal.kvk.lookup.getLookup, { gameId });
    const ttl = cached?.status === "not_found" ? NOT_FOUND_TTL_MS : LOOKUP_TTL_MS;
    if (cached && Date.now() - cached.fetchedAt < ttl) return fromRow(cached);

    let res: { status: number; body: unknown };
    try {
      res = await callApi(`/players/${gameId}?include=base&wait=10`);
    } catch (err) {
      if (err instanceof ConvexError) throw err;
      return { status: "error" };
    }
    if (res.status === 202) return { status: "pending" };
    if (res.status === 404) {
      await ctx.runMutation(internal.kvk.lookup.storeLookup, { gameId, status: "not_found" });
      return { status: "not_found" };
    }
    if (res.status !== 200) return { status: "error" };

    const p = asRecord(asRecord(res.body).player);
    const name = asString(p.nick_name).trim();
    const alliance = asString(asRecord(p.alliance).abbr).trim();
    const tcLevel = asNumber(p.town_center_level);
    const kid = asNumber(p.kid);
    const status =
      kid !== KINGDOM_ID
        ? "wrong_kingdom"
        : (ALLIANCES as readonly string[]).includes(alliance)
          ? "ok"
          : "wrong_alliance";
    const result = { status, name, alliance, tcLevel, kid } as const;
    await ctx.runMutation(internal.kvk.lookup.storeLookup, { gameId, ...result });
    return result;
  },
});

// ---- Admin: who in our alliances has not signed up yet ----

export const storeRoster = internalMutation({
  args: {
    alliance: v.string(),
    members: v.array(rosterMemberValidator),
  },
  handler: async (ctx, { alliance, members }) => {
    const existing = await ctx.db
      .query("rosters")
      .withIndex("by_alliance", (q) => q.eq("alliance", alliance))
      .unique();
    const row = { alliance, members, fetchedAt: Date.now() };
    if (existing) await ctx.db.replace("rosters", existing._id, row);
    else await ctx.db.insert("rosters", row);
    return null;
  },
});

// Fetches the member list of each alliance (one API request per alliance).
async function fetchRosters(ctx: ActionCtx) {
    const updated: string[] = [];
    const failed: string[] = [];
    for (const tag of ALLIANCES) {
      let res: { status: number; body: unknown };
      try {
        res = await callApi(`/alliances/${KINGDOM_ID}/${tag}?include=roster`);
      } catch (err) {
        if (err instanceof ConvexError) throw err;
        failed.push(tag);
        continue;
      }
      const raw = asRecord(res.body).members;
      if (res.status !== 200 || !Array.isArray(raw)) {
        failed.push(tag);
        continue;
      }
      const members = raw.map((m) => {
        const r = asRecord(m);
        return {
          gameId: asString(r.governor_id),
          name: asString(r.nick_name).trim(),
          tcLevel: asNumber(r.town_center_level),
          rank: asString(r.alliance_rank_label),
          power: asNumber(r.power),
          kills: asNumber(r.kills),
        };
      });
      await ctx.runMutation(internal.kvk.lookup.storeRoster, { alliance: tag, members });
      updated.push(tag);
    }
    return { updated, failed };
}

// "Update from game" and the daily refresh. Skipped (no API call) while one is already going on, so
// pressing the button again and again costs nothing.
async function refreshAll(ctx: ActionCtx): Promise<RefreshResult> {
  const skipped: RefreshResult["skipped"] | null = await ctx.runMutation(internal.kvk.lookup.claimRefresh, {});
  if (skipped) return { updated: [], failed: [], skipped };
  const result = await fetchRosters(ctx);
  // Nothing answered: the API is down or its limit is used up.
  if (result.updated.length === 0) return result;
  const loadingScores: boolean = await ctx.runMutation(internal.kvk.lookup.startMystic, {});
  return { ...result, loadingScores };
}

const refreshResult = v.object({
  updated: v.array(v.string()),
  failed: v.array(v.string()),
  // Why nothing was done: scores are still loading, or the lists were updated a moment ago.
  skipped: v.optional(v.union(v.literal("scores"), v.literal("recent"))),
  // Whether a round of loading Mystic Trial scores began.
  loadingScores: v.optional(v.boolean()),
});
type RefreshResult = Infer<typeof refreshResult>;

export const refreshRosters = action({
  args: { password: v.string() },
  returns: refreshResult,
  handler: async (ctx, { password }): Promise<RefreshResult> => {
    // Fresh game data is used by both the appointment and the castle battle pages.
    const access = await ctx.runQuery(internal.kvk.access.check, { password });
    if (!access) throw new ConvexError("Wrong admin password.");
    if (!access.appointments && !access.battle) throw new ConvexError("Your password can only look. Ask the main admin.");
    return await refreshAll(ctx);
  },
});

// Daily refresh (see crons.ts): keeps the member lists and Mystic Trial scores current.
export const refreshRostersDaily = internalAction({
  args: {},
  handler: async (ctx) => {
    await refreshAll(ctx);
    return null;
  },
});

// ---- Mystic Trial scores (castle battle) ----
// Only the full member lists have everyone's score. Such a call uses a whole minute of the API limit
// (and one daily request per member), so the alliances are fetched one by one, with a pause after each.
// One round runs at a time. Its state is the mysticRound row: `left` is who still has to be fetched (empty
// when no round is running) and `step` counts the fetches, so a late answer is never counted twice.

const MYSTIC_GAP_MS = 65_000;
// A fetch that has not answered by then counts as failed.
const MYSTIC_TIMEOUT_MS = 3 * 60 * 1000;
// Newer scores are not fetched again: a full round is 660 of the 5,000 daily requests.
const MYSTIC_FRESH_MS = 4 * 60 * 60 * 1000;
// Pause before another round when some alliances failed.
const MYSTIC_RETRY_MS = 15 * 60 * 1000;
const ROSTER_GAP_MS = 60_000;

const mysticRow = (ctx: QueryCtx) => ctx.db.query("mysticRound").first();

// Lets one refresh through at a time. Null when the caller may go ahead.
export const claimRefresh = internalMutation({
  args: {},
  handler: async (ctx) => {
    const row = await mysticRow(ctx);
    const now = Date.now();
    if (row && row.left.length > 0) return "scores" as const;
    if (row && now - row.rosterAt < ROSTER_GAP_MS) return "recent" as const;
    if (row) await ctx.db.patch("mysticRound", row._id, { rosterAt: now });
    else await ctx.db.insert("mysticRound", { left: [], retried: [], total: 0, step: 0, rosterAt: now });
    return null;
  },
});

// Starts a round for the alliances without recent scores, unless one is running or just ended.
export const startMystic = internalMutation({
  args: {},
  handler: async (ctx) => {
    const [row, saved] = await Promise.all([mysticRow(ctx), ctx.db.query("mysticScores").take(ALLIANCES.length)]);
    const now = Date.now();
    if (!row || row.left.length > 0) return false;
    if (row.endedAt !== undefined && now - row.endedAt < MYSTIC_RETRY_MS) return false;
    const fetchedAt = new Map(saved.map((x) => [x.alliance, x.fetchedAt ?? 0]));
    const left = ALLIANCES.filter((tag) => now - (fetchedAt.get(tag) ?? 0) >= MYSTIC_FRESH_MS);
    if (left.length === 0) return false;
    await ctx.db.patch("mysticRound", row._id, { left: [...left], retried: [], total: left.length });
    await ctx.scheduler.runAfter(MYSTIC_GAP_MS, internal.kvk.lookup.nextMystic, {});
    return true;
  },
});

// Fetches the next alliance, and makes sure the round goes on even if that fetch never answers.
export const nextMystic = internalMutation({
  args: {},
  handler: async (ctx) => {
    const row = await mysticRow(ctx);
    if (!row || row.left.length === 0) return null;
    const step = row.step + 1;
    await ctx.db.patch("mysticRound", row._id, { step });
    await ctx.scheduler.runAfter(0, internal.kvk.lookup.fetchMystic, { step, alliance: row.left[0] });
    await ctx.scheduler.runAfter(MYSTIC_TIMEOUT_MS, internal.kvk.lookup.finishMystic, { step, scores: null });
    return null;
  },
});

export const fetchMystic = internalAction({
  args: { step: v.number(), alliance: v.string() },
  handler: async (ctx, { step, alliance }) => {
    let scores: { gameId: string; score: number }[] | null = null;
    try {
      const res = await callApi(`/alliances/${KINGDOM_ID}/${alliance}?include=info,members_full&wait=50`, 75_000);
      const raw = asRecord(res.body).members;
      if (res.status === 200 && Array.isArray(raw)) {
        scores = raw
          .map((m) => {
            const r = asRecord(m);
            return { gameId: asString(r.governor_id), score: asNumber(asRecord(r.ranks).mystic_trial) };
          })
          .filter((x) => x.gameId && x.score > 0);
      }
      if (!scores?.length) console.error(`Mystic Trial scores of ${alliance} not loaded (status ${res.status})`);
    } catch (err) {
      console.error(`Mystic Trial scores of ${alliance} not loaded`, err);
    }
    await ctx.runMutation(internal.kvk.lookup.finishMystic, { step, scores: scores?.length ? scores : null });
    return null;
  },
});

// Saves one alliance's scores and moves on. A failed alliance is tried once more at the end of the round,
// then keeps its old scores.
export const finishMystic = internalMutation({
  args: { step: v.number(), scores: v.nullable(v.array(v.object({ gameId: v.string(), score: v.number() }))) },
  handler: async (ctx, { step, scores }) => {
    const row = await mysticRow(ctx);
    if (!row || row.step !== step || row.left.length === 0) return null;
    const [alliance, ...rest] = row.left;
    if (scores) {
      const existing = await ctx.db
        .query("mysticScores")
        .withIndex("by_alliance", (q) => q.eq("alliance", alliance))
        .unique();
      const fields = { scores, fetchedAt: Date.now() };
      if (existing) await ctx.db.patch("mysticScores", existing._id, fields);
      else await ctx.db.insert("mysticScores", { alliance, ...fields });
    }
    const again = !scores && !row.retried.includes(alliance);
    const left = again ? [...rest, alliance] : rest;
    await ctx.db.patch("mysticRound", row._id, {
      // Closes this step: whichever of the answer and the timeout comes second is ignored.
      step: step + 1,
      left,
      retried: again ? [...row.retried, alliance] : row.retried,
      ...(left.length === 0 && { endedAt: Date.now() }),
    });
    if (left.length > 0) await ctx.scheduler.runAfter(MYSTIC_GAP_MS, internal.kvk.lookup.nextMystic, {});
    return null;
  },
});

// Each alliance's members from the game, marked with whether they have signed up. Null for a wrong password.
export const notSignedUp = query({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    if (!(await getAccess(ctx, password))) return null;
    const [players, rosters] = await Promise.all([listPlayers(ctx), ctx.db.query("rosters").take(ALLIANCES.length)]);
    const signedUp = new Set(players.map((p) => p.gameId));
    return ALLIANCES.map((tag) => {
      const roster = rosters.find((r) => r.alliance === tag);
      const members = (roster?.members ?? []).map((m) => ({ ...m, signedUp: signedUp.has(m.gameId) }));
      return {
        alliance: tag,
        fetchedAt: roster?.fetchedAt ?? null,
        total: members.length,
        signedUp: members.filter((m) => m.signedUp).length,
        members,
      };
    });
  },
});

// Sign-up helper: find yourself by in-game name among our alliances' members (from the last
// "Update from game"). Returns at most 8 matches; names and game IDs are public in the game anyway.
export const searchMembers = query({
  args: { query: v.string() },
  handler: async (ctx, { query: text }) => {
    const q = text.trim().slice(0, 40);
    if (q.length < 2) return [];
    const rosters = await ctx.db.query("rosters").take(ALLIANCES.length);
    const members = rosters.flatMap((r) =>
      r.members.map((m) => ({ gameId: m.gameId, name: m.name, alliance: r.alliance, tcLevel: m.tcLevel })),
    );
    return searchPlayers(members, q).slice(0, 8);
  },
});
