// Pure castle battle team logic, shared by Convex functions and the browser.

// The castle can be fought over 12:00-17:00 UTC on Saturday.
export const BATTLE_HOURS = [12, 13, 14, 15, 16] as const;
export const DEFAULT_SEATS = 15;
export const MAX_SEATS = 100;
export const MAX_TEAMS = 50;
export const MAX_TEAM_NAME = 40;
// Auto-fill skips players known to be online for fewer hours than this.
export const MIN_HOURS = 3;

type Seated = { _id: string; seats: number; members: string[] };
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
    if (locked.has(id) || (target !== null && (!to || to.members.length >= to.seats))) {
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

// Strongest free player first, each to the weakest team that still has a seat, so teams stay even.
export function fillTeams<T extends Seated>(
  teams: T[],
  players: { gameId: string; power: number; hours: number[] | null; locked: boolean }[],
) {
  const power = new Map(players.map((p) => [p.gameId, p.power]));
  const taken = new Set(teams.flatMap((t) => t.members));
  const totals = new Map(teams.map((t) => [t._id, t.members.reduce((sum, m) => sum + (power.get(m) ?? 0), 0)]));
  const next = teams.map((t) => ({ ...t, members: [...t.members] }));
  const free = players
    .filter((p) => !taken.has(p.gameId) && !p.locked && (p.hours === null || p.hours.length >= MIN_HOURS))
    .sort((a, b) => b.power - a.power);
  let added = 0;
  for (const p of free) {
    const open = next.filter((t) => t.members.length < t.seats);
    if (open.length === 0) break;
    const weakest = open.reduce((a, b) => (totals.get(b._id)! < totals.get(a._id)! ? b : a));
    weakest.members.push(p.gameId);
    totals.set(weakest._id, totals.get(weakest._id)! + p.power);
    added++;
  }
  return { teams: next, added };
}
