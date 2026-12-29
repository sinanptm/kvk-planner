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

export const transferInvite = v.union(v.literal("normal"), v.literal("special"));
export const transferStatus = v.union(
  v.literal("interested"),
  v.literal("approved"),
  v.literal("invited"),
  v.literal("transferred"),
  v.literal("rejected"),
);

// Steps for spending too much on an event: 1st warning, 2nd warning, attack, removed from the NAP.
export const napStep = v.union(v.literal(1), v.literal(2), v.literal(3), v.literal(4));

export const ratioValidator = v.object({ infantry: v.number(), cavalry: v.number(), archer: v.number() });

export const kingdomScores = v.array(
  v.object({
    kid: v.number(),
    name: v.optional(v.string()),
    // Total power of the kingdom, and the Mystic Trial total of its top 100.
    power: v.number(),
    mystic: v.number(),
    // Migrant scores of its 20 and 100 strongest governors, added up.
    top20Total: v.optional(v.number()),
    top100Total: v.optional(v.number()),
    // Only in the first snapshots, which saved averages of the top 10 and top 20 instead of totals.
    top10: v.optional(v.number()),
    top20: v.optional(v.number()),
  }),
);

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
    // The 3 heroes every team leader uses. Optional so rows saved without them stay valid.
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
    // May change the kingdom transfer list. Optional so passwords saved before it existed stay valid.
    transfer: v.optional(v.boolean()),
    // May change the warnings for event spending. Optional for the same reason.
    nap: v.optional(v.boolean()),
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
    // Prep days without appointments this KvK. Players don't see them. Missing means every day is open.
    closedDays: v.optional(v.array(dayValidator)),
    // True once players can see their castle battle team on the sign-up page.
    battlePublished: v.optional(v.boolean()),
    // True when players should no longer see their prep entry and turns (prep is over).
    prepHidden: v.optional(v.boolean()),
  }),

  // Kingdom transfer: players from other kingdoms who want to move into ours, and where they stand.
  transfers: defineTable({
    gameId: v.string(),
    name: v.string(),
    // Their current kingdom (server) and alliance there.
    fromKingdom: v.optional(v.number()),
    fromAlliance: v.optional(v.string()),
    power: v.optional(v.number()),
    tcLevel: v.optional(v.number()),
    // Mystic Trial score and migrant score, each with their rank in their own kingdom.
    mystic: v.optional(v.number()),
    mysticRank: v.optional(v.number()),
    migrant: v.optional(v.number()),
    migrantRank: v.optional(v.number()),
    // The alliance they will join here. No longer shown or asked for; old players may have it.
    toAlliance: v.optional(v.string()),
    // Missing means decided by the power cap: over it needs a special invite.
    invite: v.optional(transferInvite),
    status: transferStatus,
    contact: v.optional(v.string()),
    notes: v.optional(v.string()),
    // When the game data was last fetched from the MightPulse API.
    fetchedAt: v.optional(v.number()),
    // Picked through a share link (see transferLinks). submittedBy is from older links that asked for a name.
    linkId: v.optional(v.id("transferLinks")),
    submittedBy: v.optional(v.string()),
  })
    .index("by_gameId", ["gameId"])
    .index("by_status", ["status"])
    .index("by_linkId", ["linkId"]),

  // Share links for the kingdom transfer: someone in another kingdom opens /transfer/<token> and picks,
  // from the members saved with the link, the players who want to move to us.
  transferLinks: defineTable({
    token: v.string(),
    kingdom: v.number(),
    // Who the link is for, e.g. "K1450 · R5 John". Shown to the admins only.
    label: v.string(),
    // Most players the link can add.
    limit: v.number(),
    active: v.boolean(),
    // Ms since epoch. Missing means it never expires.
    expiresAt: v.optional(v.number()),
    // Where the member list comes from: these alliances' members, and/or the kingdom's top 100 by power.
    alliances: v.optional(v.array(v.string())),
    top: v.optional(v.boolean()),
    // How many members are saved, and when they were loaded from the game.
    memberCount: v.optional(v.number()),
    membersAt: v.optional(v.number()),
    // When the member list was deleted because the link expired (see removeExpiredMembers).
    membersRemovedAt: v.optional(v.number()),
    // No longer used: links made before member lists counted their game lookups here.
    checked: v.optional(v.number()),
  })
    .index("by_token", ["token"])
    .index("by_expiresAt", ["expiresAt"]),

  // The members a share link offers, loaded from the game when the link is made. One row per link,
  // kept apart so listing links stays light.
  transferLinkRosters: defineTable({
    linkId: v.id("transferLinks"),
    members: v.array(
      v.object({
        gameId: v.string(),
        name: v.string(),
        alliance: v.optional(v.string()),
        // Their rank in the alliance, like R4.
        rank: v.optional(v.string()),
        power: v.optional(v.number()),
        tcLevel: v.optional(v.number()),
        mystic: v.optional(v.number()),
        mysticRank: v.optional(v.number()),
        migrant: v.optional(v.number()),
        migrantRank: v.optional(v.number()),
      }),
    ),
  }).index("by_linkId", ["linkId"]),

  // Single row: the kingdom transfer limits set by the admins.
  transferSettings: defineTable({
    // Players above this power need a special invite. 0 means no cap set yet.
    powerCap: v.number(),
    normalSlots: v.number(),
    specialSlots: v.number(),
  }),

  // Players warned for spending more than allowed on events (see kvk/nap.ts).
  napPlayers: defineTable({
    gameId: v.string(),
    name: v.string(),
    alliance: v.optional(v.string()),
    step: napStep,
    // When the step last changed.
    changedAt: v.number(),
    // When each step was given and for which event, lowest step first; at most one per step and none
    // above the current one. Missing for players saved before it existed (see timelineOf in lib/nap.ts).
    timeline: v.optional(v.array(v.object({ step: napStep, date: v.string(), event: v.optional(v.string()) }))),
  }).index("by_gameId", ["gameId"]),

  // Every refresh of the kingdom ranking: the 52 kingdoms of our transfer group at that moment, from the
  // MightPulse API (see kvk/kingdoms.ts). Never overwritten, so progress can be followed;
  // admins can delete the ones they don't need.
  kingdomSnapshots: defineTable({
    at: v.number(),
    kingdoms: kingdomScores,
  }),

  // Single row: the running or last refresh of the kingdom ranking.
  kingdomRefresh: defineTable({
    running: v.boolean(),
    startedAt: v.number(),
    // Kingdoms loaded so far.
    done: v.number(),
    // Why the last refresh failed.
    error: v.optional(v.string()),
  }),
});
