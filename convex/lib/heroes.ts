// Every Kingshot hero (from kingshotguide.com, December 2026). Pictures are in public/heroes/<id>.webp.
// Epic and Rare heroes all came with the game, so they count as Generation 1.

export type Troop = "infantry" | "cavalry" | "archer";
export type Rarity = "legendary" | "epic" | "rare";
export type Hero = { id: string; name: string; gen: number; rarity: Rarity; troop: Troop };

const h = (id: string, name: string, gen: number, rarity: Rarity, troop: Troop): Hero => ({ id, name, gen, rarity, troop });

// Newest first.
export const HEROES: Hero[] = [
  h("lotte", "Lotte", 9, "legendary", "infantry"),
  h("bayar", "Bayar", 9, "legendary", "cavalry"),
  h("theia", "Theia", 9, "legendary", "archer"),
  h("diego", "Diego", 8, "legendary", "infantry"),
  h("liz", "Liz", 8, "legendary", "cavalry"),
  h("luna", "Luna", 8, "legendary", "archer"),
  h("charles", "Charles", 7, "legendary", "infantry"),
  h("ava", "Ava", 7, "legendary", "cavalry"),
  h("wee-woo", "Wee & Woo", 7, "legendary", "archer"),
  h("triton", "Triton", 6, "legendary", "infantry"),
  h("sophia", "Sophia", 6, "legendary", "cavalry"),
  h("yang", "Yang", 6, "legendary", "archer"),
  h("long-fei", "Long Fei", 5, "legendary", "infantry"),
  h("thrud", "Thrud", 5, "legendary", "cavalry"),
  h("vivian", "Vivian", 5, "legendary", "archer"),
  h("alcar", "Alcar", 4, "legendary", "infantry"),
  h("margot", "Margot", 4, "legendary", "cavalry"),
  h("rosa", "Rosa", 4, "legendary", "archer"),
  h("eric", "Eric", 3, "legendary", "infantry"),
  h("petra", "Petra", 3, "legendary", "cavalry"),
  h("jaeger", "Jaeger", 3, "legendary", "archer"),
  h("zoe", "Zoe", 2, "legendary", "infantry"),
  h("hilde", "Hilde", 2, "legendary", "cavalry"),
  h("marlin", "Marlin", 2, "legendary", "archer"),
  h("amadeus", "Amadeus", 1, "legendary", "infantry"),
  h("helga", "Helga", 1, "legendary", "infantry"),
  h("jabel", "Jabel", 1, "legendary", "cavalry"),
  h("saul", "Saul", 1, "legendary", "archer"),
  h("howard", "Howard", 1, "epic", "infantry"),
  h("chenko", "Chenko", 1, "epic", "cavalry"),
  h("fahd", "Fahd", 1, "epic", "cavalry"),
  h("gordon", "Gordon", 1, "epic", "cavalry"),
  h("amane", "Amane", 1, "epic", "archer"),
  h("yeonwoo", "Yeonwoo", 1, "epic", "archer"),
  h("diana", "Diana", 1, "epic", "archer"),
  h("quinn", "Quinn", 1, "epic", "archer"),
  h("seth", "Seth", 1, "rare", "infantry"),
  h("forrest", "Forrest", 1, "rare", "infantry"),
  h("edwin", "Edwin", 1, "rare", "cavalry"),
  h("olive", "Olive", 1, "rare", "archer"),
];

export const HERO_BY_ID = new Map(HEROES.map((x) => [x.id, x]));

// The hero lists: team leaders (every team's leader uses the same ones) and joiners,
// each for attacking (rallies) and defending (garrisons).
export const HERO_ROLES = ["rallyLead", "garrisonLead", "rallyJoin", "garrisonJoin"] as const;
export type HeroRole = (typeof HERO_ROLES)[number];

// A march has 3 heroes. A rally or garrison takes the skill of at most 4 joiners.
export const ROLE_MAX: Record<HeroRole, number> = { rallyLead: 3, garrisonLead: 3, rallyJoin: 4, garrisonJoin: 4 };
