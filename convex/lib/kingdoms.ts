// The kingdoms of our transfer group and how they are ranked, shared by Convex functions and the browser.

export const GROUP_NUMBER = 10;
export const GROUP_FIRST = 2296;
export const GROUP_LAST = 2347;
export const GROUP_SIZE = GROUP_LAST - GROUP_FIRST + 1;

// The numbers saved for each kingdom. Higher is better for all of them.
export const KINGDOM_METRICS = ["top20", "top10", "mystic", "power"] as const;
export type KingdomMetric = (typeof KINGDOM_METRICS)[number];
export type KingdomScores = { kid: number; name?: string } & Record<KingdomMetric, number>;
export type RankedKingdom = KingdomScores & { ranks: Record<KingdomMetric, number> };

// Positions follow from the saved numbers, so every snapshot can be ranked again. Equal numbers share a position.
export function rankKingdoms(kingdoms: KingdomScores[]): RankedKingdom[] {
  const position = (metric: KingdomMetric, value: number) => 1 + kingdoms.filter((k) => k[metric] > value).length;
  return kingdoms.map((k) => ({
    ...k,
    ranks: {
      top20: position("top20", k.top20),
      top10: position("top10", k.top10),
      mystic: position("mystic", k.mystic),
      power: position("power", k.power),
    },
  }));
}
