// Name search shared by Convex functions and the browser.

// Letters players use to decorate names, and the plain letter each one looks like. Small capitals, crossed
// letters, and Cyrillic and Greek lookalikes. Names really written in Cyrillic or Greek are still found,
// since the search text goes through the same change.
const LOOKALIKES: Record<string, string> = {
  a: "ᴀⱥаα",
  b: "ʙɓƀвβ",
  c: "ᴄȼсς",
  d: "ᴅđðɖɗ",
  e: "ᴇɇəɛеєε",
  f: "ꜰƒ",
  g: "ɢǥɠ",
  h: "ʜħнһ",
  i: "ɪıɨіι",
  j: "ᴊɉј",
  k: "ᴋƙкκ",
  l: "ʟłƚɫ",
  m: "ᴍмμ",
  n: "ɴŋɲпиη",
  o: "ᴏøɵоοσ",
  p: "ᴘƥþрρ",
  q: "ǫɋ",
  r: "ʀɍяг",
  s: "ꜱʂѕ",
  t: "ᴛŧƭтτ",
  u: "ᴜʉυц",
  v: "ᴠʋν",
  w: "ᴡшщωѡ",
  x: "хχ",
  y: "ʏɏƴуүγ",
  z: "ᴢƶȥ",
  ae: "æ",
  oe: "œ",
  ss: "ß",
};
const PLAIN = new Map(Object.entries(LOOKALIKES).flatMap(([plain, letters]) => [...letters].map((c) => [c, plain] as const)));

// Lowercase, with accents, decoration and punctuation removed, so "Ödin_99" and "odin 99", or
// "꧁ŁØRÐ꧂" and "lord", compare equal.
const normalize = (text: string) =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "")
    .replace(/[^a-z0-9]/gu, (c) => PLAIN.get(c) ?? c);

const isSubsequence = (needle: string, haystack: string) => {
  let i = 0;
  for (const ch of haystack) if (ch === needle[i]) i++;
  return i === needle.length;
};

// Forgiving player search over name, alliance tag and game ID. Every word of the query must match.
// Exact pieces ("king", "1001") rank first; words with skipped or missing letters ("tstkng") still match the name.
export function searchPlayers<P extends { name: string; alliance: string; gameId: string }>(players: P[], query: string): P[] {
  const words = query.split(/\s+/).map(normalize).filter(Boolean);
  if (words.length === 0) return players;
  const exact: P[] = [];
  const loose: P[] = [];
  for (const p of players) {
    const name = normalize(p.name);
    const all = name + " " + normalize(p.alliance) + " " + normalize(p.gameId);
    if (words.every((w) => all.includes(w))) exact.push(p);
    else if (words.every((w) => all.includes(w) || (w.length >= 3 && isSubsequence(w, name)))) loose.push(p);
  }
  return [...exact, ...loose];
}
