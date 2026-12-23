"use client";

import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { MAX_NAP_EVENT, NAP_STEPS, timelineOf, type NapMark, type NapStep } from "@convex/lib/nap";
import { RESET_WORD } from "@convex/lib/reset";
import { useAction, useMutation, useQuery } from "convex/react";
import { Copy, Pencil, RotateCcw, Search, Trash2, UserPlus } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { copyText, errorMessage } from "@/lib/client";
import { searchPlayers } from "@/lib/kvk";
import { cn } from "@/lib/utils";
import { useAdmin } from "./admin-frame";
import { AllianceTag } from "./alliance-tag";
import { ConfirmButton } from "./confirm-button";
import { PasswordExpired } from "./password-expired";

type Row = Doc<"napPlayers">;
type Found = { gameId: string; name: string; alliance: string };

const STEP: Record<NapStep, { label: string; dot: string; on: string }> = {
  1: { label: "1st warning", dot: "bg-yellow-400", on: "bg-yellow-400/20 text-yellow-200 ring-yellow-400/50" },
  2: { label: "2nd warning", dot: "bg-orange-500", on: "bg-orange-500/20 text-orange-200 ring-orange-500/50" },
  3: { label: "Attack", dot: "bg-red-500", on: "bg-red-500/20 text-red-200 ring-red-500/50" },
  4: { label: "Out of NAP", dot: "bg-fuchsia-500", on: "bg-fuchsia-500/20 text-fuchsia-200 ring-fuchsia-500/50" },
};

const formatDay = (date: string) =>
  new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// Today where the admin is, as "YYYY-MM-DD".
const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

// The step being given or corrected in the dialog.
type Marking =
  | { kind: "add"; player: Found; step: NapStep; mark?: undefined }
  | { kind: "move"; player: Row; step: NapStep; mark?: undefined }
  | { kind: "edit"; player: Row; step: NapStep; mark: NapMark };

export function AdminWarningsPage() {
  const { password, logout } = useAdmin();
  const data = useQuery(api.kvk.nap.board, { password });
  if (data === undefined) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (data === null) return <PasswordExpired onLogout={logout} />;
  return <WarningList password={password} canEdit={data.canEdit} players={data.players} />;
}

