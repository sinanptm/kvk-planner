import { ConvexError, v } from "convex/values";
import { mutation, query } from "../_generated/server";
import { getAccess, requireAccess } from "../lib/access";
import { HERO_BY_ID, ROLE_MAX } from "../lib/heroes";

const roleValidator = v.union(
  v.literal("rallyLead"),
  v.literal("garrisonLead"),
  v.literal("rallyJoin"),
  v.literal("garrisonJoin"),
);

const EMPTY = { rallyLead: [], garrisonLead: [], rallyJoin: [], garrisonJoin: [] };

// The heroes picked for each role. Null for a wrong password.
export const plan = query({
  args: { password: v.string() },
  handler: async (ctx, { password }) => {
    const access = await getAccess(ctx, password);
    if (!access) return null;
    const row = await ctx.db.query("heroPlan").first();
    const picks = row
      ? {
          rallyLead: row.rallyLead ?? [],
          garrisonLead: row.garrisonLead ?? [],
          rallyJoin: row.rallyJoin,
          garrisonJoin: row.garrisonJoin,
        }
      : EMPTY;
    return { canEdit: access.battle, picks };
  },
});

// Replaces the heroes of one role, in order.
export const setRole = mutation({
  args: { password: v.string(), role: roleValidator, heroes: v.array(v.string()) },
  handler: async (ctx, { password, role, heroes }) => {
    await requireAccess(ctx, password, "battle");
    if (heroes.some((id) => !HERO_BY_ID.has(id))) throw new ConvexError("Unknown hero.");
    if (new Set(heroes).size !== heroes.length) throw new ConvexError("A hero is picked twice.");
    if (heroes.length > ROLE_MAX[role]) throw new ConvexError(`Pick at most ${ROLE_MAX[role]} heroes.`);
    const row = await ctx.db.query("heroPlan").first();
    if (row) await ctx.db.patch("heroPlan", row._id, { [role]: heroes });
    else await ctx.db.insert("heroPlan", { ...EMPTY, [role]: heroes });
  },
});
