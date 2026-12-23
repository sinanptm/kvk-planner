import { ConvexError, v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { action, internalMutation, internalQuery, mutation, query, type ActionCtx, type MutationCtx, type QueryCtx } from "../_generated/server";
import { getAccess, requireAccess } from "../lib/access";
import { DEFAULT_TRANSFER_SETTINGS, MAX_TRANSFERS } from "../lib/transfer";
import { transferInvite, transferStatus } from "../schema";
import { asNumber, asRecord, asString, callApi, cleanLookupId } from "./lookup";

// The Transfer page: players from other kingdoms who want to move into ours. Every admin password can
// look; only passwords allowed to change the transfer list can add, edit or remove players.

const readTransferSettings = async (ctx: QueryCtx) => {
  const row = await ctx.db.query("transferSettings").first();
  return row
    ? { powerCap: row.powerCap, normalSlots: row.normalSlots, specialSlots: row.specialSlots }
    : DEFAULT_TRANSFER_SETTINGS;
};

// Everything the page needs. Null for a wrong password so the page can log out.
export const board = query({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    const access = await getAccess(ctx, password);
    if (!access) return null;
    const [settings, players] = await Promise.all([
      readTransferSettings(ctx),
      ctx.db.query("transfers").take(MAX_TRANSFERS),
    ]);
    return { canEdit: access.transfer, settings, players };
  },
});

// ---- Checking and cleaning what admins type ----

const text = (value: string | undefined, max: number, what: string) => {
  if (value === undefined) return undefined;
  const t = value.trim();
  if (t.length > max) throw new ConvexError(`${what} can be at most ${max} characters.`);
  return t || undefined;
};

const whole = (value: number | undefined, min: number, max: number, what: string) => {
  if (value === undefined) return undefined;
  if (!Number.isFinite(value) || value < min || value > max) throw new ConvexError(`${what} must be ${min}–${max}.`);
  return Math.round(value);
};

const detailFields = {
  name: v.optional(v.string()),
  fromKingdom: v.optional(v.number()),
  fromAlliance: v.optional(v.string()),
  power: v.optional(v.number()),
  tcLevel: v.optional(v.number()),
  // No longer asked for; still accepted from pages opened before it was removed.
  toAlliance: v.optional(v.string()),
  contact: v.optional(v.string()),
  notes: v.optional(v.string()),
};
const detailsValidator = v.object(detailFields);
type Details = Infer<typeof detailsValidator>;

function cleanDetails(d: Details) {
  const name = d.name === undefined ? undefined : text(d.name, 40, "Name");
  if (d.name !== undefined && !name) throw new ConvexError("Enter the player's name.");
  return {
    name,
    fromKingdom: whole(d.fromKingdom, 1, 99_999, "Kingdom"),
    fromAlliance: text(d.fromAlliance, 10, "Alliance"),
    power: whole(d.power, 0, 1e12, "Power"),
    tcLevel: whole(d.tcLevel, 0, 60, "TC level"),
    toAlliance: text(d.toAlliance, 10, "Alliance"),
    contact: text(d.contact, 100, "Contact"),
    notes: text(d.notes, 500, "Notes"),
  };
}

export const byGameId = (ctx: QueryCtx, gameId: string) =>
  ctx.db
    .query("transfers")
    .withIndex("by_gameId", (q) => q.eq("gameId", gameId))
    .first();

async function getRow(ctx: MutationCtx, id: string) {
  const key = ctx.db.normalizeId("transfers", id);
  const row = key && (await ctx.db.get("transfers", key));
  if (!row) throw new ConvexError("This player was removed. Reload the page.");
  return row;
}

// ---- Changes ----

export const update = mutation({
  args: {
    password: v.string(),
    id: v.string(),
    ...detailsValidator.fields,
    status: v.optional(transferStatus),
    // Null goes back to deciding by the power cap.
    invite: v.optional(v.union(transferInvite, v.null())),
  },
  handler: async (ctx, { password, id, status, invite, ...details }) => {
    await requireAccess(ctx, password, "transfer");
    const row = await getRow(ctx, id);
    const clean = cleanDetails(details);
    // Only fields that were sent change. An empty text field is cleared (patching undefined removes it).
    const patch: Partial<Doc<"transfers">> = {};
    for (const [key, value] of Object.entries(clean) as [keyof typeof clean, unknown][])
      if (details[key] !== undefined) Object.assign(patch, { [key]: value });
    if (status !== undefined) patch.status = status;
    if (invite !== undefined) patch.invite = invite ?? undefined;
    await ctx.db.patch("transfers", row._id, patch);
  },
});

