// Pure castle battle team logic, shared by Convex functions and the browser.

export const MAX_SEATS = 100;
export const MAX_TEAMS = 50;
export const MAX_TEAM_NAME = 40;

// Where a team fights in the castle battle.
export const TEAM_POSITIONS = ["Castle", "Turret 1", "Turret 2", "Turret 3", "Turret 4", "Counter rally", "Reserve"] as const;

// Troop ratio in percent: whole numbers that add up to 100.
export type Ratio = { infantry: number; cavalry: number; archer: number };
export const isRatio = (r: Ratio) =>
  [r.infantry, r.cavalry, r.archer].every((n) => Number.isInteger(n) && n >= 0 && n <= 100) &&
  r.infantry + r.cavalry + r.archer === 100;

// Gives each member one hero from the list, in turn, so every team gets a mix (with 2 heroes: half and half).
export const spreadHeroes = (members: string[], heroes: string[]) =>
  heroes.length === 0 ? [] : members.map((gameId, i) => ({ gameId, hero: heroes[i % heroes.length] }));

// seats: the most players a team takes; null or missing means no limit.
type Seated = { _id: string; seats?: number | null; members: string[] };
const full = (t: Seated) => t.seats != null && t.members.length >= t.seats;
const NOBODY: ReadonlySet<string> = new Set();

// Moves players to the end of a team, or out of every team (target null). Locked players and
// players who don't fit stay where they are.
export function movePlayers<T extends Seated>(
  teams: T[],
  gameIds: string[],
  target: string | null,
  locked: ReadonlySet<string> = NOBODY,
) {
  let next = teams;
  const skipped: string[] = [];
  for (const id of new Set(gameIds)) {
    const to = next.find((t) => t._id === target);
    if (to?.members.includes(id)) continue;
    if (locked.has(id) || (target !== null && (!to || full(to)))) {
      skipped.push(id);
      continue;
    }
    next = next.map((t) => {
      if (t._id === target) return { ...t, members: [...t.members, id] };
      return t.members.includes(id) ? { ...t, members: t.members.filter((m) => m !== id) } : t;
    });
  }
  return { teams: next, skipped };
}

// Two players trade places. If one is in no team, they take the other's seat.
export function swapPlayers<T extends Seated>(teams: T[], a: string, b: string) {
  return teams.map((t) =>
    t.members.includes(a) || t.members.includes(b)
      ? { ...t, members: t.members.map((m) => (m === a ? b : m === b ? a : m)) }
      : t,
  );
}

type Ranked = { gameId: string; tcLevel: number; power: number; locked: boolean };

// Highest Town Center level first, so TG players come before TC players (TG3 before TG2 before TG1 before TC 30).
// Power only decides between players on the same level. Players with no known level come last.
type Leveled = { tcLevel: number; power: number };
export const byLevel = (a: Leveled, b: Leveled) => b.tcLevel - a.tcLevel || b.power - a.power;

// Free players are placed highest level first, each into the team with the fewest players (then the
// lowest total level), so every team gets its share of TG players and teams stay even.
// Only teams with a seat limit are filled: a team without one would take everybody.
export function fillTeams<T extends Seated>(teams: T[], players: Ranked[]) {
  const byId = new Map(players.map((p) => [p.gameId, p]));
  const level = (t: T) => t.members.reduce((sum, m) => sum + (byId.get(m)?.tcLevel ?? 0), 0);
  const taken = new Set(teams.flatMap((t) => t.members));
  const next = teams.map((t) => ({ ...t, members: [...t.members] }));
  const free = players.filter((p) => !taken.has(p.gameId) && !p.locked).sort(byLevel);
  let added = 0;
  for (const p of free) {
    const open = next.filter((t) => t.seats != null && !full(t));
    if (open.length === 0) break;
    open.sort((a, b) => a.members.length - b.members.length || level(a) - level(b));
    open[0].members.push(p.gameId);
    added++;
  }
  return { teams: next, added };
}
