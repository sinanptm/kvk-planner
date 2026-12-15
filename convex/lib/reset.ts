// What the main admin can wipe to start a new KvK. Shared by convex/kvk/reset.ts and the Reset page.
export const RESET_PARTS = ["signups", "battle", "heroes", "transfers"] as const;
export type ResetPart = (typeof RESET_PARTS)[number];

// The word typed to confirm a reset.
export const RESET_WORD = "RESET";