export const remove = mutation({
  args: { password: v.string(), id: v.string() },
  handler: async (ctx, { password, id }) => {
    await requireAccess(ctx, password, "transfer");
    const row = await getRow(ctx, id);
    await ctx.db.delete("transfers", row._id);
  },
});

// Players ticked on the page. Ones removed meanwhile by another admin are skipped.
async function getPicked(ctx: MutationCtx, ids: string[]) {
  if (ids.length > MAX_TRANSFERS) throw new ConvexError(`Pick at most ${MAX_TRANSFERS} players.`);
  const keys = new Set(ids.map((id) => ctx.db.normalizeId("transfers", id)).filter((key) => key !== null));
  const rows = await Promise.all([...keys].map((key) => ctx.db.get("transfers", key)));
  return rows.filter((row) => row !== null);
}

// The same change for many players at once. Returns how many were changed.
export const updateMany = mutation({
  args: {
    password: v.string(),
    ids: v.array(v.string()),
    status: v.optional(transferStatus),
    // Null goes back to deciding by the power cap.
    invite: v.optional(v.union(transferInvite, v.null())),
  },
  returns: v.number(),
  handler: async (ctx, { password, ids, status, invite }) => {
    await requireAccess(ctx, password, "transfer");
    const patch: Partial<Doc<"transfers">> = {};
    if (status !== undefined) patch.status = status;
    if (invite !== undefined) patch.invite = invite ?? undefined;
    const rows = await getPicked(ctx, ids);
    for (const row of rows) await ctx.db.patch("transfers", row._id, patch);
    return rows.length;
  },
});

export const removeMany = mutation({
  args: { password: v.string(), ids: v.array(v.string()) },
  returns: v.number(),
  handler: async (ctx, { password, ids }) => {
    await requireAccess(ctx, password, "transfer");
    const rows = await getPicked(ctx, ids);
    for (const row of rows) await ctx.db.delete("transfers", row._id);
    return rows.length;
  },
});

export const saveSettings = mutation({
  args: {
    password: v.string(),
    powerCap: v.optional(v.number()),
    normalSlots: v.optional(v.number()),
    specialSlots: v.optional(v.number()),
  },
  handler: async (ctx, { password, ...change }) => {
    await requireAccess(ctx, password, "transfer");
    const next = {
      ...(await readTransferSettings(ctx)),
      ...(change.powerCap !== undefined && { powerCap: whole(change.powerCap, 0, 1e12, "Power cap")! }),
      ...(change.normalSlots !== undefined && { normalSlots: whole(change.normalSlots, 0, 200, "Normal invites")! }),
      ...(change.specialSlots !== undefined && { specialSlots: whole(change.specialSlots, 0, 50, "Special invites")! }),
    };
    const row = await ctx.db.query("transferSettings").first();
    if (row) await ctx.db.replace("transferSettings", row._id, next);
    else await ctx.db.insert("transferSettings", next);
  },
});

// ---- Game data from the MightPulse API ----

// Mystic Trial and migrant scores, with the player's rank in their own kingdom.
const rankFields = {
  mystic: v.optional(v.number()),
  mysticRank: v.optional(v.number()),
  migrant: v.optional(v.number()),
  migrantRank: v.optional(v.number()),
};
type Ranks = { mystic?: number; mysticRank?: number; migrant?: number; migrantRank?: number };

// Reads the "ranks" section of a player lookup.
export function ranksOf(raw: unknown): Ranks {
  const r = asRecord(raw);
  return {
    mystic: asNumber(r.mystic_trial) || undefined,
    mysticRank: asNumber(r.mystic_rank) || undefined,
    migrant: asNumber(r.migrant_score) || undefined,
    migrantRank: asNumber(r.migrant_rank) || undefined,
  };
}

