import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const dayValidator = v.union(v.literal("d1"), v.literal("d2"), v.literal("d4"));

export const rosterMemberValidator = v.object({
  gameId: v.string(),
  name: v.string(),
  tcLevel: v.number(),
  rank: v.string(),
  // Optional so lists saved before these were stored stay valid.
  power: v.optional(v.number()),
  kills: v.optional(v.number()),
});

export const ratioValidator = v.object({ infantry: v.number(), cavalry: v.number(), archer: v.number() });

export default defineSchema({
  // KvK Appointment Planner. Speedups are stored in minutes, slots are 0–47 (30-minute turns from 00:00 UTC).
  players: defineTable({
    gameId: v.string(),
    name: v.string(),
    alliance: v.string(),
    // Day 1 construction, Day 2 research, Day 4 training; each day also has its own general speedups.
    d1Construction: v.number(),
    d1General: v.number(),
    d2Research: v.number(),
    d2General: v.number(),
    d4Training: v.number(),
    d4General: v.number(),
    // Town Center level as the game reports it (31-35 = TG1, 36-40 = TG2, ...). Truegold is the amount held.
    // Optional so entries saved before these fields existed stay valid.
    tcLevel: v.optional(v.number()),
    truegold: v.optional(v.number()),
    d1Slots: v.array(v.number()),
    d2Slots: v.array(v.number()),
    d4Slots: v.array(v.number()),
    // Days an admin took this player off: auto-assign never gives them a turn on these days.
    excluded: v.optional(v.array(dayValidator)),
    // Set by an admin once the player has been told their turns.
    informed: v.optional(v.boolean()),
  }).index("by_gameId", ["gameId"]),

  assignments: defineTable({
    day: dayValidator,
    slot: v.number(),
    gameId: v.string(),
    locked: v.boolean(),
  })
    .index("by_day_and_slot", ["day", "slot"])
    .index("by_gameId", ["gameId"]),

  // Results of looking up a game ID in the MightPulse API, so sign-up can trust them.
  // Kept for an hour; sign-up copies name, alliance and Town Center level from here.
  playerLookups: defineTable({
    gameId: v.string(),
    fetchedAt: v.number(),
    status: v.union(
      v.literal("ok"),
      v.literal("not_found"),
      v.literal("wrong_kingdom"),
      v.literal("wrong_alliance"),
    ),
    name: v.optional(v.string()),
    alliance: v.optional(v.string()),
    tcLevel: v.optional(v.number()),
    kid: v.optional(v.number()),
  }).index("by_gameId", ["gameId"]),

  // Latest member list of each alliance from the MightPulse API, for the admin "not signed up" list.
  rosters: defineTable({
    alliance: v.string(),
    fetchedAt: v.number(),
    members: v.array(rosterMemberValidator),
  }).index("by_alliance", ["alliance"]),

  // Mystic Trial score of each alliance's members, from the MightPulse API. Members without a score are left out.
  mysticScores: defineTable({
    alliance: v.string(),
    scores: v.array(v.object({ gameId: v.string(), score: v.number() })),
    fetchedAt: v.optional(v.number()),
  }).index("by_alliance", ["alliance"]),

  // Single row: the round of loading Mystic Trial scores (see lookup.ts).
  mysticRound: defineTable({
    // Alliances still to fetch, next one first. Empty when no round is running.
    left: v.array(v.string()),
    retried: v.array(v.string()),
    total: v.number(),
    step: v.number(),
    endedAt: v.optional(v.number()),
    // When "Update from game" last began.
    rosterAt: v.number(),
  }),

  // Castle battle (Saturday of KvK). Teams are made by the admin; members are game IDs in seat order,
  // and the first one leads. A player is in at most one team.
  battleTeams: defineTable({
    name: v.string(),
    // Most players the team takes. Missing means no limit.
    seats: v.optional(v.number()),
    members: v.array(v.string()),
    // Finished: nobody joins or leaves it (auto-fill and clearing skip it) until it is unlocked.
    locked: v.optional(v.boolean()),
    // Troop ratios every member should use, in percent (each adds up to 100): attacking (rallies)
    // and defending (garrisons). Missing means not set.
    rallyRatio: v.optional(ratioValidator),
    garrisonRatio: v.optional(ratioValidator),
    // Host alliance: members from other alliances move to it for the battle.
    alliance: v.optional(v.string()),
  }),

  // What the admin noted about a player for the castle battle.
  battlePlayers: defineTable({
    gameId: v.string(),
    // Stays where they are (in their team, or out of teams): moves, swaps and auto-fill skip them.
    locked: v.optional(v.boolean()),
    // Not coming to the castle battle: kept out of every team.
    leave: v.optional(v.boolean()),
    // Hero (id from lib/heroes.ts) to put in the first slot when joining a rally, and when reinforcing a garrison.
    rallyHero: v.optional(v.string()),
    garrisonHero: v.optional(v.string()),
  }).index("by_gameId", ["gameId"]),

  // Single row: the heroes joiners use in the KvK, as hero ids from lib/heroes.ts, first pick first.
  // A joiner puts the hero in their first slot; its first skill joins the rally or garrison.
  heroPlan: defineTable({
    // No longer used: leader heroes were dropped. Kept optional so the saved row stays valid.
    rallyLead: v.optional(v.array(v.string())),
    garrisonLead: v.optional(v.array(v.string())),
    rallyJoin: v.array(v.string()),
    garrisonJoin: v.array(v.string()),
  }),

  // Admin passwords. The main admin (owner) manages them on the Access page. Every password can look at
  // everything; appointments and battle say what else it may change. Empty until the main admin first
  // saves a change there: until then the ADMIN_PASSWORD and VIEWER_PASSWORD environment variables are used.
  adminKeys: defineTable({
    name: v.string(),
    password: v.string(),
    owner: v.boolean(),
    appointments: v.boolean(),
    battle: v.boolean(),
  })
    .index("by_password", ["password"])
    .index("by_owner", ["owner"]),

  // Single row.
  settings: defineTable({
    eventName: v.string(),
    // False once the admin closes sign-ups (players can no longer submit). Missing means open.
    submissionsOpen: v.optional(v.boolean()),
    // When sign-ups close by themselves (ms since epoch, UTC), and the scheduled job that closes them.
    closesAt: v.optional(v.number()),
    closeJob: v.optional(v.id("_scheduled_functions")),
    schedulePublished: v.boolean(),
    // Day 1 of KvK prep as "YYYY-MM-DD" (UTC). Day 2 and Day 4 follow from it.
    startDate: v.optional(v.string()),
    // True once players can see their castle battle team on the sign-up page.
    battlePublished: v.optional(v.boolean()),
    // True when players should no longer see their prep entry and turns (prep is over).
    prepHidden: v.optional(v.boolean()),
  }),
});
