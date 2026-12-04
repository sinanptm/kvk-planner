"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { MAX_SEATS, MAX_TEAM_NAME, fillTeams, movePlayers, swapPlayers, type Ratio } from "@convex/lib/battle";
import { HEROES, HERO_BY_ID } from "@convex/lib/heroes";
import { Menu } from "@base-ui/react/menu";
import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { CalendarOff, Castle, ClipboardCopy, Crown, LocateFixed, Lock, LockOpen, Plus, RefreshCw, Search, Settings2, Shield, ShieldPlus, Sparkles, Swords, TowerControl, Trash2, UserRoundCog, Wand2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { parseAsArrayOf, parseAsStringLiteral, useQueryState } from "nuqs";
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copyText, errorMessage, refreshToast } from "@/lib/client";
import { ALLIANCES, ALLIANCE_STYLES, searchPlayers, tcLabelFull } from "@/lib/kvk";
import { cn } from "@/lib/utils";
import { HeroPortrait } from "./hero-portrait";
import { TeamSettingsDialog, TeamSummary } from "./team-settings";
import { AllianceTag } from "./alliance-tag";
import { ConfirmButton } from "./confirm-button";
import { PasswordExpired } from "./password-expired";

type Board = NonNullable<FunctionReturnType<typeof api.kvk.battle.board>>;
type Team = Board["teams"][number];
type Player = Board["players"][number];
type TeamId = Id<"battleTeams">;

// The members of each team that has unsaved moves.
type Draft = Record<TeamId, string[]>;

// Everything the board saves. Kept apart from the board so it can be shown with any data.
export type BattleActions = {
  addTeam: (name: string) => Promise<unknown>;
  updateTeam: (
    teamId: TeamId,
    fields: {
      name?: string;
      seats?: number | null;
      locked?: boolean;
      rallyRatio?: Ratio | null;
      garrisonRatio?: Ratio | null;
      alliance?: string | null;
    },
  ) => Promise<unknown>;
  deleteTeam: (teamId: TeamId) => Promise<unknown>;
  saveLayout: (draft: Draft) => Promise<unknown>;
  setLocked: (gameId: string, locked: boolean) => Promise<unknown>;
  setLeave: (gameId: string, leave: boolean) => Promise<unknown>;
  refresh: () => Promise<Parameters<typeof refreshToast>[0]>;
  // Returns how many players got heroes.
  assignHeroes: () => Promise<number>;
  setHero: (gameId: string, kind: HeroKind, hero: string | null) => Promise<unknown>;
};

type HeroKind = "rally" | "garrison";


const ratioText = (r: Ratio) => `${r.infantry}/${r.cavalry}/${r.archer}`;
const heroName = (id: string | null) => (id ? (HERO_BY_ID.get(id)?.name ?? id) : null);

// Moves show at once and are saved together after this pause, so moving someone around costs one save.
const SAVE_DELAY_MS = 2000;

const TEAM_IDEAS = ["Castle team", "Turret 1", "Turret 2", "Turret 3", "Turret 4", "Counter rally"];

// The badge next to a team's name. Teams are named freely, so the icon goes by words in the name.
const teamIcon = (name: string) =>
  /castle|garrison/i.test(name)
    ? { icon: Castle, badge: "bg-linear-to-br from-rose-400 to-red-600" }
    : /turret|tower/i.test(name)
      ? { icon: TowerControl, badge: "bg-linear-to-br from-sky-400 to-blue-600" }
      : /counter|rally|attack/i.test(name)
        ? { icon: Swords, badge: "bg-linear-to-br from-amber-300 to-orange-600" }
        : { icon: Shield, badge: "bg-linear-to-br from-violet-400 to-indigo-600" };

// Town Center badge: one colour per Truegold level, grey below Truegold.
const levelColor = (level: number) =>
  level > 40
    ? "bg-amber-400/20 text-amber-200"
    : level > 35
      ? "bg-fuchsia-400/20 text-fuchsia-200"
      : level > 30
        ? "bg-teal-400/20 text-teal-200"
        : "bg-white/10 text-muted-foreground";

const formatPower = (n: number) => {
  if (n <= 0) return "—";
  const m = n / 1_000_000;
  if (m >= 1000) return `${(m / 1000).toFixed(2)}B`;
  return m >= 100 ? `${Math.round(m)}M` : `${m.toFixed(1)}M`;
};

const formatMystic = (n: number) => (n > 0 ? n.toLocaleString("en-US") : "—");

export function AdminBattle({ password, onLogout }: { password: string; onLogout: () => void }) {
  const data = useQuery(api.kvk.battle.board, { password });
  const addTeam = useMutation(api.kvk.battle.addTeam);
  const updateTeam = useMutation(api.kvk.battle.updateTeam);
  const deleteTeam = useMutation(api.kvk.battle.deleteTeam);
  const setLocked = useMutation(api.kvk.battle.setLocked);
  const setLeave = useMutation(api.kvk.battle.setLeave);
  const saveLayout = useMutation(api.kvk.battle.saveLayout);
  const refresh = useAction(api.kvk.lookup.refreshRosters);
  const assignHeroes = useMutation(api.kvk.battle.assignHeroes);
  const setHero = useMutation(api.kvk.battle.setHero);

  if (data === null) return <PasswordExpired onLogout={onLogout} />;
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return (
    <BattleBoard
      data={data}
      actions={{
        addTeam: (name) => addTeam({ password, name }),
        updateTeam: (teamId, fields) => updateTeam({ password, teamId, ...fields }),
        deleteTeam: (teamId) => deleteTeam({ password, teamId }),
        saveLayout: (draft) =>
          saveLayout({
            password,
            teams: Object.entries(draft).map(([teamId, members]) => ({ teamId: teamId as TeamId, members })),
          }),
        setLocked: (gameId, locked) => setLocked({ password, gameId, locked }),
        setLeave: (gameId, leave) => setLeave({ password, gameId, leave }),
        refresh: () => refresh({ password }),
        assignHeroes: () => assignHeroes({ password }),
        setHero: (gameId, kind, hero) => setHero({ password, gameId, kind, hero }),
      }}
    />
  );
}

