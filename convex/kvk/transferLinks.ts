import { ConvexError, v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import { action, internalMutation, internalQuery, mutation, query, type QueryCtx } from "../_generated/server";
import { getAccess, requireAccess } from "../lib/access";
import { KINGDOM_ID } from "../lib/kvk";
import { LINK_MAX_ALLIANCES, LINK_MAX_PLAYERS, MAX_TRANSFERS } from "../lib/transfer";
import {
  allianceMembers,
  byGameId,
  cleanKingdom,
  cleanTag,
  requireTransferAction,
  topPlayers,
  withKingdomRanks,
  type Candidate,
} from "./transfers";

// Share links for the kingdom transfer. An admin makes a link for one kingdom, choosing which of its
// alliances (and/or its top 100 players) to offer; their members are loaded from the game and saved with
// the link. Someone there opens /transfer/<token>, searches the names and adds the players who want to
// move to us. They arrive on the transfer list as "Interested", marked with the link, for the admins.

const MAX_LINKS = 100;
const DAY = 24 * 60 * 60 * 1000;

// 24 random letters and digits: hard to guess, short enough to share.
function newToken() {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

const linkByToken = (ctx: QueryCtx, token: string) =>
  ctx.db
    .query("transferLinks")
    .withIndex("by_token", (q) => q.eq("token", token))
    .unique();

const rosterOf = (ctx: QueryCtx, linkId: Id<"transferLinks">) =>
  ctx.db
    .query("transferLinkRosters")
    .withIndex("by_linkId", (q) => q.eq("linkId", linkId))
    .unique();

const playersOf = (ctx: QueryCtx, linkId: Id<"transferLinks">) =>
  ctx.db
    .query("transfers")
    .withIndex("by_linkId", (q) => q.eq("linkId", linkId))
    .take(LINK_MAX_PLAYERS);

// Why a link can't take players right now, or null when it can.
function closedReason(link: Doc<"transferLinks">, now: number) {
  if (!link.active) return "closed" as const;
  if (link.expiresAt !== undefined && link.expiresAt <= now) return "expired" as const;
  return null;
}

const cleanLimit = (limit: number) => {
  if (!Number.isInteger(limit) || limit < 1 || limit > LINK_MAX_PLAYERS)
    throw new ConvexError(`A link can take 1–${LINK_MAX_PLAYERS} players.`);
  return limit;
};

const cleanLabel = (label: string) => {
  const t = label.trim();
  if (t.length > 60) throw new ConvexError("The name can be at most 60 characters.");
  return t;
};

const cleanDays = (days: number | undefined | null) => {
  if (days != null && (!Number.isInteger(days) || days < 1 || days > 60)) throw new ConvexError("Pick 1–60 days.");
  return days;
};

// ---- The member list a link offers ----

const member = v.object({
  gameId: v.string(),
  name: v.string(),
  alliance: v.optional(v.string()),
  rank: v.optional(v.string()),
  power: v.optional(v.number()),
  tcLevel: v.optional(v.number()),
  mystic: v.optional(v.number()),
  mysticRank: v.optional(v.number()),
  migrant: v.optional(v.number()),
  migrantRank: v.optional(v.number()),
});
type Member = Infer<typeof member>;

const sources = { alliances: v.array(v.string()), top: v.boolean() };

function cleanSources(alliances: string[], top: boolean) {
  const tags = [...new Set(alliances.map(cleanTag))];
  if (tags.length > LINK_MAX_ALLIANCES) throw new ConvexError(`Pick at most ${LINK_MAX_ALLIANCES} alliances.`);
  if (tags.length === 0 && !top) throw new ConvexError("Pick at least one alliance, or the kingdom's top 100.");
  return tags;
}

// Loads the members from the game: one request per alliance, one for the top 100, three for scores.
async function loadMembers(kid: number, tags: string[], top: boolean): Promise<Member[]> {
  const lists = await Promise.all([...tags.map((t) => allianceMembers(kid, t)), top ? topPlayers(kid) : Promise.resolve([])]);
  // Alliance lists come first and know more (rank, TC level), so they win when a player is in both.
  const byId = new Map<string, Candidate>();
  for (const p of lists.flat()) if (!byId.has(p.gameId)) byId.set(p.gameId, p);
  if (byId.size === 0) throw new ConvexError("No members found in the game for these choices.");
  const ranked = await withKingdomRanks(kid, [...byId.values()]);
  return ranked
    .sort((a, b) => (b.power ?? 0) - (a.power ?? 0))
    .map(({ gameId, name, alliance, rank, power, tcLevel, mystic, mysticRank, migrant, migrantRank }) => ({
      gameId,
      name: name.slice(0, 60),
      alliance: alliance?.slice(0, 20),
      rank,
      power,
      tcLevel,
      mystic,
      mysticRank,
      migrant,
      migrantRank,
    }));
}

async function linkSources(kingdom: number, alliances: string[], top: boolean) {
  const kid = cleanKingdom(kingdom);
  if (kid === KINGDOM_ID) throw new ConvexError("That is our own kingdom.");
  const tags = cleanSources(alliances, top);
  return { kid, tags, members: await loadMembers(kid, tags, top) };
}

// ---- Admin side ----

// Every link with how many players it brought. Null for a wrong password.
export const list = query({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    const access = await getAccess(ctx, password);
    if (!access) return null;
    const links = await ctx.db.query("transferLinks").order("desc").take(MAX_LINKS);
    return await Promise.all(
      links.map(async (l) => ({
        _id: l._id,
        createdAt: l._creationTime,
        token: l.token,
        kingdom: l.kingdom,
        label: l.label,
        limit: l.limit,
        active: l.active,
        expiresAt: l.expiresAt ?? null,
        alliances: l.alliances ?? [],
        top: l.top ?? false,
        memberCount: l.memberCount ?? 0,
        membersAt: l.membersAt ?? null,
        membersRemovedAt: l.membersRemovedAt ?? null,
        used: (await playersOf(ctx, l._id)).length,
      })),
    );
  },
});

// Makes a link and saves the members it offers. The game lookups happen first, then one write.
export const create = action({
  args: { password: v.string(), kingdom: v.number(), label: v.string(), limit: v.number(), days: v.optional(v.number()), ...sources },
  returns: v.string(),
  handler: async (ctx, { password, kingdom, label, limit, days, alliances, top }): Promise<string> => {
    await requireTransferAction(ctx, password);
    cleanLabel(label);
    cleanLimit(limit);
    cleanDays(days);
    const { kid, tags, members } = await linkSources(kingdom, alliances, top);
    return await ctx.runMutation(internal.kvk.transferLinks.insertLink, {
      kingdom: kid,
      label,
      limit,
      days,
      alliances: tags,
      top,
      members,
    });
  },
});

export const insertLink = internalMutation({
  args: {
    kingdom: v.number(),
    label: v.string(),
    limit: v.number(),
    days: v.optional(v.number()),
    ...sources,
    members: v.array(member),
  },
  returns: v.string(),
  handler: async (ctx, { kingdom, label, limit, days, alliances, top, members }) => {
    if ((await ctx.db.query("transferLinks").take(MAX_LINKS)).length >= MAX_LINKS)
      throw new ConvexError(`At most ${MAX_LINKS} links. Delete old ones first.`);
    const token = newToken();
    const linkId = await ctx.db.insert("transferLinks", {
      token,
      kingdom,
      label: cleanLabel(label),
      limit: cleanLimit(limit),
      active: true,
      expiresAt: days ? Date.now() + days * DAY : undefined,
      alliances,
      top,
      memberCount: members.length,
      membersAt: Date.now(),
    });
    await ctx.db.insert("transferLinkRosters", { linkId, members });
    return token;
  },
});

// Loads a link's members from the game again, from the same or new alliances.
export const reloadMembers = action({
  args: { password: v.string(), id: v.id("transferLinks"), ...sources },
  returns: v.number(),
  handler: async (ctx, { password, id, alliances, top }): Promise<number> => {
    await requireTransferAction(ctx, password);
    const link: { kingdom: number; expired: boolean } | null = await ctx.runQuery(internal.kvk.transferLinks.kingdomOf, { id });
    if (link === null) throw new ConvexError("This link was deleted.");
    if (link.expired) throw new ConvexError("This link has expired and its member list was deleted. Make a new link.");
    const { tags, members } = await linkSources(link.kingdom, alliances, top);
    await ctx.runMutation(internal.kvk.transferLinks.storeMembers, { id, alliances: tags, top, members });
    return members.length;
  },
});

export const kingdomOf = internalQuery({
  args: { id: v.id("transferLinks") },
  returns: v.union(v.object({ kingdom: v.number(), expired: v.boolean() }), v.null()),
  handler: async (ctx, { id }) => {
    const link = await ctx.db.get("transferLinks", id);
    return link && { kingdom: link.kingdom, expired: closedReason(link, Date.now()) === "expired" };
  },
});

export const storeMembers = internalMutation({
  args: { id: v.id("transferLinks"), ...sources, members: v.array(member) },
  returns: v.null(),
  handler: async (ctx, { id, alliances, top, members }) => {
    const link = await ctx.db.get("transferLinks", id);
    if (!link) throw new ConvexError("This link was deleted.");
    if (closedReason(link, Date.now()) === "expired") throw new ConvexError("This link has expired. Make a new link.");
    const roster = await rosterOf(ctx, id);
    if (roster) await ctx.db.patch("transferLinkRosters", roster._id, { members });
    else await ctx.db.insert("transferLinkRosters", { linkId: id, members });
    await ctx.db.patch("transferLinks", id, { alliances, top, memberCount: members.length, membersAt: Date.now() });
    return null;
  },
});

export const update = mutation({
  args: {
    password: v.string(),
    id: v.id("transferLinks"),
    active: v.optional(v.boolean()),
    label: v.optional(v.string()),
    limit: v.optional(v.number()),
    // Days from now, or null for never.
    days: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, { password, id, active, label, limit, days }) => {
    await requireAccess(ctx, password, "transfer");
    const link = await ctx.db.get("transferLinks", id);
    if (!link) throw new ConvexError("This link was deleted.");
    if (closedReason(link, Date.now()) === "expired" && days !== undefined)
      throw new ConvexError("This link has expired and its member list was deleted. Make a new link.");
    cleanDays(days);
    await ctx.db.patch("transferLinks", id, {
      ...(active !== undefined && { active }),
      ...(label !== undefined && { label: cleanLabel(label) }),
      ...(limit !== undefined && { limit: cleanLimit(limit) }),
      ...(days !== undefined && { expiresAt: days === null ? undefined : Date.now() + days * DAY }),
    });
  },
});

// Deletes the link and its member list. Players it brought stay on the transfer list.
export const remove = mutation({
  args: { password: v.string(), id: v.id("transferLinks") },
  handler: async (ctx, { password, id }) => {
    await requireAccess(ctx, password, "transfer");
    if (!(await ctx.db.get("transferLinks", id))) return;
    for (const p of await playersOf(ctx, id)) await ctx.db.patch("transfers", p._id, { linkId: undefined });
    const roster = await rosterOf(ctx, id);
    if (roster) await ctx.db.delete("transferLinkRosters", roster._id);
    await ctx.db.delete("transferLinks", id);
  },
});

// ---- Cleaning up expired links ----

// Runs every 15 minutes (see crons.ts). Deletes the saved member lists of links that have expired: the
// other kingdom's data is only kept while the link is in use. The link itself stays so admins can still
// see which players it brought, and those players stay on the transfer list.
export const removeExpiredMembers = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const now = Date.now();
    // Links without an end date have no expiresAt and are left out by the range.
    const expired = await ctx.db
      .query("transferLinks")
      .withIndex("by_expiresAt", (q) => q.gt("expiresAt", 0).lte("expiresAt", now))
      .take(MAX_LINKS);
    let removed = 0;
    for (const link of expired) {
      const roster = await rosterOf(ctx, link._id);
      if (roster) await ctx.db.delete("transferLinkRosters", roster._id);
      if (roster || link.memberCount) {
        await ctx.db.patch("transferLinks", link._id, { memberCount: 0, membersRemovedAt: now });
        removed++;
      }
    }
    return removed;
  },
});