const gameData = v.object({
  status: v.union(v.literal("ok"), v.literal("not_found"), v.literal("pending"), v.literal("error")),
  name: v.optional(v.string()),
  fromKingdom: v.optional(v.number()),
  fromAlliance: v.optional(v.string()),
  power: v.optional(v.number()),
  tcLevel: v.optional(v.number()),
  ...rankFields,
});
type GameData = Infer<typeof gameData>;

// Game lookups use the shared daily API limit, so only passwords that may change the list can make them.
export async function requireTransferAction(ctx: ActionCtx, password: string) {
  const access = await ctx.runQuery(internal.kvk.access.check, { password });
  if (!access) throw new ConvexError("Wrong admin password.");
  if (!access.transfer) throw new ConvexError("Your password can't change the kingdom transfer list. Ask the main admin.");
}

async function fetchPlayer(ctx: ActionCtx, password: string, rawId: string): Promise<GameData> {
  await requireTransferAction(ctx, password);
  const gameId = cleanLookupId(rawId);
  let res: { status: number; body: unknown };
  try {
    res = await callApi(`/players/${gameId}?include=base,ranks&wait=10`);
  } catch (err) {
    if (err instanceof ConvexError) throw err;
    return { status: "error" };
  }
  if (res.status === 202) return { status: "pending" };
  if (res.status === 404) return { status: "not_found" };
  if (res.status !== 200) return { status: "error" };
  const p = asRecord(asRecord(res.body).player);
  const kid = asNumber(p.kid);
  const power = asNumber(p.power);
  const tcLevel = asNumber(p.town_center_level);
  return {
    status: "ok",
    name: asString(p.nick_name).trim() || undefined,
    fromKingdom: kid || undefined,
    fromAlliance: (asString(asRecord(p.alliance).abbr) || asString(p.alliance_abbr)).trim() || undefined,
    power: power || undefined,
    tcLevel: tcLevel || undefined,
    ...ranksOf(asRecord(res.body).ranks),
  };
}

const gameDataFields = {
  name: v.optional(v.string()),
  fromKingdom: v.optional(v.number()),
  fromAlliance: v.optional(v.string()),
  power: v.optional(v.number()),
  tcLevel: v.optional(v.number()),
  ...rankFields,
};

// Keeps what the admin typed where the game sent nothing.
const gamePatch = (data: Record<string, string | number | undefined>) => ({
  ...Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)),
  fetchedAt: Date.now(),
});

export const storeGameData = internalMutation({
  args: { id: v.id("transfers"), ...gameDataFields },
  handler: async (ctx, { id, ...data }) => {
    if (!(await ctx.db.get("transfers", id))) return null;
    await ctx.db.patch("transfers", id, gamePatch(data));
    return null;
  },
});

export const gameIdOf = internalQuery({
  args: { id: v.id("transfers") },
  handler: async (ctx, { id }) => (await ctx.db.get("transfers", id))?.gameId ?? null,
});

// Updates one listed player's power, kingdom and alliance from the game.
export const refresh = action({
  args: { password: v.string(), id: v.id("transfers") },
  returns: gameData,
  handler: async (ctx, { password, id }): Promise<GameData> => {
    const gameId: string | null = await ctx.runQuery(internal.kvk.transfers.gameIdOf, { id });
    if (!gameId) throw new ConvexError("This player was removed. Reload the page.");
    const data = await fetchPlayer(ctx, password, gameId);
    if (data.status === "ok") {
      const { status: _status, ...fields } = data;
      await ctx.runMutation(internal.kvk.transfers.storeGameData, { id, ...fields });
    }
    return data;
  },
});

// ---- Adding many players at once: from another kingdom's top players or one of its alliances ----

export const KINGDOM_MAX = 99_999;
export const cleanKingdom = (kid: number) => {
  if (!Number.isInteger(kid) || kid < 1 || kid > KINGDOM_MAX) throw new ConvexError("Enter a kingdom number.");
  return kid;
};

// A player offered for picking. Fields the game didn't send are left out.
export const candidate = v.object({
  gameId: v.string(),
  name: v.string(),
  alliance: v.optional(v.string()),
  power: v.optional(v.number()),
  tcLevel: v.optional(v.number()),
  rank: v.optional(v.string()),
  // Their kingdom, when the list mixes kingdoms (lookup by game IDs).
  kingdom: v.optional(v.number()),
  // Seconds since epoch, as the API sends it.
  lastActiveAt: v.optional(v.number()),
  ...rankFields,
});
export type Candidate = Infer<typeof candidate>;