// The teams as shown: what is saved plus the moves not saved yet. Moves that end up back where they
// started are never saved.
function useLayoutDraft(saved: Team[], saveLayout: BattleActions["saveLayout"]) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const pending = useRef<Draft | null>(null);
  const saving = useRef<Draft | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = async () => {
    clearTimeout(timer.current);
    const next = pending.current;
    if (!next || next === saving.current) return;
    saving.current = next;
    try {
      await saveLayout(next);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      if (saving.current === next) saving.current = null;
      // Keep showing moves made while this was being saved; they have their own timer.
      if (pending.current === next) {
        pending.current = null;
        setDraft(null);
      }
    }
  };

  const apply = (next: Team[]) => {
    const changed: Draft = {};
    for (const t of next) {
      const before = saved.find((x) => x._id === t._id);
      // A team being saved right now counts as changed even if it is back to how it was.
      if (!before || before.members.join() !== t.members.join() || saving.current?.[t._id]) changed[t._id] = t.members;
    }
    const value = Object.keys(changed).length ? changed : null;
    pending.current = value;
    setDraft(value);
    clearTimeout(timer.current);
    if (value) timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  // Don't lose moves when the page is left before the pause is over.
  const latestFlush = useRef(flush);
  useEffect(() => {
    latestFlush.current = flush;
  });
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void latestFlush.current();
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      if (!pending.current) return;
      void latestFlush.current();
      e.preventDefault();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onLeave);
      void latestFlush.current();
    };
  }, []);

  let teams = saved;
  if (draft) {
    const placed = new Set(Object.values(draft).flat());
    teams = saved.map((t) => ({ ...t, members: draft[t._id] ?? t.members.filter((m) => !placed.has(m)) }));
  }
  return { teams, apply, flush, unsaved: draft !== null };
}