// ---- The shared page ----

// What the person with the link sees: the members to pick from and who they added. Statuses, notes and
// other kingdoms' players stay hidden; a member already on our list from elsewhere just shows as taken.
export const open = query({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const link = await linkByToken(ctx, token);
    if (!link) return { state: "missing" as const };
    const [players, roster, listed] = await Promise.all([
      playersOf(ctx, link._id),
      rosterOf(ctx, link._id),
      ctx.db.query("transfers").take(MAX_TRANSFERS),
    ]);
    const state = closedReason(link, Date.now()) ?? ("open" as const);
    const mine = new Set(players.map((p) => p.gameId));
    const elsewhere = new Set(listed.filter((p) => !mine.has(p.gameId)).map((p) => p.gameId));
    return {
      state,
      expiresAt: link.expiresAt ?? null,
      ourKingdom: KINGDOM_ID,
      kingdom: link.kingdom,
      limit: link.limit,
      // The other kingdom's member list is only shown while the link takes players.
      members: (state === "open" ? (roster?.members ?? []) : []).map((m) => ({
        gameId: m.gameId,
        name: m.name,
        alliance: m.alliance ?? null,
        rank: m.rank ?? null,
        power: m.power ?? null,
        tcLevel: m.tcLevel ?? null,
        taken: mine.has(m.gameId) ? ("added" as const) : elsewhere.has(m.gameId) ? ("listed" as const) : null,
      })),
      players: players
        .sort((a, b) => (b.power ?? 0) - (a.power ?? 0))
        .map((p) => ({
          gameId: p.gameId,
          name: p.name,
          alliance: p.fromAlliance ?? null,
          power: p.power ?? null,
          tcLevel: p.tcLevel ?? null,
          // They can take a player back until an admin has moved them on.
          canWithdraw: p.status === "interested",
        })),
    };
  },
});

