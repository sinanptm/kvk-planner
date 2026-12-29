// The kingdoms of our transfer group and how they are ranked, shared by Convex functions and the browser.

export const GROUP_NUMBER = 10;
export const GROUP_FIRST = 2296;
export const GROUP_LAST = 2347;
export const GROUP_SIZE = GROUP_LAST - GROUP_FIRST + 1;

// The numbers shown for each kingdom. Higher is better for all of them.
export const KINGDOM_METRICS = ["top20", "top100", "mystic", "power"] as const;
export type KingdomMetric = (typeof KINGDOM_METRICS)[number];
// Null when a snapshot doesn't have the number.
export type KingdomScores = { kid: number; name?: string } & Record<KingdomMetric, number | null>;
export type RankedKingdom = KingdomScores & { ranks: Record<KingdomMetric, number | null> };

type SavedKingdom = {
  kid: number;
  name?: string;
  power: number;
  mystic: number;
  top20Total?: number;
  top100Total?: number;
  top20?: number;
};

// The first snapshots saved the average of the top 20, so their total is 20 times that. They have no top 100.
export const readKingdom = (k: SavedKingdom): KingdomScores => ({
  kid: k.kid,
  name: k.name,
  top20: k.top20Total ?? (k.top20 === undefined ? null : k.top20 * 20),
  top100: k.top100Total ?? null,
  mystic: k.mystic,
  power: k.power,
});

// Positions follow from the saved numbers, so every snapshot can be ranked again. Equal numbers share a position.
export function rankKingdoms(kingdoms: KingdomScores[]): RankedKingdom[] {
  const position = (metric: KingdomMetric, value: number | null) =>
    value === null ? null : 1 + kingdoms.filter((k) => (k[metric] ?? 0) > value).length;
  return kingdoms.map((k) => ({
    ...k,
    ranks: {
      top20: position("top20", k.top20),
      top100: position("top100", k.top100),
      mystic: position("mystic", k.mystic),
      power: position("power", k.power),
    },
  }));
}
