import { ConvexError, v } from "convex/values";
import { internalQuery, mutation, query, type MutationCtx } from "../_generated/server";
import { MAX_KEYS, envKeys, getAccess, ownerRow, requireAccess, saveEnvKeys } from "../lib/access";

// The Access page: the main admin sees every password, changes them, and says what each may change.

// For actions, which can't read the database themselves.
export const check = internalQuery({
  args: { password: v.string() },
  handler: async (ctx, { password }) => await getAccess(ctx, password),
});

// Every password with what it may change. Only for the main admin; null for anyone else.
export const list = query({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    const access = await getAccess(ctx, password);
    if (!access?.owner) return null;
    const rows = (await ownerRow(ctx))
      ? await ctx.db.query("adminKeys").take(MAX_KEYS + 1)
      : envKeys().map((k, i) => ({ ...k, _id: null, _creationTime: i }));
    return rows
      .sort((a, b) => Number(b.owner) - Number(a.owner) || a._creationTime - b._creationTime)
      .map(({ _id, name, password, owner, appointments, battle, transfer, nap }) => ({
        // Null until the passwords are first saved in the app (they still come from the Convex dashboard).
        id: _id,
        name,
        password,
        owner,
        appointments: owner || appointments,
        battle: owner || battle,
        transfer: owner || (transfer ?? false),
        nap: owner || (nap ?? false),
      }));
  },
});

const cleanName = (name: string) => {
  const n = name.trim();
  if (!n || n.length > 40) throw new ConvexError("Name must be 1–40 characters.");
  return n;
};

const cleanPassword = (password: string) => {
  const p = password.trim();
  if (p.length < 6 || p.length > 100) throw new ConvexError("Password must be 6–100 characters.");
  return p;
};

async function ensureUnique(ctx: MutationCtx, password: string, except?: string) {
  const taken = await ctx.db
    .query("adminKeys")
    .withIndex("by_password", (q) => q.eq("password", password))
    .first();
  if (taken && taken._id !== except) throw new ConvexError(`"${taken.name}" already uses this password. Pick another.`);
}

// Finds a saved password by its place in the list shown before anything was saved (env passwords).
async function rowFor(ctx: MutationCtx, id: string | null, envName: string) {
  await saveEnvKeys(ctx);
  if (id) {
    const key = ctx.db.normalizeId("adminKeys", id);
    const row = key && (await ctx.db.get("adminKeys", key));
    if (!row) throw new ConvexError("This password was removed. Reload the page.");
    return row;
  }
  const row = (await ctx.db.query("adminKeys").take(MAX_KEYS + 1)).find((r) => r.name === envName);
  if (!row) throw new ConvexError("This password was removed. Reload the page.");
  return row;
}

export const add = mutation({
  args: {
    password: v.string(),
    name: v.string(),
    newPassword: v.string(),
    appointments: v.boolean(),
    battle: v.boolean(),
    transfer: v.optional(v.boolean()),
    nap: v.optional(v.boolean()),
  },
  handler: async (ctx, { password, name, newPassword, appointments, battle, transfer, nap }) => {
    await requireAccess(ctx, password, "owner");
    await saveEnvKeys(ctx);
    if ((await ctx.db.query("adminKeys").take(MAX_KEYS)).length >= MAX_KEYS)
      throw new ConvexError(`At most ${MAX_KEYS} passwords.`);
    const clean = cleanPassword(newPassword);
    await ensureUnique(ctx, clean);
    await ctx.db.insert("adminKeys", { name: cleanName(name), password: clean, owner: false, appointments, battle, transfer: transfer ?? false, nap: nap ?? false });
  },
});

// Changes a password's name, password or what it may change. The main admin always keeps full access.
export const update = mutation({
  args: {
    password: v.string(),
    id: v.union(v.string(), v.null()),
    // Which password, when id is null: its name in the list.
    envName: v.string(),
    name: v.optional(v.string()),
    newPassword: v.optional(v.string()),
    appointments: v.optional(v.boolean()),
    battle: v.optional(v.boolean()),
    transfer: v.optional(v.boolean()),
    nap: v.optional(v.boolean()),
  },
  handler: async (ctx, { password, id, envName, name, newPassword, appointments, battle, transfer, nap }) => {
    await requireAccess(ctx, password, "owner");
    const row = await rowFor(ctx, id, envName);
    const clean = newPassword === undefined ? undefined : cleanPassword(newPassword);
    if (clean !== undefined) await ensureUnique(ctx, clean, row._id);
    await ctx.db.patch("adminKeys", row._id, {
      ...(name !== undefined && { name: cleanName(name) }),
      ...(clean !== undefined && { password: clean }),
      ...(!row.owner && appointments !== undefined && { appointments }),
      ...(!row.owner && battle !== undefined && { battle }),
      ...(!row.owner && transfer !== undefined && { transfer }),
      ...(!row.owner && nap !== undefined && { nap }),
    });
  },
});

export const remove = mutation({
  args: { password: v.string(), id: v.union(v.string(), v.null()), envName: v.string() },
  handler: async (ctx, { password, id, envName }) => {
    await requireAccess(ctx, password, "owner");
    const row = await rowFor(ctx, id, envName);
    if (row.owner) throw new ConvexError("The main admin's password can't be removed.");
    await ctx.db.delete("adminKeys", row._id);
  },
});