// Adds one member of the link's list to our transfer list, with the data saved from the game.
export const add = mutation({
  args: { token: v.string(), gameId: v.string() },
  handler: async (ctx, { token, gameId }) => {
    const link = await linkByToken(ctx, token);
    if (!link) throw new ConvexError("This link doesn't exist. Ask the kingdom 2323 admins for a new one.");
    const reason = closedReason(link, Date.now());
    if (reason) throw new ConvexError(reason === "expired" ? "This link has expired." : "This link is closed.");
    const m = (await rosterOf(ctx, link._id))?.members.find((x) => x.gameId === gameId);
    if (!m) throw new ConvexError("This player isn't on the list for this link.");
    if (await byGameId(ctx, gameId)) throw new ConvexError(`${m.name} is already on our list.`);
    if ((await playersOf(ctx, link._id)).length >= link.limit)
      throw new ConvexError("This link is full. Ask the kingdom 2323 admins for more room.");
    if ((await ctx.db.query("transfers").take(MAX_TRANSFERS)).length >= MAX_TRANSFERS)
      throw new ConvexError("Our transfer list is full. Message the kingdom 2323 admins.");
    await ctx.db.insert("transfers", {
      gameId: m.gameId,
      name: m.name,
      fromKingdom: link.kingdom,
      fromAlliance: m.alliance,
      power: m.power,
      tcLevel: m.tcLevel,
      mystic: m.mystic,
      mysticRank: m.mysticRank,
      migrant: m.migrant,
      migrantRank: m.migrantRank,
      status: "interested",
      fetchedAt: link.membersAt,
      linkId: link._id,
    });
    return m.name;
  },
});

// Takes a player back off the list, while no admin has moved them past "Interested".
export const withdraw = mutation({
  args: { token: v.string(), gameId: v.string() },
  handler: async (ctx, { token, gameId }) => {
    const link = await linkByToken(ctx, token);
    if (!link || closedReason(link, Date.now())) throw new ConvexError("This link is closed.");
    const row = await byGameId(ctx, gameId);
    if (!row || row.linkId !== link._id) throw new ConvexError("This player isn't on your list.");
    if (row.status !== "interested") throw new ConvexError("The kingdom 2323 admins already took this player on. Message them instead.");
    await ctx.db.delete("transfers", row._id);
  },
});