const apiFailure = (status: number) =>
  new ConvexError(
    status === 404
      ? "Not found in the game. Check the kingdom number and alliance tag."
      : status === 429
        ? "Too many game lookups this minute. Wait a minute and try again."
        : "Couldn't reach the game right now. Try again in a minute.",
  );

export async function getJson(path: string) {
  let res: { status: number; body: unknown };
  try {
    res = await callApi(path);
  } catch (err) {
    if (err instanceof ConvexError) throw err;
    throw apiFailure(0);
  }
  if (res.status !== 200) throw apiFailure(res.status);
  return asRecord(res.body);
}

const boardRows = (body: Record<string, unknown>) => {
  const rows = asRecord(body.board).rows;
  return Array.isArray(rows) ? rows.map(asRecord) : [];
};

// Adds Mystic Trial and migrant scores, and missing TC levels, from the kingdom's top-100 boards
// (three API requests). Players below the top 100, or a board that fails to load, just have no value.
export async function withKingdomRanks(kid: number, players: Candidate[]): Promise<Candidate[]> {
  const board = async (key: string) => {
    const byId = new Map<string, { score: number; rank: number }>();
    try {
      for (const r of boardRows(await getJson(`/kingdoms/${kid}/ranks?board=${key}&limit=100`))) {
        byId.set(asString(r.governor_id), { score: asNumber(r.score), rank: asNumber(r.rank) });
      }
    } catch {
      // Scores are extra; the player list still works without them.
    }
    return byId;
  };
  const [mystic, migrant, town] = await Promise.all([board("mystic_trial"), board("migrant_score"), board("town_center")]);
  return players.map((p) => {
    const m = mystic.get(p.gameId);
    const g = migrant.get(p.gameId);
    return {
      ...p,
      tcLevel: p.tcLevel ?? (town.get(p.gameId)?.score || undefined),
      mystic: m?.score || undefined,
      mysticRank: m?.rank || undefined,
      migrant: g?.score || undefined,
      migrantRank: g?.rank || undefined,
    };
  });
}

// The 100 strongest alliances of a kingdom, to pick one from. One API request.
export const kingdomAlliances = action({
  args: { password: v.string(), kid: v.number() },
  returns: v.array(v.object({ tag: v.string(), name: v.string(), power: v.number(), members: v.number() })),
  handler: async (ctx, { password, kid }) => {
    await requireTransferAction(ctx, password);
    const body = await getJson(`/kingdoms/${cleanKingdom(kid)}/ranks?board=alliance_power&limit=100`);
    return boardRows(body)
      .map((r) => ({
        tag: asString(r.abbr).trim(),
        name: asString(r.name).trim(),
        power: asNumber(r.score),
        members: asNumber(r.member_count),
      }))
      .filter((a) => a.tag);
  },
});

// The 100 strongest players of a kingdom, without scores. One API request.
export async function topPlayers(kid: number): Promise<Candidate[]> {
  const body = await getJson(`/kingdoms/${cleanKingdom(kid)}/ranks?board=personal_power&limit=100`);
  return boardRows(body)
    .map((r) => ({
      gameId: asString(r.governor_id),
      name: asString(r.nick_name).trim(),
      alliance: asString(r.alliance_abbr).trim() || undefined,
      power: asNumber(r.score) || undefined,
    }))
    .filter((p) => p.gameId && p.name);
}

export const cleanTag = (tag: string) => {
  const t = tag.trim();
  if (!/^[\p{L}\p{N}]{1,6}$/u.test(t)) throw new ConvexError("Enter the alliance tag, like ABC.");
  return t;
};

// Every member of one alliance in another kingdom, without scores. One API request.
export async function allianceMembers(kid: number, tag: string): Promise<Candidate[]> {
  const t = cleanTag(tag);
  const body = await getJson(`/alliances/${cleanKingdom(kid)}/${encodeURIComponent(t)}?include=info,roster`);
  const raw = body.members;
  if (!Array.isArray(raw)) throw apiFailure(0);
  return raw
    .map(asRecord)
    .map((m) => ({
      gameId: asString(m.governor_id),
      name: asString(m.nick_name).trim(),
      alliance: t,
      power: asNumber(m.power) || undefined,
      tcLevel: asNumber(m.town_center_level) || undefined,
      rank: asString(m.alliance_rank_label) || undefined,
      lastActiveAt: asNumber(m.last_active_at) || undefined,
    }))
    .filter((p) => p.gameId && p.name);
}

