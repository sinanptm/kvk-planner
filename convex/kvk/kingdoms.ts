import { ConvexError, v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation, mutation, query } from "../_generated/server";
import { getAccess, requireAccess } from "../lib/access";
import { GROUP_FIRST, GROUP_LAST, GROUP_SIZE, readKingdom } from "../lib/kingdoms";
import { kingdomScores } from "../schema";
import { asNumber, asRecord, asString, callApi } from "./lookup";

// Ranking of the kingdoms in our transfer group, from the MightPulse API. Every refresh adds a snapshot
// and none is overwritten (admins can delete the ones they don't need), so the admins can follow how each kingdom progresses. One request gives every
// kingdom's power and Mystic Trial; the top 20 and top 100 migrant totals need a request per kingdom.
// Those are spread out: the API allows 60 requests a minute and sign-ups use the same key.

const PAUSE = 1500;
const COOLDOWN = 5 * 60 * 1000;
// A refresh that never reported its end (a crash) stops blocking new ones after this long.
const STALE = 10 * 60 * 1000;
// Newest snapshots sent to the page. Older ones stay saved.
const MAX_SHOWN = 60;

// The newest snapshots, newest first. Null for a wrong password.
export const history = query({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    if (!(await getAccess(ctx, password))) return null;
    const rows = await ctx.db.query("kingdomSnapshots").order("desc").take(MAX_SHOWN);
    return rows.map((r) => ({ id: r._id, at: r.at, kingdoms: r.kingdoms.map(readKingdom) }));
  },
});

// Kept apart from the snapshots, so progress updates don't send them all again.
export const progress = query({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    if (!(await getAccess(ctx, password))) return null;
    const job = await ctx.db.query("kingdomRefresh").first();
    return job && { running: job.running, startedAt: job.startedAt, done: job.done, error: job.error ?? null };
  },
});

// Starts loading a new snapshot in the background.
export const refresh = mutation({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    await requireAccess(ctx, password, "transfer");
    const now = Date.now();
    const job = await ctx.db.query("kingdomRefresh").first();
    if (job?.running && now - job.startedAt < STALE) throw new ConvexError("A refresh is already running.");
    const last = await ctx.db.query("kingdomSnapshots").order("desc").first();
    if (last && now - last.at < COOLDOWN) throw new ConvexError("The ranking was saved less than 5 minutes ago. Try again a bit later.");
    const next = { running: true, startedAt: now, done: 0 };
    if (job) await ctx.db.replace("kingdomRefresh", job._id, next);
    else await ctx.db.insert("kingdomRefresh", next);
    await ctx.scheduler.runAfter(0, internal.kvk.kingdoms.load, { startedAt: now });
    return null;
  },
});

// Deletes the chosen snapshots for good. One that is already gone is skipped.
export const remove = mutation({
  args: { password: v.string(), ids: v.array(v.id("kingdomSnapshots")) },
  handler: async (ctx, { password, ids }) => {
    await requireAccess(ctx, password, "transfer");
    if (ids.length > MAX_SHOWN) throw new ConvexError(`Delete at most ${MAX_SHOWN} refreshes at once.`);
    let deleted = 0;
    for (const id of new Set(ids)) {
      if (!(await ctx.db.get("kingdomSnapshots", id))) continue;
      await ctx.db.delete("kingdomSnapshots", id);
      deleted++;
    }
    return deleted;
  },
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Asks twice: after a failure it waits a minute, so a reached limit has reset.
async function getBody(path: string) {
  for (let attempt = 0; attempt < 2; attempt++) {
    await sleep(attempt ? 60_000 : PAUSE);
    const res = await callApi(path, 20_000).catch((err: unknown) => {
      if (err instanceof ConvexError) throw err;
      return null;
    });
    if (res?.status === 200) return asRecord(res.body);
  }
  throw new ConvexError("MightPulse didn't answer. Nothing was saved. Try again in a few minutes.");
}

const total = (scores: number[]) => scores.reduce((a, b) => a + b, 0);

async function loadKingdoms(onProgress: (done: number) => Promise<unknown>): Promise<Infer<typeof kingdomScores>> {
  const body = await getBody(`/kingdoms?page=1&size=96&q=${GROUP_FIRST}-${GROUP_LAST}`);
  const cards = new Map((Array.isArray(body.kingdoms) ? body.kingdoms.map(asRecord) : []).map((k) => [asNumber(k.kid), k]));
  const kingdoms: Infer<typeof kingdomScores> = [];
  for (let kid = GROUP_FIRST; kid <= GROUP_LAST; kid++) {
    const card = cards.get(kid) ?? {};
    const board = asRecord((await getBody(`/kingdoms/${kid}/ranks?board=migrant_score&limit=100`)).board).rows;
    const scores = (Array.isArray(board) ? board : [])
      .map((r) => asNumber(asRecord(r).score))
      .sort((a, b) => b - a)
      .slice(0, 100);
    const power = asNumber(card.power);
    const mystic = asNumber(card.mystic_trial);
    // A gap would give every kingdom a wrong position, so an incomplete snapshot is never saved.
    if (scores.length < 100 || scores.includes(0) || !power || !mystic)
      throw new ConvexError(`MightPulse has no complete numbers for kingdom ${kid} right now. Nothing was saved. Try again later.`);
    kingdoms.push({
      kid,
      name: asString(card.name).trim().slice(0, 60) || undefined,
      power,
      mystic,
      top20Total: total(scores.slice(0, 20)),
      top100Total: total(scores),
    });
    if (kingdoms.length % 4 === 0) await onProgress(kingdoms.length);
  }
  return kingdoms;
}

export const load = internalAction({
  args: { startedAt: v.number() },
  handler: async (ctx, { startedAt }) => {
    try {
      const kingdoms = await loadKingdoms((done) => ctx.runMutation(internal.kvk.kingdoms.report, { startedAt, done }));
      await ctx.runMutation(internal.kvk.kingdoms.finish, { startedAt, kingdoms });
    } catch (err) {
      const error = err instanceof ConvexError && typeof err.data === "string" ? err.data : "The refresh failed. Nothing was saved.";
      await ctx.runMutation(internal.kvk.kingdoms.fail, { startedAt, error });
    }
    return null;
  },
});

// startedAt tells refreshes apart: one that was given up on can't touch the one after it.
export const report = internalMutation({
  args: { startedAt: v.number(), done: v.number() },
  handler: async (ctx, { startedAt, done }) => {
    const job = await ctx.db.query("kingdomRefresh").first();
    if (job?.startedAt === startedAt) await ctx.db.patch("kingdomRefresh", job._id, { done });
    return null;
  },
});

export const finish = internalMutation({
  args: { startedAt: v.number(), kingdoms: kingdomScores },
  handler: async (ctx, { startedAt, kingdoms }) => {
    const job = await ctx.db.query("kingdomRefresh").first();
    if (job?.startedAt !== startedAt) return null;
    await ctx.db.insert("kingdomSnapshots", { at: Date.now(), kingdoms });
    await ctx.db.patch("kingdomRefresh", job._id, { running: false, done: GROUP_SIZE });
    return null;
  },
});

export const fail = internalMutation({
  args: { startedAt: v.number(), error: v.string() },
  handler: async (ctx, { startedAt, error }) => {
    const job = await ctx.db.query("kingdomRefresh").first();
    if (job?.startedAt === startedAt) await ctx.db.patch("kingdomRefresh", job._id, { running: false, error });
    return null;
  },
});
