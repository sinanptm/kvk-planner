// Pure castle battle team logic, shared by Convex functions and the browser.

export const MAX_SEATS = 100;
export const MAX_TEAMS = 50;
export const MAX_TEAM_NAME = 40;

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

// Best players first by Mystic Trial score, power breaking ties. Players without a score come last.
export const byStrength = (a: { mystic: number; power: number }, b: { mystic: number; power: number }) =>
  b.mystic - a.mystic || b.power - a.power;

// Best free player first, each to the team with the fewest players (then the weakest one), so teams stay even.
// Only teams with a seat limit are filled: a team without one would take everybody.
export function fillTeams<T extends Seated>(
  teams: T[],
  players: { gameId: string; mystic: number; power: number; locked: boolean }[],
) {
  const byId = new Map(players.map((p) => [p.gameId, p]));
  const total = (t: T, key: "mystic" | "power") => t.members.reduce((sum, m) => sum + (byId.get(m)?.[key] ?? 0), 0);
  const taken = new Set(teams.flatMap((t) => t.members));
  const next = teams.map((t) => ({ ...t, members: [...t.members] }));
  const free = players.filter((p) => !taken.has(p.gameId) && !p.locked).sort(byStrength);
  let added = 0;
  for (const p of free) {
    const open = next.filter((t) => t.seats != null && !full(t));
    if (open.length === 0) break;
    open.sort(
      (a, b) =>
        a.members.length - b.members.length ||
        total(a, "mystic") - total(b, "mystic") ||
        total(a, "power") - total(b, "power"),
    );
    open[0].members.push(p.gameId);
    added++;
  }
  return { teams: next, added };
}