// The 100 strongest players of a kingdom. Four API requests: the power board and three more boards.
export const kingdomPlayers = action({
  args: { password: v.string(), kid: v.number() },
  returns: v.array(candidate),
  handler: async (ctx, { password, kid }): Promise<Candidate[]> => {
    await requireTransferAction(ctx, password);
    return await withKingdomRanks(kid, await topPlayers(kid));
  },
});

// Every member of one alliance in another kingdom. Four API requests: the member list and three boards.
export const alliancePlayers = action({
  args: { password: v.string(), kid: v.number(), tag: v.string() },
  returns: v.array(candidate),
  handler: async (ctx, { password, kid, tag }): Promise<Candidate[]> => {
    await requireTransferAction(ctx, password);
    return await withKingdomRanks(kid, await allianceMembers(kid, tag));
  },
});

// Most game IDs one lookup may ask for. Each ID counts as one API request.
const IDS_PER_LOOKUP = 50;
const playersPath = (ids: string[]) => `/players?ids=${ids.join(",")}&include=base,ranks&wait=10`;

// Reads the answer of a lookup of many game IDs.
function readPlayers(body: Record<string, unknown>) {
  const list = (key: string) => (Array.isArray(body[key]) ? (body[key] as unknown[]).map(asString) : []);
  const raw = Array.isArray(body.players) ? body.players.map(asRecord) : [];
  const players = raw
    .map((r) => {
      const p = asRecord(r.player);
      const alliance = asRecord(p.alliance);
      return {
        gameId: asString(p.governor_id),
        name: asString(p.nick_name).trim(),
        alliance: asString(alliance.abbr).trim() || undefined,
        power: asNumber(p.power) || undefined,
        tcLevel: asNumber(p.town_center_level) || undefined,
        rank: asString(alliance.rank_label) || undefined,
        kingdom: asNumber(p.kid) || undefined,
        lastActiveAt: asNumber(p.last_active_at) || undefined,
        ...ranksOf(r.ranks),
      };
    })
    .filter((p) => p.gameId && p.name);
  return { players, notFound: list("not_found"), pending: [...list("pending"), ...list("failed")] };
}

// Looks up to 50 game IDs in one call (each ID counts as one API request).
export const playersByIds = action({
  args: { password: v.string(), ids: v.array(v.string()) },
  returns: v.object({ players: v.array(candidate), notFound: v.array(v.string()), pending: v.array(v.string()) }),
  handler: async (ctx, { password, ids }) => {
    await requireTransferAction(ctx, password);
    const clean = [...new Set(ids.map(cleanLookupId))];
    if (clean.length === 0) throw new ConvexError("Enter at least one game ID.");
    if (clean.length > IDS_PER_LOOKUP) throw new ConvexError(`At most ${IDS_PER_LOOKUP} game IDs at a time.`);
    return readPlayers(await getJson(playersPath(clean)));
  },
});

export const storeGameDataMany = internalMutation({
  args: { players: v.array(v.object({ gameId: v.string(), ...gameDataFields })) },
  handler: async (ctx, { players }): Promise<number> => {
    let updated = 0;
    for (const { gameId, ...data } of players) {
      const row = await byGameId(ctx, gameId);
      if (!row) continue;
      await ctx.db.patch("transfers", row._id, gamePatch(data));
      updated++;
    }
    return updated;
  },
});

// How many lookups are left this minute, and the seconds until the count starts over. Free to ask. The
// limit is shared by the whole MightPulse account, so other lookups use it up too.
async function lookupsLeft() {
  const body = await getJson("/usage");
  const minute = asRecord(body.minute);
  if (asNumber(asRecord(body.daily).remaining) < 1)
    throw new ConvexError("Today's game lookups are used up. Try again after 00:00 UTC.");
  const resetsAt = Date.parse(asString(minute.resets_at));
  const seconds = Number.isFinite(resetsAt) ? Math.ceil((resetsAt - Date.now()) / 1000) : 60;
  return { left: asNumber(minute.remaining), wait: Math.min(Math.max(seconds, 1), 60) + 1 };
}

