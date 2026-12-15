// Kingdom transfer rules shared by Convex functions and the browser.

export type TransferStatus = "interested" | "approved" | "invited" | "transferred" | "rejected";
export type TransferInvite = "normal" | "special";

export const TRANSFER_STATUSES: TransferStatus[] = ["interested", "approved", "invited", "transferred", "rejected"];

export const MAX_TRANSFERS = 500;

// Defaults until the admins set their own: in-game limits differ by kingdom, so check them there.
export const DEFAULT_TRANSFER_SETTINGS = { powerCap: 0, normalSlots: 30, specialSlots: 3 };

// Players above this power are shown with a badge on the admin transfer lists.
export const HIGH_POWER = 195_000_000;

// Statuses that take up an invite: approved players are promised one.
export const USES_INVITE: readonly TransferStatus[] = ["approved", "invited", "transferred"];

// The invite a player needs: the admin's choice, else special when over the power cap.
export function inviteOf(p: { invite?: TransferInvite | null; power?: number | null }, powerCap: number): TransferInvite {
  if (p.invite) return p.invite;
  return powerCap > 0 && (p.power ?? 0) > powerCap ? "special" : "normal";
}

// How many normal and special invites are taken.
export function invitesUsed(
  players: { invite?: TransferInvite | null; power?: number | null; status: TransferStatus }[],
  powerCap: number,
) {
  const used = { normal: 0, special: 0 };
  for (const p of players) if (USES_INVITE.includes(p.status)) used[inviteOf(p, powerCap)]++;
  return used;
}

// Share links (see convex/kvk/transferLinks.ts).
export const LINK_MAX_PLAYERS = 200;
export const LINK_DEFAULT_PLAYERS = 50;
// Alliances one link can draw its member list from (each one is a game lookup).
export const LINK_MAX_ALLIANCES = 8;
