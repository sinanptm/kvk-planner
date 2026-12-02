"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { DEFAULT_SEATS, MAX_SEATS, MAX_TEAM_NAME } from "@convex/lib/battle";
import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Castle, ClipboardCopy, Crown, Lock, Plus, RefreshCw, Search, Shield, Swords, TowerControl, Trash2, Wand2, X } from "lucide-react";
import { parseAsArrayOf, parseAsStringLiteral, useQueryState } from "nuqs";
import { useState, type DragEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copyText, errorMessage } from "@/lib/client";
import { ALLIANCES, ALLIANCE_STYLES, searchPlayers, tcLabelFull } from "@/lib/kvk";
import { cn } from "@/lib/utils";
import { AllianceTag } from "./alliance-tag";
import { ConfirmButton } from "./confirm-button";
import { PasswordExpired } from "./password-expired";

type Board = NonNullable<FunctionReturnType<typeof api.kvk.battle.board>>;
type Team = Board["teams"][number];
type Player = Board["players"][number];
type TeamId = Id<"battleTeams">;

// Everything the board can change. Kept apart from the board so it can be shown with any data.
export type BattleActions = {
  addTeam: (name: string) => Promise<unknown>;
  updateTeam: (teamId: TeamId, fields: { name?: string; seats?: number }) => Promise<unknown>;
  deleteTeam: (teamId: TeamId) => Promise<unknown>;
  move: (gameIds: string[], teamId: TeamId | null) => Promise<{ skipped: number }>;
  swap: (a: string, b: string) => Promise<unknown>;
  makeLeader: (teamId: TeamId, gameId: string) => Promise<unknown>;
  setLocked: (gameId: string, locked: boolean) => Promise<unknown>;
  autoFill: (alliances: string[]) => Promise<{ added: number }>;
  clearPlayers: () => Promise<unknown>;
  refresh: () => Promise<{ failed: string[] }>;
};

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
  return m >= 100 ? `${Math.round(m)}M` : `${m.toFixed(1)}M`;
};

export function AdminBattle({ password, onLogout }: { password: string; onLogout: () => void }) {
  const data = useQuery(api.kvk.battle.board, { password });
  const addTeam = useMutation(api.kvk.battle.addTeam);
  const updateTeam = useMutation(api.kvk.battle.updateTeam);
  const deleteTeam = useMutation(api.kvk.battle.deleteTeam);
  const move = useMutation(api.kvk.battle.move);
  const swap = useMutation(api.kvk.battle.swap);
  const makeLeader = useMutation(api.kvk.battle.makeLeader);
  const setLocked = useMutation(api.kvk.battle.setLocked);
  const autoFill = useMutation(api.kvk.battle.autoFill);
  const clearPlayers = useMutation(api.kvk.battle.clearPlayers);
  const refresh = useAction(api.kvk.lookup.refreshRosters);

  if (data === null) return <PasswordExpired onLogout={onLogout} />;
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return (
    <BattleBoard
      data={data}
      actions={{
        addTeam: (name) => addTeam({ password, name }),
        updateTeam: (teamId, fields) => updateTeam({ password, teamId, ...fields }),
        deleteTeam: (teamId) => deleteTeam({ password, teamId }),
        move: (gameIds, teamId) => move({ password, gameIds, teamId }),
        swap: (a, b) => swap({ password, a, b }),
        makeLeader: (teamId, gameId) => makeLeader({ password, teamId, gameId }),
        setLocked: (gameId, locked) => setLocked({ password, gameId, locked }),
        autoFill: (alliances) => autoFill({ password, alliances }),
        clearPlayers: () => clearPlayers({ password }),
        refresh: () => refresh({ password }),
      }}
    />
  );
}