// Updates listed players from the game: the first ones sent, as many as this minute's lookup limit allows.
// The page calls this again with the rest, after waiting "wait" seconds when that isn't 0.
export const refreshMany = action({
  args: { password: v.string(), gameIds: v.array(v.string()) },
  returns: v.object({
    checked: v.number(),
    updated: v.number(),
    notFound: v.number(),
    pending: v.number(),
    wait: v.number(),
  }),
  handler: async (ctx, { password, gameIds }) => {
    await requireTransferAction(ctx, password);
    if (gameIds.length === 0 || gameIds.length > MAX_TRANSFERS)
      throw new ConvexError(`Update 1–${MAX_TRANSFERS} players at a time.`);
    const none = { checked: 0, updated: 0, notFound: 0, pending: 0 };
    const { left, wait } = await lookupsLeft();
    const batch = gameIds.slice(0, Math.min(left, IDS_PER_LOOKUP)).map(cleanLookupId);
    if (batch.length === 0) return { ...none, wait };
    let res: { status: number; body: unknown };
    try {
      res = await callApi(playersPath(batch));
    } catch (err) {
      if (err instanceof ConvexError) throw err;
      throw apiFailure(0);
    }
    // Someone else used the lookups in between.
    if (res.status === 429) return { ...none, wait };
    if (res.status !== 200) throw apiFailure(res.status);
    const { players, notFound, pending } = readPlayers(asRecord(res.body));
    const updated: number = await ctx.runMutation(internal.kvk.transfers.storeGameDataMany, {
      players: players.map((p) => ({
        gameId: p.gameId,
        name: p.name,
        fromKingdom: p.kingdom,
        fromAlliance: p.alliance,
        power: p.power,
        tcLevel: p.tcLevel,
        mystic: p.mystic,
        mysticRank: p.mysticRank,
        migrant: p.migrant,
        migrantRank: p.migrantRank,
      })),
    });
    return { checked: batch.length, updated, notFound: notFound.length, pending: pending.length, wait: 0 };
  },
});

// Adds the picked players. Players already on the list are skipped, not changed.
export const addMany = mutation({
  args: {
    password: v.string(),
    // For players whose own kingdom isn't known.
    fromKingdom: v.optional(v.number()),
    players: v.array(candidate.omit("rank", "lastActiveAt")),
    toAlliance: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, { password, fromKingdom, players, toAlliance, notes }) => {
    await requireAccess(ctx, password, "transfer");
    if (players.length > 100) throw new ConvexError("Add at most 100 players at a time.");
    const listed = (await ctx.db.query("transfers").take(MAX_TRANSFERS)).length;
    if (listed + players.length > MAX_TRANSFERS) throw new ConvexError(`At most ${MAX_TRANSFERS} players on the list.`);
    const shared = cleanDetails({ fromKingdom, toAlliance, notes });
    let added = 0;
    let skipped = 0;
    const seen = new Set<string>();
    for (const p of players) {
      const gameId = cleanLookupId(p.gameId);
      if (seen.has(gameId) || (await byGameId(ctx, gameId))) {
        skipped++;
        continue;
      }
      seen.add(gameId);
      const clean = cleanDetails({ name: p.name, fromAlliance: p.alliance, power: p.power, tcLevel: p.tcLevel });
      await ctx.db.insert("transfers", {
        gameId,
        name: clean.name ?? gameId,
        fromKingdom: whole(p.kingdom, 1, KINGDOM_MAX, "Kingdom") ?? shared.fromKingdom,
        fromAlliance: clean.fromAlliance,
        power: clean.power,
        tcLevel: clean.tcLevel,
        mystic: whole(p.mystic, 0, 1e9, "Mystic Trial"),
        mysticRank: whole(p.mysticRank, 0, 1e6, "Mystic Trial rank"),
        migrant: whole(p.migrant, 0, 1e12, "Migrant score"),
        migrantRank: whole(p.migrantRank, 0, 1e6, "Migrant rank"),
        toAlliance: shared.toAlliance,
        notes: shared.notes,
        status: "interested",
        fetchedAt: Date.now(),
      });
      added++;
    }
    return { added, skipped };
  },
});