function WarningList({ password, canEdit, players }: { password: string; canEdit: boolean; players: Row[] }) {
  const remove = useMutation(api.kvk.nap.remove);
  const reset = useMutation(api.kvk.nap.reset);
  const [marking, setMarking] = useState<Marking | null>(null);
  const [filter, setFilter] = useState<NapStep | null>(null);
  // Events named so far, latest first, to pick again with one tap.
  const events = useMemo(() => {
    const marks = players.flatMap(timelineOf).filter((m) => m.event);
    return [...new Set(marks.sort((a, b) => b.date.localeCompare(a.date)).map((m) => m.event!))].slice(0, 6);
  }, [players]);
  const shown = filter ? players.filter((p) => p.step === filter) : players;

  const run = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="flex max-w-5xl flex-col gap-4">
      {canEdit && <AddPlayer password={password} listed={players} onPick={(player) => setMarking({ kind: "add", player, step: 1 })} />}

      {players.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-12 text-center text-sm text-muted-foreground">
          Nobody has a warning.{canEdit && " Search a player above to add one."}
        </p>
      ) : (
        <>
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
            <Filter label="All" count={players.length} on={filter === null} onClick={() => setFilter(null)} />
            {NAP_STEPS.map((s) => (
              <Filter
                key={s}
                label={STEP[s].label}
                dot={STEP[s].dot}
                count={players.filter((p) => p.step === s).length}
                on={filter === s}
                onClick={() => setFilter(filter === s ? null : s)}
              />
            ))}
            {canEdit && (
              <ConfirmButton
                variant="ghost"
                className="ml-auto h-9 text-destructive"
                title="Reset all warnings?"
                description={`All ${players.length} ${players.length === 1 ? "player" : "players"} and their timelines are deleted. This can't be undone. Type ${RESET_WORD} to confirm.`}
                actionLabel="Reset all"
                confirmWord={RESET_WORD}
                onConfirm={() =>
                  run(async () => {
                    await reset({ password });
                    setFilter(null);
                  }, "All warnings are reset.")
                }
              >
                <RotateCcw />
                Reset all
              </ConfirmButton>
            )}
          </div>

          {shown.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Nobody has this status.</p>
          ) : (
            <ul className="divide-y overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
              {shown.map((p) => (
                <li key={p._id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-3 p-3 md:grid-cols-[1fr_26rem_auto] md:px-4">
                  <div className="flex min-w-0 flex-col items-start">
                    <span className="flex max-w-full items-center gap-1.5">
                      <AllianceTag alliance={p.alliance ?? ""} />
                      <span className="truncate text-base font-semibold">{p.name}</span>
                    </span>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      <button
                        type="button"
                        aria-label={`Copy ID ${p.gameId}`}
                        onClick={() => void copyText(p.gameId, "ID copied")}
                        className="flex items-center gap-1 font-mono hover:text-foreground"
                      >
                        {p.gameId}
                        <Copy className="size-3" />
                      </button>
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label={`Status of ${p.name}`}
                    className="col-span-2 row-start-2 grid grid-cols-4 gap-1 rounded-lg bg-muted/50 p-1 md:col-span-1 md:row-start-auto"
                  >
                    {NAP_STEPS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={p.step === s}
                        disabled={!canEdit}
                        onClick={() => p.step !== s && setMarking({ kind: "move", player: p, step: s })}
                        className={cn(
                          "h-9 rounded-md px-1 text-xs font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm",
                          p.step === s
                            ? cn("ring-1 ring-inset", STEP[s].on)
                            : "text-muted-foreground enabled:hover:bg-muted enabled:hover:text-foreground",
                        )}
                      >
                        {STEP[s].label}
                      </button>
                    ))}
                  </div>
                  {canEdit && (
                    <ConfirmButton
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive"
                      title={`Remove ${p.name}?`}
                      description="They are taken off the list and have no warnings any more."
                      actionLabel="Remove"
                      onConfirm={() => run(() => remove({ password, id: p._id }), `${p.name} removed.`)}
                    >
                      <Trash2 />
                      <span className="sr-only">Remove {p.name}</span>
                    </ConfirmButton>
                  )}
                  <Timeline row={p} canEdit={canEdit} onEdit={(mark) => setMarking({ kind: "edit", player: p, step: mark.step, mark })} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {canEdit && (
        <MarkDialog
          password={password}
          marking={marking}
          events={events}
          onClose={() => setMarking(null)}
          onSaved={(kind) => kind === "add" && setFilter(null)}
        />
      )}
    </div>
  );
}

// Every step the player was given: what, when and for which event.
function Timeline({ row, canEdit, onEdit }: { row: Row; canEdit: boolean; onEdit: (mark: NapMark) => void }) {
  return (
    <ol aria-label={`Timeline of ${row.name}`} className="col-span-full flex flex-col">
      {timelineOf(row).map((m, i, all) => (
        <li key={m.step} className="relative flex items-center gap-3">
          {i < all.length - 1 && <span aria-hidden className="absolute top-1/2 left-[3px] h-full w-0.5 bg-border" />}
          <span aria-hidden className={cn("relative size-2 shrink-0 rounded-full", STEP[m.step].dot)} />
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 py-1 text-sm">
            <span className="font-medium">{STEP[m.step].label}</span>
            <span className="text-muted-foreground tabular-nums">{formatDay(m.date)}</span>
            {m.event && <span className="min-w-0 break-words">{m.event}</span>}
          </span>
          {canEdit && (
            <Button
              variant="ghost"
              size={m.event ? "icon-xs" : "xs"}
              className="shrink-0 text-muted-foreground"
              aria-label={`Edit ${STEP[m.step].label} of ${row.name}`}
              onClick={() => onEdit(m)}
            >
              <Pencil />
              {!m.event && "Add event"}
            </Button>
          )}
        </li>
      ))}
    </ol>
  );
}

// Asks when a step was given and for which event.
function MarkDialog({
  password,
  marking,
  events,
  onClose,
  onSaved,
}: {
  password: string;
  marking: Marking | null;
  events: string[];
  onClose: () => void;
  onSaved: (kind: Marking["kind"]) => void;
}) {
  return (
    <Dialog open={marking !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md gap-4 p-5">
        {marking && <MarkForm password={password} marking={marking} events={events} onClose={onClose} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function MarkForm({
  password,
  marking,
  events,
  onClose,
  onSaved,
}: {
  password: string;
  marking: Marking;
  events: string[];
  onClose: () => void;
  onSaved: (kind: Marking["kind"]) => void;
}) {
  const add = useMutation(api.kvk.nap.add);
  const setStep = useMutation(api.kvk.nap.setStep);
  const setMark = useMutation(api.kvk.nap.setMark);
  // Moving back to a step they already had keeps its date and event.
  const had = marking.kind === "move" ? timelineOf(marking.player).find((m) => m.step === marking.step) : marking.mark;
  const [event, setEvent] = useState(had?.event ?? "");
  const [date, setDate] = useState(had?.date ?? today());
  const [busy, setBusy] = useState(false);
  const { player, step } = marking;
  const label = STEP[step].label;
  const dropped = marking.kind === "move" ? timelineOf(marking.player).filter((m) => m.step > step) : [];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (marking.kind === "add") {
        const { gameId, name, alliance } = marking.player;
        await add({ password, gameId, name, alliance, date, event });
      } else {
        const save = marking.kind === "move" ? setStep : setMark;
        await save({ password, id: marking.player._id, step, date, event });
      }
      toast.success(`${player.name}: ${label}`);
      onSaved(marking.kind);
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <DialogTitle className="flex items-center gap-2">
          <span className={cn("size-2.5 shrink-0 rounded-full", STEP[step].dot)} aria-hidden />
          {label}
        </DialogTitle>
        <DialogDescription>
          {player.name}
          {dropped.length > 0 && `. This removes ${dropped.map((m) => STEP[m.step].label).join(", ")} from their timeline.`}
        </DialogDescription>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="nap-event">Event</Label>
        <Input
          id="nap-event"
          autoFocus
          value={event}
          maxLength={MAX_NAP_EVENT}
          placeholder="Which event did they overspend on?"
          onChange={(e) => setEvent(e.target.value)}
        />
        {events.length > 0 && (
          <div role="group" aria-label="Events used before" className="flex flex-wrap gap-1">
            {events.map((name) => (
              <Button
                key={name}
                type="button"
                size="sm"
                variant={event === name ? "secondary" : "outline"}
                className="max-w-full"
                onClick={() => setEvent(name)}
              >
                <span className="truncate">{name}</span>
              </Button>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="nap-date">Date</Label>
        <Input id="nap-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="flex justify-end gap-2">
        <DialogClose render={<Button type="button" variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={busy || !date}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

function Filter({ label, count, dot, on, onClick }: { label: string; count: number; dot?: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex h-9 items-center gap-2 rounded-full border px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        on ? "border-foreground/40 bg-secondary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      {dot && <span className={cn("size-2 rounded-full", dot)} aria-hidden />}
      {label}
      <span className="font-semibold text-foreground tabular-nums">{count}</span>
    </button>
  );
}

// Finds a player in our alliances' saved member lists, or anyone in our kingdom by game ID. Picking one asks for the event and date.
function AddPlayer({ password, listed, onPick }: { password: string; listed: Row[]; onPick: (player: Found) => void }) {
  const rosters = useQuery(api.kvk.lookup.notSignedUp, { password });
  const lookup = useAction(api.kvk.lookup.player);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);

  const members = useMemo<Found[]>(
    () => (rosters ?? []).flatMap((r) => r.members.map((m) => ({ gameId: m.gameId, name: m.name, alliance: r.alliance }))),
    [rosters],
  );
  const stepOf = useMemo(() => new Map(listed.map((p) => [p.gameId, p.step])), [listed]);
  const id = query.trim();
  const results = id ? searchPlayers(members, query).slice(0, 8) : [];
  const isId = /^\d{3,15}$/.test(id);

  const pick = (player: Found) => {
    onPick(player);
    setQuery("");
  };

  const lookUp = async () => {
    setBusy(true);
    const res = await lookup({ gameId: id })
      .catch((err) => void toast.error(errorMessage(err)))
      .finally(() => setBusy(false));
    if (!res) return;
    // Players of our kingdom outside the main alliances can be added too.
    if ((res.status === "ok" || res.status === "wrong_alliance") && res.name)
      return pick({ gameId: id, name: res.name, alliance: res.alliance ?? "" });
    toast.error(
      res.status === "wrong_kingdom"
        ? `${res.name} is in kingdom ${res.kid}, not ours.`
        : res.status === "not_found"
          ? "No player with this ID in the game."
          : res.status === "pending"
            ? "The game is still looking this player up. Try again in a few seconds."
            : "Couldn't reach the game right now. Try again in a minute.",
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          className="h-11 pl-9"
          placeholder="Add a player: search name or game ID"
          aria-label="Add a player: search name or game ID"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {results.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          {results.map((m) => {
            const step = stepOf.get(m.gameId);
            return (
              <li key={m.gameId}>
                <button
                  type="button"
                  disabled={!!step}
                  onClick={() => pick(m)}
                  className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm outline-none enabled:hover:bg-muted/50 focus-visible:bg-muted/50"
                >
                  <AllianceTag alliance={m.alliance} />
                  <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">{m.gameId}</span>
                  {step ? (
                    <span className="text-xs text-muted-foreground">{STEP[step].label}</span>
                  ) : (
                    <UserPlus className="size-4 text-primary" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {isId && !stepOf.has(id) && !results.some((m) => m.gameId === id) && (
        <Button type="button" variant="outline" className="self-start" disabled={busy} onClick={() => void lookUp()}>
          <UserPlus />
          {busy ? "Looking up…" : `Find ID ${id} in the game and add`}
        </Button>
      )}
      {id && !isId && results.length === 0 && rosters && (
        <p className="text-sm text-muted-foreground">Nobody in our alliances matches. Try their game ID.</p>
      )}
    </div>
  );
}