// One column per team, with everyone who is not in a team on the left.
export function BattleBoard({ data, actions }: { data: Board; actions: BattleActions }) {
  const { canEdit, teams, players } = data;
  const [selected, setSelected] = useState<string[]>([]);
  // The player waiting for a swap partner.
  const [swapping, setSwapping] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [alliances, setAlliances] = useQueryState(
    "alliances",
    parseAsArrayOf(parseAsStringLiteral(ALLIANCES)).withDefault([]),
  );

  const byId = new Map(players.map((p) => [p.gameId, p]));
  // Someone in a team who has since left our alliances.
  const playerOf = (gameId: string): Player =>
    byId.get(gameId) ?? { gameId, name: `Left (${gameId})`, alliance: "", tcLevel: 0, power: 0, kills: 0, locked: false };
  const rank = new Map(players.map((p, i) => [p.gameId, i + 1]));
  const teamOf = new Map(teams.flatMap((t) => t.members.map((m) => [m, t] as const)));

  const free = players.filter((p) => !teamOf.has(p.gameId));
  const inAlliances = free.filter((p) => alliances.length === 0 || (alliances as string[]).includes(p.alliance));
  const pool = search.trim() ? searchPlayers(inAlliances, search) : inAlliances;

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

  const moveTo = (gameIds: string[], teamId: TeamId | null) =>
    run(async () => {
      const { skipped } = await actions.move(gameIds, teamId);
      setSelected([]);
      if (skipped) toast.error(`${skipped} ${skipped === 1 ? "player" : "players"} not moved (team full or player locked).`);
    });

  const swapWith = (a: string, b: string) =>
    run(async () => {
      setSwapping(null);
      setSelected([]);
      if (a !== b) await actions.swap(a, b);
    });

  const tap = (gameId: string) => {
    if (swapping) return void swapWith(swapping, gameId);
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

  const tile = (p: Player, number: number, leader: boolean, swapOnDrop: boolean) => (
    <PlayerTile
      key={p.gameId}
      player={p}
      number={number}
      leader={leader}
      active={selected.includes(p.gameId) || swapping === p.gameId}
      draggable={canEdit}
      onTap={() => tap(p.gameId)}
      drop={swapOnDrop ? dropOn((from) => void swapWith(from, p.gameId)) : undefined}
    />
  );

  const copyTeam = (t: Team) =>
    copyText(
      [t.name, ...t.members.map((m, i) => `${i + 1}. ${playerOf(m).name}${i === 0 ? " (leader)" : ""}`)].join("\n"),
      `${t.name} copied`,
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <p className={cn("text-sm", swapping ? "font-semibold text-warning" : "text-muted-foreground")}>
          {swapping
            ? `Swapping ${playerOf(swapping).name}. Tap the other player.`
            : "Tap a player for options, or drag to move and swap."}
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
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const { failed } = await actions.refresh();
                  if (failed.length) toast.error(`Couldn't update ${failed.join(", ")}. Try again in a minute.`);
                  else toast.success("Alliance member lists updated.");
                })
              }
            >
              <RefreshCw data-icon="inline-start" className={cn(busy && "animate-spin")} />
              Update from game
            </Button>
            <ConfirmButton
              title="Clear all teams?"
              description="Takes every player out of every team. Teams and locked players stay."
              actionLabel="Clear players"
              variant="outline"
              className="h-10"
              onConfirm={() => run(actions.clearPlayers)}
            >
              Clear players
            </ConfirmButton>
            <Button
              className="h-10"
              disabled={busy || teams.length === 0}
              onClick={() =>
                run(async () => {
                  const { added } = await actions.autoFill(alliances);
                  if (added) toast.success(`Placed ${added} ${added === 1 ? "player" : "players"}.`);
                  else toast.error("Nobody to place, or no empty seats.");
                })
              }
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
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <section
          className="flex flex-col gap-2.5 rounded-xl border bg-card p-3 lg:sticky lg:top-20"
          {...dropOn((gameId) => void moveTo([gameId], null))}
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
          <div className="flex max-h-72 flex-col gap-1 overflow-y-auto lg:max-h-[calc(100vh-14rem)]">
            {pool.map((p) => tile(p, rank.get(p.gameId)!, false, false))}
            {pool.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Nobody here.</p>}
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-2">
          {canEdit && <AddTeam taken={teams.map((t) => t.name)} onAdd={(name) => run(() => actions.addTeam(name))} />}
          {teams.length === 0 && (
            <p className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
              No teams yet.{canEdit && " Add the first one above."}
            </p>
          )}
          {/* Teams sit side by side and scroll sideways when they don't fit. */}
          <div className="relative flex items-start gap-2 overflow-x-auto pb-2">
            {teams.map((t) => {
              const { icon: Icon, badge } = teamIcon(t.name);
              return (
                <section
                  key={t._id}
                  className="flex w-72 shrink-0 flex-col gap-2 rounded-xl border bg-card p-2"
                  {...dropOn((gameId) => void moveTo([gameId], t._id))}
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
                            else if (name !== t.name) void run(() => actions.updateTeam(t._id, { name }));
                          }}
                        />
                        <p className="px-1 text-xs text-muted-foreground">
                          <span className="font-semibold text-foreground">{t.members.length}</span> of {t.seats} players ·{" "}
                          <span className="font-semibold text-foreground">
                            {formatPower(t.members.reduce((sum, m) => sum + playerOf(m).power, 0))}
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {canEdit && (
                        <label className="mr-auto flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                          Seats
                          <Input
                            key={t.seats}
                            type="number"
                            min={1}
                            max={MAX_SEATS}
                            defaultValue={t.seats}
                            className="h-8 w-16 px-2"
                            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                            onBlur={(e) => {
                              const input = e.currentTarget;
                              const seats = Number(input.value);
                              if (seats === t.seats) return;
                              void run(async () => {
                                try {
                                  await actions.updateTeam(t._id, { seats });
                                } catch (err) {
                                  input.value = String(t.seats);
                                  throw err;
                                }
                              });
                            }}
                          />
                        </label>
                      )}
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Copy the list of ${t.name}`}
                        title="Copy list"
                        disabled={t.members.length === 0}
                        onClick={() => copyTeam(t)}
                      >
                        <ClipboardCopy />
                      </Button>
                      {canEdit && (
                        <ConfirmButton
                          title={`Delete ${t.name}?`}
                          description="Its players go back to the list. This can't be undone."
                          actionLabel="Delete team"
                          variant="ghost"
                          size="icon-sm"
                          onConfirm={() => run(() => actions.deleteTeam(t._id))}
                        >
                          <Trash2 />
                          <span className="sr-only">Delete {t.name}</span>
                        </ConfirmButton>
                      )}
                    </div>
                  </div>
                  <div className="flex min-w-0 flex-col gap-1">
                    {t.members.map((m, i) => tile(playerOf(m), i + 1, i === 0, true))}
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
        </div>
      </div>

      {selected.length > 0 && (
        <SelectionBar
          players={selected.map(playerOf)}
          teams={teams}
          teamOf={(gameId) => teamOf.get(gameId)}
          canEdit={canEdit}
          busy={busy}
          onMove={(teamId) => void moveTo(selected, teamId)}
          onSwap={(gameId) => {
            setSwapping(gameId);
            setSelected([]);
          }}
          onLeader={(teamId, gameId) => void run(() => actions.makeLeader(teamId, gameId))}
          onLocked={(gameId, locked) => void run(() => actions.setLocked(gameId, locked))}
          onClose={() => setSelected([])}
        />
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
        placeholder={`New team name (${DEFAULT_SEATS} seats)`}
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
  number,
  leader,
  active,
  draggable,
  onTap,
  drop,
}: {
  player: Player;
  number: number;
  leader: boolean;
  active: boolean;
  draggable: boolean;
  onTap: () => void;
  drop?: { onDragOver: (e: DragEvent) => void; onDrop: (e: DragEvent) => void };
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      draggable={draggable}
      onDragStart={(e) => e.dataTransfer.setData("text/plain", p.gameId)}
      onClick={onTap}
      title={p.name}
      className={cn(
        "flex min-h-13 min-w-0 shrink-0 flex-col justify-center gap-0.5 rounded-lg border px-2.5 py-1.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        ALLIANCE_STYLES[p.alliance]?.tile ?? "bg-muted/40 hover:bg-muted",
        active && "ring-2 ring-white",
      )}
      {...drop}
    >
      <span className="flex w-full items-center gap-1.5 text-[11px]">
        <span className="font-mono text-muted-foreground">#{number}</span>
        <AllianceTag alliance={p.alliance} className="h-4 px-1 text-[10px]" />
        {/* Town Center stops at 30; Truegold levels come on top of it. */}
        {p.tcLevel > 30 && (
          <span className="rounded bg-white/10 px-1 text-[10px] leading-4 font-semibold whitespace-nowrap text-muted-foreground">
            TC 30
          </span>
        )}
        {p.tcLevel > 0 && (
          <span className={cn("rounded px-1 text-[10px] leading-4 font-semibold whitespace-nowrap", levelColor(p.tcLevel))}>
            {tcLabelFull(p.tcLevel)}
          </span>
        )}
        {p.locked && <Lock className="size-3" aria-label="Locked" />}
        <span className="ml-auto font-mono text-xs font-semibold">{formatPower(p.power)}</span>
      </span>
      <span className="flex w-full items-center gap-1.5">
        <span className="truncate text-sm font-semibold">{p.name}</span>
        {leader && (
          <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-warning">
            <Crown className="size-3" />
            Leader
          </span>
        )}
      </span>
    </button>
  );
}

// What can be done with the tapped players. Follows the bottom of the screen.
function SelectionBar({
  players,
  teams,
  teamOf,
  canEdit,
  busy,
  onMove,
  onSwap,
  onLeader,
  onLocked,
  onClose,
}: {
  players: Player[];
  teams: Team[];
  teamOf: (gameId: string) => Team | undefined;
  canEdit: boolean;
  busy: boolean;
  onMove: (teamId: TeamId | null) => void;
  onSwap: (gameId: string) => void;
  onLeader: (teamId: TeamId, gameId: string) => void;
  onLocked: (gameId: string, locked: boolean) => void;
  onClose: () => void;
}) {
  const one = players.length === 1 ? players[0] : null;
  const team = one ? teamOf(one.gameId) : undefined;
  const movable = players.filter((p) => !p.locked);

  return (
    <div className="sticky bottom-3 z-20 flex flex-col gap-2.5 rounded-xl border bg-popover p-3 shadow-lg">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-semibold">{one ? one.name : `${players.length} players`}</span>
          {one && (
            <span className="text-muted-foreground">
              {" "}
              · {one.tcLevel ? tcLabelFull(one.tcLevel) : "—"} · {formatPower(one.power)} power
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
            .filter((t) => movable.some((p) => teamOf(p.gameId)?._id !== t._id))
            .map((t) => (
              <Button key={t._id} size="sm" disabled={busy} onClick={() => onMove(t._id)}>
                {t.name}
              </Button>
            ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {one && canEdit && !one.locked && (
          <Button variant="outline" size="sm" onClick={() => onSwap(one.gameId)}>
            Swap
          </Button>
        )}
        {one && canEdit && team && team.members[0] !== one.gameId && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => onLeader(team._id, one.gameId)}>
            Make leader
          </Button>
        )}
        {one && canEdit && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => onLocked(one.gameId, !one.locked)}>
            {one.locked ? "Unlock" : team ? "Lock in team" : "Keep out of teams"}
          </Button>
        )}
        {one && (
          <Button variant="outline" size="sm" onClick={() => copyText(one.gameId, `ID ${one.gameId} copied (${one.name})`)}>
            Copy ID
          </Button>
        )}
        {canEdit && movable.some((p) => teamOf(p.gameId)) && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => onMove(null)}>
            Take out
          </Button>
        )}
      </div>
    </div>
  );
}