// One column per team, with everyone who is not in a team on the left.
export function BattleBoard({ data, actions }: { data: Board; actions: BattleActions }) {
  const { canEdit } = data;
  const router = useRouter();
  // Leave marks shown before the server confirms them.
  const [leaveDraft, setLeaveDraft] = useState<Record<string, boolean>>({});
  const players = data.players.map((p) => (p.gameId in leaveDraft ? { ...p, leave: leaveDraft[p.gameId] } : p));
  const { teams, apply, flush, unsaved } = useLayoutDraft(data.teams, actions.saveLayout);
  const [selected, setSelected] = useState<string[]>([]);
  // The player waiting for a swap partner.
  const [swapping, setSwapping] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  // The team whose settings dialog is open.
  const [settingsFor, setSettingsFor] = useState<TeamId | null>(null);
  // The player picked in Find player: their card is scrolled to and lit up for a moment.
  const [spotlight, setSpotlight] = useState<string | null>(null);
  const [alliances, setAlliances] = useQueryState(
    "alliances",
    parseAsArrayOf(parseAsStringLiteral(ALLIANCES)).withDefault([]),
  );

  const byId = new Map(players.map((p) => [p.gameId, p]));
  // Someone in a team who has since left our alliances.
  const playerOf = (gameId: string): Player =>
    byId.get(gameId) ?? {
      gameId,
      name: `Left (${gameId})`,
      alliance: "",
      tcLevel: 0,
      mystic: 0,
      power: 0,
      kills: 0,
      locked: false,
      leave: false,
      rallyHero: null,
      garrisonHero: null,
    };
  const rank = new Map(players.map((p, i) => [p.gameId, i + 1]));
  const teamOf = new Map(teams.flatMap((t) => t.members.map((m) => [m, t] as const)));

  const inAlliances = players.filter(
    (p) => !teamOf.has(p.gameId) && (alliances.length === 0 || (alliances as string[]).includes(p.alliance)),
  );
  const found = search.trim() ? searchPlayers(inAlliances, search) : inAlliances;
  const pool = found.filter((p) => !p.leave);
  // Everyone on leave, whatever the filters.
  const away = players.filter((p) => p.leave);

  // Brings a player's card into view, wherever it is. A card hidden by the list's filters gets them cleared.
  const locate = (gameId: string) => {
    const p = playerOf(gameId);
    if (!teamOf.has(gameId) && !p.leave && !pool.some((x) => x.gameId === gameId)) {
      setSearch("");
      void setAlliances([]);
    }
    setSpotlight(gameId);
  };
  useEffect(() => {
    if (!spotlight) return;
    const frame = requestAnimationFrame(() =>
      document
        .querySelector(`[data-player="${CSS.escape(spotlight)}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" }),
    );
    const timer = setTimeout(() => setSpotlight(null), 2500);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [spotlight]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  // Members of locked teams: nobody joins or leaves those teams.
  const fixed = new Set(teams.filter((t) => t.locked).flatMap((t) => t.members));
  // Players who stay where they are: locked ones, those on leave (out of every team) and locked teams' members.
  const locked = new Set([...players.filter((p) => p.locked || p.leave).map((p) => p.gameId), ...fixed]);

  const moveTo = (gameIds: string[], teamId: TeamId | null) => {
    const target = teams.find((t) => t._id === teamId);
    if (target?.locked) return void toast.error(`${target.name} is locked. Unlock it first.`);
    const result = movePlayers(teams, gameIds, teamId, locked);
    apply(result.teams);
    setSelected([]);
    const skipped = result.skipped.length;
    if (skipped) toast.error(`${skipped} ${skipped === 1 ? "player" : "players"} not moved (team full, locked or on leave).`);
  };

  const swapWith = (a: string, b: string) => {
    setSwapping(null);
    setSelected([]);
    if (a === b) return;
    if (locked.has(a) || locked.has(b)) return void toast.error("Players who are locked or on leave can't be swapped.");
    apply(swapPlayers(teams, a, b));
  };

  // Shown at once; saved right away (the server also takes them out of their team).
  const setLeave = (gameIds: string[], leave: boolean) => {
    setSelected([]);
    const ids = gameIds.filter((id) => byId.has(id) && playerOf(id).leave !== leave && !fixed.has(id));
    if (ids.length < gameIds.length && leave) toast.error("Players in a locked team stay in it. Unlock the team first.");
    if (ids.length === 0) return;
    const mark = (value: boolean | undefined) =>
      setLeaveDraft((d) => {
        const next = { ...d };
        for (const id of ids) {
          if (value === undefined) delete next[id];
          else next[id] = value;
        }
        return next;
      });
    mark(leave);
    if (leave) apply(teams.map((t) => ({ ...t, members: t.members.filter((m) => !ids.includes(m)) })));
    void run(async () => {
      try {
        await Promise.all(ids.map((id) => actions.setLeave(id, leave)));
      } finally {
        mark(undefined);
      }
    });
  };

  const makeLeader = (team: Team, gameId: string) =>
    apply(teams.map((t) => (t._id === team._id ? { ...t, members: [gameId, ...t.members.filter((m) => m !== gameId)] } : t)));

  // Saves waiting moves first, so the change starts from what is on screen.
  const runAfterSave = (fn: () => Promise<unknown>) =>
    run(async () => {
      await flush();
      await fn();
    });

  const tap = (gameId: string) => {
    if (swapping) return swapWith(swapping, gameId);
    setSelected((s) => (s.includes(gameId) ? s.filter((x) => x !== gameId) : [...s, gameId]));
  };

  const dropOn = (handle: (gameId: string) => void) => ({
    onDragOver: (e: DragEvent) => {
      if (canEdit) e.preventDefault();
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const gameId = e.dataTransfer.getData("text/plain");
      if (canEdit && byId.has(gameId)) handle(gameId);
    },
  });

  const tile = (p: Player, number: number | null, leader: boolean, swapOnDrop: boolean, team?: Team) => (
    <PlayerTile
      key={p.gameId}
      player={p}
      showHeroes={!!team}
      number={number}
      leader={leader}
      active={selected.includes(p.gameId) || swapping === p.gameId}
      spotlight={spotlight === p.gameId}
      draggable={canEdit && !fixed.has(p.gameId)}
      onTap={() => tap(p.gameId)}
      onRemove={canEdit && swapOnDrop && !p.locked ? () => moveTo([p.gameId], null) : undefined}
      drop={swapOnDrop ? dropOn((from) => swapWith(from, p.gameId)) : undefined}
    />
  );

  // Names only: one per line, for pasting where only names fit.
  const copyNames = (t: Team) =>
    copyText(t.members.map((m) => playerOf(m).name).join("\n"), `${t.name} names copied`);

  const copyTeam = (t: Team) =>
    copyText(
      [
        t.name,
        ...(t.alliance ? [`Host alliance: ${t.alliance}`] : []),
        ...(t.rallyRatio ? [`Rally troops: ${ratioText(t.rallyRatio)}`] : []),
        ...(t.garrisonRatio ? [`Garrison troops: ${ratioText(t.garrisonRatio)}`] : []),
        ...t.members.map((m, i) => {
          const p = playerOf(m);
          const heroes = [
            p.rallyHero && `rally ${heroName(p.rallyHero)}`,
            p.garrisonHero && `garrison ${heroName(p.garrisonHero)}`,
          ].filter(Boolean);
          if (t.alliance && p.alliance && p.alliance !== t.alliance) heroes.unshift(`move to ${t.alliance}`);
          return `- ${p.name}${i === 0 ? " (leader)" : ""}${heroes.length ? ` — ${heroes.join(", ")}` : ""}`;
        }),
      ].join("\n"),
      `${t.name} copied`,
    );

  return (
    // On wide screens the board is one screen tall (below the site header) and only the lists scroll.
    <div className="relative flex flex-col gap-4 lg:h-[calc(100dvh-6.5rem)]">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <p className={cn("text-sm", swapping ? "font-semibold text-warning" : "text-muted-foreground")}>
          {swapping
            ? `Swapping ${playerOf(swapping).name}. Tap the other player.`
            : unsaved
              ? "Saving your moves…"
              : "Tap a player for options, or drag to move and swap. Sorted by Mystic Trial score."}
        </p>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {swapping && (
              <Button variant="outline" className="h-10" onClick={() => setSwapping(null)}>
                Cancel swap
              </Button>
            )}
            <Button
              variant="outline"
              className="h-10"
              disabled={busy || !!data.loading}
              onClick={() =>
                run(async () => {
                  refreshToast(await actions.refresh());
                })
              }
            >
              <RefreshCw data-icon="inline-start" className={cn((busy || data.loading) && "animate-spin")} />
              {data.loading ? `Loading scores ${data.loading.done}/${data.loading.total}` : "Update from game"}
            </Button>
            <ConfirmButton
              title="Clear all teams?"
              description="Takes every player out of every team. Teams, locked teams and locked players stay."
              actionLabel="Clear players"
              variant="outline"
              className="h-10"
              onConfirm={() =>
                apply(teams.map((t) => (t.locked ? t : { ...t, members: t.members.filter((m) => locked.has(m)) })))
              }
            >
              Clear players
            </ConfirmButton>
            {data.joinHeroes.rally.length + data.joinHeroes.garrison.length === 0 ? (
              <Button
                variant="outline"
                className="h-10"
                onClick={() =>
                  toast.error("Pick rally and garrison joiner heroes first.", {
                    action: { label: "Heroes page", onClick: () => router.push("/admin/heroes") },
                  })
                }
              >
                <UserRoundCog data-icon="inline-start" />
                Assign heroes
              </Button>
            ) : (
              <ConfirmButton
                title="Assign heroes to every team?"
                description={
                  <>
                    Each player in a team gets one rally hero and one garrison hero from the{" "}
                    <Link href="/admin/heroes" className="underline">
                      Heroes page
                    </Link>
                    , taken in turn so each team has a mix. A hero on both lists (like Hilde) is used for both. Heroes already given are replaced.
                  </>
                }
                actionLabel="Assign heroes"
                variant="outline"
                className="h-10"
                onConfirm={() =>
                  runAfterSave(async () => {
                    const count = await actions.assignHeroes();
                    toast.success(`Gave heroes to ${count} ${count === 1 ? "player" : "players"}.`);
                  })
                }
              >
                <UserRoundCog data-icon="inline-start" />
                Assign heroes
              </ConfirmButton>
            )}
            <Button
              className="h-10"
              disabled={busy || teams.every((t) => t.locked)}
              onClick={() => {
                // Players outside the chosen alliances keep their seats but aren't added.
                // Locked teams are left as they are.
                const { teams: filled, added } = fillTeams(
                  teams.filter((t) => !t.locked),
                  players.map((p) =>
                    p.leave || fixed.has(p.gameId) || (alliances.length > 0 && !(alliances as string[]).includes(p.alliance))
                      ? { ...p, locked: true }
                      : p,
                  ),
                );
                if (!added)
                  return void toast.error(
                    teams.some((t) => !t.locked && t.seats !== null)
                      ? "Nobody to place, or no empty seats."
                      : "Auto-fill only fills teams with a seat limit. Set Seats on a team first.",
                  );
                apply(teams.map((t) => filled.find((f) => f._id === t._id) ?? t));
                toast.success(`Placed ${added} ${added === 1 ? "player" : "players"}.`);
              }}
            >
              <Wand2 data-icon="inline-start" />
              Auto-fill
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-muted-foreground">Alliances</span>
        {ALLIANCES.map((tag) => {
          const on = alliances.includes(tag);
          return (
            <button
              key={tag}
              type="button"
              aria-pressed={on}
              onClick={() => void setAlliances(on ? alliances.filter((a) => a !== tag) : [...alliances, tag])}
              className={cn(
                "h-9 rounded-lg border px-3 font-mono text-xs font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                on ? ALLIANCE_STYLES[tag]?.tile : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tag}
            </button>
          );
        })}
        <FindPlayer
          players={players}
          where={(p) => {
            const t = teamOf.get(p.gameId);
            if (t) return { label: t.name, leader: t.members[0] === p.gameId, tone: "team" };
            if (p.leave) return { label: "On leave", leader: false, tone: "leave" };
            return { label: "Not in a team", leader: false, tone: "free" };
          }}
          onPick={locate}
        />
      </div>

      <div className="grid items-start gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-stretch">
        <section
          className="flex flex-col gap-2.5 rounded-xl border bg-card p-3 lg:min-h-0"
          {...dropOn((gameId) => (playerOf(gameId).leave ? setLeave([gameId], false) : moveTo([gameId], null)))}
        >
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-semibold">Not in a team</h3>
            <span className="font-mono text-xs text-muted-foreground">{pool.length}</span>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search players"
              placeholder="Search players"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 pl-9"
            />
          </div>
          <div className="flex max-h-72 flex-col gap-1 overflow-y-auto overscroll-contain p-0.5 lg:max-h-none lg:min-h-0 lg:flex-1">
            {pool.map((p) => tile(p, rank.get(p.gameId)!, false, false))}
            {pool.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Nobody here.</p>}
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-2 lg:min-h-0">
          {canEdit && <AddTeam taken={teams.map((t) => t.name)} onAdd={(name) => runAfterSave(() => actions.addTeam(name))} />}
          {teams.length === 0 && (
            <p className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
              No teams yet.{canEdit && " Add the first one above."}
            </p>
          )}
          {/* Teams sit side by side and scroll sideways when they don't fit. */}
          {/* Teams scroll sideways; On leave stays at the right end. */}
          <div className="flex flex-col gap-2 md:flex-row md:items-start lg:min-h-0 lg:flex-1 lg:items-stretch">
          <div className="relative flex min-w-0 flex-1 items-start gap-2 overflow-x-auto pb-2 lg:items-stretch">
            {teams.map((t) => {
              const { icon: Icon, badge } = teamIcon(t.name);
              return (
                <section
                  key={t._id}
                  className={cn(
                    "flex w-72 shrink-0 flex-col gap-2 rounded-xl border bg-card p-2 lg:min-h-0",
                    t.locked && "border-emerald-400/40 bg-emerald-950/20",
                  )}
                  {...dropOn((gameId) =>
                    playerOf(gameId).leave
                      ? toast.error(`${playerOf(gameId).name} is on leave. Bring them back first.`)
                      : moveTo([gameId], t._id),
                  )}
                >
                  <div className="flex flex-col gap-2 border-b p-1 pb-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg text-white", badge)}>
                        <Icon className="size-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <Input
                          key={t.name}
                          aria-label="Team name"
                          defaultValue={t.name}
                          readOnly={!canEdit}
                          maxLength={MAX_TEAM_NAME}
                          className="h-7 rounded-md border-transparent bg-transparent px-1 text-base font-bold dark:bg-transparent"
                          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                          onBlur={(e) => {
                            const input = e.currentTarget;
                            const name = input.value.trim();
                            if (!name) input.value = t.name;
                            else if (name !== t.name) void runAfterSave(() => actions.updateTeam(t._id, { name }));
                          }}
                        />
                        <p className="truncate px-1 text-xs whitespace-nowrap text-muted-foreground">
                          {t.locked && (
                            <span className="mr-1 inline-flex items-center gap-0.5 font-semibold text-emerald-300">
                              <Lock className="size-3" />
                              Locked ·
                            </span>
                          )}
                          <span className="font-semibold text-foreground">{t.members.length}</span>
                          {t.seats === null ? (t.members.length === 1 ? " player" : " players") : `/${t.seats}`} ·{" "}
                          <span className="font-semibold text-violet-300">
                            {formatMystic(t.members.reduce((sum, m) => sum + playerOf(m).mystic, 0))} Mystic
                          </span>{" "}
                          · {formatPower(t.members.reduce((sum, m) => sum + playerOf(m).power, 0))}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      {canEdit ? (
                        <label className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                          Seats
                          <Input
                            key={t.seats ?? "none"}
                            type="number"
                            min={1}
                            max={MAX_SEATS}
                            defaultValue={t.seats ?? ""}
                            placeholder="No limit"
                            aria-label="Seats (empty for no limit)"
                            disabled={t.locked}
                            className="h-8 w-[4.5rem] px-2 placeholder:text-[11px]"
                            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                            onBlur={(e) => {
                              const input = e.currentTarget;
                              // Empty means no limit.
                              const seats = input.value.trim() === "" ? null : Number(input.value);
                              if (seats === t.seats) return;
                              void runAfterSave(async () => {
                                try {
                                  await actions.updateTeam(t._id, { seats });
                                } catch (err) {
                                  input.value = t.seats === null ? "" : String(t.seats);
                                  throw err;
                                }
                              });
                            }}
                          />
                        </label>
                      ) : (
                        <span />
                      )}
                      {/* Team actions, always in the same place. */}
                      <div className="flex items-center rounded-lg border bg-background/40 p-0.5">
                        {canEdit && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Settings of ${t.name}`}
                            title="Host alliance and troop ratios"
                            onClick={() => setSettingsFor(t._id)}
                          >
                            <Settings2 />
                          </Button>
                        )}
                        <CopyMenu
                          teamName={t.name}
                          disabled={t.members.length === 0}
                          onNames={() => copyNames(t)}
                          onDetails={() => copyTeam(t)}
                        />
                        {canEdit && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-pressed={t.locked}
                            aria-label={t.locked ? `Unlock ${t.name}` : `Lock ${t.name}`}
                            title={t.locked ? "Unlock team" : "Lock team: nobody joins or leaves, auto-fill skips it"}
                            className={cn(t.locked && "bg-emerald-500/15 text-emerald-300 hover:text-emerald-200")}
                            disabled={busy}
                            onClick={() => void runAfterSave(() => actions.updateTeam(t._id, { locked: !t.locked }))}
                          >
                            {t.locked ? <Lock /> : <LockOpen />}
                          </Button>
                        )}
                        {canEdit &&
                          (t.locked ? (
                            <Button variant="ghost" size="icon-sm" disabled title="Unlock the team to delete it" aria-label="Delete (unlock first)">
                              <Trash2 />
                            </Button>
                          ) : (
                            <ConfirmButton
                              title={`Delete ${t.name}?`}
                              description="Its players go back to the list. This can't be undone."
                              actionLabel="Delete team"
                              variant="ghost"
                              size="icon-sm"
                              onConfirm={() => runAfterSave(() => actions.deleteTeam(t._id))}
                            >
                              <Trash2 />
                              <span className="sr-only">Delete {t.name}</span>
                            </ConfirmButton>
                          ))}
                      </div>
                    </div>
                    <TeamSummary
                      settings={t}
                      canEdit={canEdit}
                      onOpen={() => setSettingsFor(t._id)}
                    />
                  </div>
                  <div className="flex min-w-0 flex-col gap-1 overscroll-contain p-0.5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                    {t.members.map((m, i) => tile(playerOf(m), null, i === 0, !t.locked, t))}
                    {t.members.length === 0 && (
                      <p className="rounded-lg border border-dashed px-3 py-4 text-xs text-muted-foreground">
                        No players yet. The first one leads.
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
            {/* Players who won't come. Drop someone here to mark them on leave. */}
            <section
              aria-label="On leave"
              className="flex w-full shrink-0 flex-col gap-2 md:w-60 lg:mb-2 lg:min-h-0 rounded-xl border border-dashed border-red-400/30 bg-red-950/15 p-2"
              {...dropOn((gameId) => setLeave([gameId], true))}
            >
              <div className="flex items-center gap-2.5 border-b border-red-400/20 p-1 pb-2.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-red-500/15 text-red-300">
                  <CalendarOff className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="px-1 text-base font-bold">On leave</h3>
                  <p className="px-1 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{away.length}</span>{" "}
                    {away.length === 1 ? "player" : "players"} not coming
                  </p>
                </div>
              </div>
              <div className="flex min-w-0 flex-col gap-1 overscroll-contain p-0.5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                {away.map((p) => tile(p, rank.get(p.gameId)!, false, false))}
                {away.length === 0 && (
                  <p className="rounded-lg border border-dashed px-3 py-4 text-xs text-muted-foreground">
                    Nobody yet.{canEdit && " Drag a player here, or tap one and press Mark on leave."}
                  </p>
                )}
              </div>
            </section>
          </div>
        </div>
      </div>

      {(() => {
        const t = teams.find((x) => x._id === settingsFor);
        const count: Record<string, number> = {};
        for (const m of t?.members ?? []) {
          const a = playerOf(m).alliance;
          if (a) count[a] = (count[a] ?? 0) + 1;
        }
        return (
          <TeamSettingsDialog
            open={!!t}
            onOpenChange={(open) => !open && setSettingsFor(null)}
            teamName={t?.name ?? ""}
            settings={t ?? { alliance: null, rallyRatio: null, garrisonRatio: null }}
            allianceCount={count}
            onSave={async (changes) => {
              if (!t) return;
              try {
                await flush();
                await actions.updateTeam(t._id, changes);
                toast.success(`${t.name} saved.`);
              } catch (err) {
                toast.error(errorMessage(err));
                throw err;
              }
            }}
          />
        );
      })()}

      {selected.length > 0 && (
        <SelectionBar
          players={selected.map(playerOf)}
          teams={teams}
          fixed={fixed}
          teamOf={(gameId) => teamOf.get(gameId)}
          canEdit={canEdit}
          busy={busy}
          onMove={(teamId) => moveTo(selected, teamId)}
          onSwap={(gameId) => {
            setSwapping(gameId);
            setSelected([]);
          }}
          onLeader={makeLeader}
          onLocked={(gameId, locked) => void run(() => actions.setLocked(gameId, locked))}
          onLeave={setLeave}
          joinHeroes={data.joinHeroes}
          onHero={(gameId, kind, hero) => void run(() => actions.setHero(gameId, kind, hero))}
          onClose={() => setSelected([])}
        />
      )}
    </div>
  );
}

type Where = { label: string; leader: boolean; tone: "team" | "leave" | "free" };

// Search every player by name, alliance or game ID and see which team they are in.
// Picking one scrolls to their card.
function FindPlayer({
  players,
  where,
  onPick,
}: {
  players: Player[];
  where: (p: Player) => Where;
  onPick: (gameId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const results = query.trim() ? searchPlayers(players, query).slice(0, 12) : [];
  const pick = (gameId: string) => {
    onPick(gameId);
    setOpen(false);
  };
  return (
    <div
      className="relative w-full sm:ml-auto sm:w-80"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <LocateFixed className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        aria-label="Find a player in any team"
        placeholder="Find player in any team"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setCursor(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setCursor((c) => Math.min(c + 1, results.length - 1));
          else if (e.key === "ArrowUp") setCursor((c) => Math.max(c - 1, 0));
          else if (e.key === "Enter" && results[cursor]) pick(results[cursor].gameId);
          else if (e.key === "Escape") setOpen(false);
          else return;
          e.preventDefault();
        }}
        className="h-9 pr-8 pl-9"
      />
      {query && (
        <button
          type="button"
          aria-label="Clear"
          onClick={() => {
            setQuery("");
            setOpen(false);
          }}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      )}
      {open && query.trim() && (
        <div className="absolute top-full right-0 z-30 mt-1 flex max-h-96 w-full flex-col overflow-y-auto rounded-xl border bg-popover p-1 shadow-lg sm:w-[26rem]">
          {results.length === 0 && <p className="px-3 py-4 text-center text-sm text-muted-foreground">No player found.</p>}
          {results.map((p, i) => {
            const w = where(p);
            return (
              <button
                key={p.gameId}
                type="button"
                onMouseEnter={() => setCursor(i)}
                onClick={() => pick(p.gameId)}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm outline-none",
                  i === cursor && "bg-muted",
                )}
              >
                <AllianceTag alliance={p.alliance} className="h-4 shrink-0 px-1 text-[10px]" />
                <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
                <span
                  className={cn(
                    "flex max-w-[55%] shrink-0 items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-xs font-semibold",
                    w.tone === "team" && "bg-primary/15 text-foreground",
                    w.tone === "leave" && "bg-destructive/15 text-red-300",
                    w.tone === "free" && "text-muted-foreground",
                  )}
                >
                  {w.leader && <Crown className="size-3 shrink-0 text-warning" aria-label="Leader" />}
                  <span className="truncate">{w.label}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AddTeam({ taken, onAdd }: { taken: string[]; onAdd: (name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onAdd(name);
    setName("");
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
      <Input
        aria-label="New team name"
        placeholder="New team name"
        value={name}
        maxLength={MAX_TEAM_NAME}
        onChange={(e) => setName(e.target.value)}
        className="h-10 w-full sm:w-64"
      />
      <Button type="submit" className="h-10" disabled={!name.trim()}>
        <Plus data-icon="inline-start" />
        Add team
      </Button>
      {TEAM_IDEAS.filter((idea) => !taken.includes(idea)).map((idea) => (
        <Button key={idea} type="button" variant="outline" className="h-10 border-dashed" onClick={() => void onAdd(idea)}>
          {idea}
        </Button>
      ))}
    </form>
  );
}

function PlayerTile({
  player: p,
  showHeroes,
  number,
  leader,
  active,
  spotlight,
  draggable,
  onTap,
  onRemove,
  drop,
}: {
  player: Player;
  // In a team: show the player's rally and garrison heroes.
  showHeroes: boolean;
  // Rank in the player pool; none inside a team, where the order doesn't matter.
  number: number | null;
  leader: boolean;
  active: boolean;
  // Just found with Find player.
  spotlight?: boolean;
  draggable: boolean;
  onTap: () => void;
  // Takes the player out of their team. Shown once the card is tapped.
  onRemove?: () => void;
  drop?: { onDragOver: (e: DragEvent) => void; onDrop: (e: DragEvent) => void };
}) {
  const removable = active && onRemove;
  return (
    <div className="relative flex shrink-0 flex-col" data-player={p.gameId} {...drop}>
      <button
        type="button"
        aria-pressed={active}
        draggable={draggable}
        onDragStart={(e) => e.dataTransfer.setData("text/plain", p.gameId)}
        onClick={onTap}
        title={p.name}
        className={cn(
          "flex min-h-13 min-w-0 flex-col justify-center gap-0.5 rounded-lg border px-2.5 py-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          ALLIANCE_STYLES[p.alliance]?.tile ?? "bg-muted/40 hover:bg-muted",
          active && "ring-2 ring-white",
          spotlight && "animate-pulse ring-2 ring-warning",
          p.leave && "opacity-60",
        )}
      >
        <span className="flex w-full items-center gap-1.5 text-[11px]">
          {number !== null && <span className="font-mono text-muted-foreground">#{number}</span>}
          <AllianceTag alliance={p.alliance} className="h-4 px-1 text-[10px]" />
          {p.tcLevel > 0 && (
            <span className={cn("rounded px-1 text-[10px] leading-4 font-semibold whitespace-nowrap", levelColor(p.tcLevel))}>
              {tcLabelFull(p.tcLevel)}
            </span>
          )}
          {p.locked && <Lock className="size-3 shrink-0" aria-label="Locked" />}
          {p.leave && (
            <span className="rounded bg-destructive/15 px-1 text-[10px] leading-4 font-semibold text-red-300">Leave</span>
          )}
          <span
            className="ml-auto flex items-center gap-1 font-mono text-[13px] font-bold text-violet-200"
            title="Mystic Trial score"
          >
            <Sparkles className="size-3" aria-hidden />
            {formatMystic(p.mystic)}
          </span>
        </span>
        <span className="flex w-full items-center gap-1.5">
          <span className="truncate text-sm font-semibold">{p.name}</span>
          {leader && (
            <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-warning">
              <Crown className="size-3" />
              Leader
            </span>
          )}
          <span className={cn("ml-auto shrink-0 pl-1 text-[11px] text-muted-foreground", removable && "invisible")}>
            {formatPower(p.power)}
          </span>
        </span>
        {showHeroes && (p.rallyHero || p.garrisonHero) && (
          <span className="flex w-full items-center gap-2 pt-0.5 text-[11px]">
            <TileHero kind="rally" id={p.rallyHero} />
            <TileHero kind="garrison" id={p.garrisonHero} />
          </span>
        )}
      </button>
      {removable && (
        <Button
          variant="destructive"
          size="icon-sm"
          className="absolute right-1 bottom-1 size-7 bg-destructive text-white hover:bg-destructive/80 dark:bg-destructive dark:hover:bg-destructive/80"
          aria-label={`Remove ${p.name} from the team`}
          title="Remove from team"
          onClick={onRemove}
        >
          <Trash2 className="size-3.5" />
        </Button>
      )}
    </div>
  );
}

// What can be done with the tapped players. Follows the bottom of the screen.
function SelectionBar({
  players,
  teams,
  fixed,
  teamOf,
  canEdit,
  busy,
  onMove,
  onSwap,
  onLeader,
  onLocked,
  onLeave,
  joinHeroes,
  onHero,
  onClose,
}: {
  players: Player[];
  teams: Team[];
  // Members of locked teams.
  fixed: ReadonlySet<string>;
  teamOf: (gameId: string) => Team | undefined;
  canEdit: boolean;
  busy: boolean;
  onMove: (teamId: TeamId | null) => void;
  onSwap: (gameId: string) => void;
  onLeader: (team: Team, gameId: string) => void;
  onLocked: (gameId: string, locked: boolean) => void;
  onLeave: (gameIds: string[], leave: boolean) => void;
  joinHeroes: Board["joinHeroes"];
  onHero: (gameId: string, kind: HeroKind, hero: string | null) => void;
  onClose: () => void;
}) {
  const one = players.length === 1 ? players[0] : null;
  const team = one ? teamOf(one.gameId) : undefined;
  const movable = players.filter((p) => !p.locked && !p.leave && !fixed.has(p.gameId));
  const teamFixed = !!team?.locked;
  const allAway = players.every((p) => p.leave);

  return (
    <div className="sticky bottom-3 z-20 flex flex-col gap-2.5 rounded-xl border bg-popover p-3 shadow-lg lg:absolute lg:inset-x-3 lg:bottom-3">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-semibold">{one ? one.name : `${players.length} players`}</span>
          {one && (
            <span className="text-muted-foreground">
              {" "}
              · {one.tcLevel ? tcLabelFull(one.tcLevel) : "—"} · Mystic Trial {formatMystic(one.mystic)} · {formatPower(one.power)} power
              {/* The game reports kills for some players only. */}
              {one.kills > 0 && ` · ${one.kills.toLocaleString("en-US")} kills`}
            </span>
          )}
        </p>
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
          <X />
        </Button>
      </div>
      {canEdit && movable.length > 0 && teams.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Move to</span>
          {teams
            .filter((t) => !t.locked && movable.some((p) => teamOf(p.gameId)?._id !== t._id))
            .map((t) => (
              <Button key={t._id} size="sm" onClick={() => onMove(t._id)}>
                {t.name}
              </Button>
            ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {canEdit && movable.some((p) => teamOf(p.gameId)) && (
          <Button variant="destructive" size="sm" onClick={() => onMove(null)}>
            <Trash2 data-icon="inline-start" />
            Remove from team
          </Button>
        )}
        {one && canEdit && !one.locked && !one.leave && !teamFixed && (
          <Button variant="outline" size="sm" onClick={() => onSwap(one.gameId)}>
            Swap
          </Button>
        )}
        {one && canEdit && team && !teamFixed && team.members[0] !== one.gameId && (
          <Button variant="outline" size="sm" onClick={() => onLeader(team, one.gameId)}>
            Make leader
          </Button>
        )}
        {canEdit && !teamFixed && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onLeave(players.filter((p) => p.leave === allAway).map((p) => p.gameId), !allAway)}
          >
            <CalendarOff data-icon="inline-start" />
            {allAway ? "Back from leave" : "Mark on leave"}
          </Button>
        )}
        {one && canEdit && !one.leave && !teamFixed && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => onLocked(one.gameId, !one.locked)}>
            {one.locked ? "Unlock" : team ? "Lock in team" : "Keep out of teams"}
          </Button>
        )}
        {one && (
          <Button variant="outline" size="sm" onClick={() => copyText(one.gameId, `ID ${one.gameId} copied (${one.name})`)}>
            Copy ID
          </Button>
        )}
      </div>
      {one && team && (
        <div className="flex flex-wrap items-center gap-3">
          <HeroSelect
            kind="rally"
            value={one.rallyHero}
            picked={joinHeroes.rally}
            disabled={!canEdit || busy}
            onChange={(hero) => onHero(one.gameId, "rally", hero)}
          />
          <HeroSelect
            kind="garrison"
            value={one.garrisonHero}
            picked={joinHeroes.garrison}
            disabled={!canEdit || busy}
            onChange={(hero) => onHero(one.gameId, "garrison", hero)}
          />
        </div>
      )}
    </div>
  );
}

const HERO_KIND = {
  rally: { label: "Rally hero", icon: Swords, text: "text-rose-300" },
  garrison: { label: "Garrison hero", icon: ShieldPlus, text: "text-emerald-300" },
} as const;

function TileHero({ kind, id }: { kind: HeroKind; id: string | null }) {
  const hero = id ? HERO_BY_ID.get(id) : undefined;
  if (!hero) return null;
  const { label, icon: Icon, text } = HERO_KIND[kind];
  return (
    <span className="flex min-w-0 items-center gap-1" title={`${label}: ${hero.name}`}>
      <Icon className={cn("size-3 shrink-0", text)} aria-label={label} />
      <HeroPortrait hero={hero} className="size-5 shrink-0 rounded ring-1" />
      <span className="truncate font-medium">{hero.name}</span>
    </span>
  );
}

// Picks one player's hero. The heroes from the Heroes page come first.
function HeroSelect({
  kind,
  value,
  picked,
  disabled,
  onChange,
}: {
  kind: HeroKind;
  value: string | null;
  picked: string[];
  disabled: boolean;
  onChange: (hero: string | null) => void;
}) {
  const { label, icon: Icon, text } = HERO_KIND[kind];
  const others = HEROES.filter((h) => !picked.includes(h.id));
  return (
    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <Icon className={cn("size-3.5", text)} />
      {label}
      <select
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value || null)}
        className="h-8 rounded-md border bg-background px-2 text-sm text-foreground disabled:opacity-60"
      >
        <option value="">None</option>
        {picked.length > 0 && (
          <optgroup label="From the Heroes page">
            {picked.map((id) => (
              <option key={id} value={id}>
                {heroName(id)}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label="All heroes">
          {others.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  );
}



// Copy a team's list: names only, or names with role, moves and heroes.
function CopyMenu({
  teamName,
  disabled,
  onNames,
  onDetails,
}: {
  teamName: string;
  disabled: boolean;
  onNames: () => void;
  onDetails: () => void;
}) {
  const item =
    "flex cursor-default flex-col gap-0.5 rounded-md px-2.5 py-2 text-left text-sm outline-none data-highlighted:bg-muted";
  return (
    <Menu.Root>
      <Menu.Trigger
        render={<Button variant="ghost" size="icon-sm" aria-label={`Copy the list of ${teamName}`} title="Copy list" />}
        disabled={disabled}
      >
        <ClipboardCopy />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="end" className="z-50">
          <Menu.Popup className="w-60 rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg outline-none">
            <Menu.Item className={item} onClick={onNames}>
              <span className="font-medium">Names only</span>
              <span className="text-xs text-muted-foreground">One name per line.</span>
            </Menu.Item>
            <Menu.Item className={item} onClick={onDetails}>
              <span className="font-medium">Names with details</span>
              <span className="text-xs text-muted-foreground">Team, host alliance, troop ratios, leader, moves and heroes.</span>
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
