import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

// Who a password belongs to and what it may change. The main admin can change everything and manages
// the passwords. Other passwords can always look at everything; each one may also change appointment
// things (sign-ups, prep turns, players), castle battle things (teams, heroes), the kingdom transfer list and/or the warnings.
export type Access = {
  name: string;
  owner: boolean;
  appointments: boolean;
  battle: boolean;
  transfer: boolean;
  nap: boolean;
};

// What a change needs: one of these areas (the main admin has all of them).
export type Area = "appointments" | "battle" | "transfer" | "nap" | "owner";

const OWNER_NAME = "Main admin";
const VIEWER_NAME = "View only";
export const MAX_KEYS = 30;

const toAccess = (row: Pick<Doc<"adminKeys">, "name" | "owner" | "appointments" | "battle" | "transfer" | "nap">): Access =>
  row.owner
    ? { name: row.name, owner: true, appointments: true, battle: true, transfer: true, nap: true }
    : { name: row.name, owner: false, appointments: row.appointments, battle: row.battle, transfer: row.transfer ?? false, nap: row.nap ?? false };

export const ownerRow = (ctx: QueryCtx) =>
  ctx.db
    .query("adminKeys")
    .withIndex("by_owner", (q) => q.eq("owner", true))
    .first();

// Until the main admin saves passwords in the app, the ADMIN_PASSWORD and VIEWER_PASSWORD
// environment variables set in the Convex dashboard are the passwords.
export function envKeys() {
  const keys: Omit<Doc<"adminKeys">, "_id" | "_creationTime">[] = [];
  const admin = process.env.ADMIN_PASSWORD;
  const viewer = process.env.VIEWER_PASSWORD;
  if (admin) keys.push({ name: OWNER_NAME, password: admin, owner: true, appointments: true, battle: true, transfer: true, nap: true });
  if (viewer && viewer !== admin)
    keys.push({ name: VIEWER_NAME, password: viewer, owner: false, appointments: false, battle: false, transfer: false, nap: false });
  return keys;
}

// Null for a wrong password.
export async function getAccess(ctx: QueryCtx, password: string): Promise<Access | null> {
  if (!password) return null;
  const row = await ctx.db
    .query("adminKeys")
    .withIndex("by_password", (q) => q.eq("password", password))
    .first();
  if (row) return toAccess(row);
  if (await ownerRow(ctx)) return null;
  const env = envKeys().find((k) => k.password === password);
  return env ? toAccess(env) : null;
}

const AREA_TEXT: Record<Area, string> = {
  appointments: "appointments (sign-ups, prep turns and players)",
  battle: "the castle battle (teams and heroes)",
  transfer: "the kingdom transfer list",
  nap: "the warnings",
  owner: "passwords and access",
};

export async function requireAccess(ctx: QueryCtx, password: string, area: Area): Promise<Access> {
  const access = await getAccess(ctx, password);
  if (!access) {
    if (!process.env.ADMIN_PASSWORD && !(await ownerRow(ctx)))
      throw new ConvexError("ADMIN_PASSWORD is not set in the Convex dashboard.");
    throw new ConvexError("Wrong admin password.");
  }
  const allowed = area === "owner" ? access.owner : access[area];
  if (!allowed) throw new ConvexError(`Your password can't change ${AREA_TEXT[area]}. Ask the main admin.`);
  return access;
}

// Copies the environment passwords into the table the first time the main admin changes access,
// so that from then on the table alone decides.
export async function saveEnvKeys(ctx: MutationCtx) {
  if (await ownerRow(ctx)) return;
  for (const key of envKeys()) await ctx.db.insert("adminKeys", key);
}
