"use client";

import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { MAX_NAP_EVENT, NAP_STEPS, timelineOf, type NapMark, type NapStep } from "@convex/lib/nap";
import { RESET_WORD } from "@convex/lib/reset";
import { useAction, useMutation, useQuery } from "convex/react";
import { ArrowLeft, ChevronDown, ChevronRight, Pencil, Plus, RotateCcw, Search, Trash2, Undo2, UserPlus } from "lucide-react";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { copyText, errorMessage } from "@/lib/client";
import { ALLIANCES, searchPlayers, tcLabel } from "@/lib/kvk";
import { cn } from "@/lib/utils";
import { useAdmin } from "./admin-frame";
import { formatPower } from "./admin-transfers";
import { AllianceTag } from "./alliance-tag";
import { ConfirmButton } from "./confirm-button";
import { PasswordExpired } from "./password-expired";

type Row = Doc<"napPlayers">;
type Found = { gameId: string; name: string; alliance: string };

const STEP: Record<NapStep, { label: string; dot: string; on: string }> = {
  1: { label: "1st warning", dot: "bg-yellow-400", on: "border-yellow-400/50 bg-yellow-400/15 text-yellow-100" },
  2: { label: "2nd warning", dot: "bg-orange-500", on: "border-orange-500/50 bg-orange-500/15 text-orange-100" },
  3: { label: "Attack", dot: "bg-red-500", on: "border-red-500/50 bg-red-500/15 text-red-100" },
  4: { label: "Out of NAP", dot: "bg-fuchsia-500", on: "border-fuchsia-500/50 bg-fuchsia-500/15 text-fuchsia-100" },
};

// Players shown before "Show more".
const PAGE = 25;

// "23 Dec", with the year when it isn't this one.
const formatDay = (date: string) =>
  new Date(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
    ...(date.slice(0, 4) !== String(new Date().getFullYear()) && { year: "numeric" }),
  });

// Today where the admin is, as "YYYY-MM-DD".
const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

// The step being given to, or corrected for, a listed player.
type Marking = { row: Row; step: NapStep };

export function AdminWarningsPage() {
  const { password, logout } = useAdmin();
  const data = useQuery(api.kvk.nap.board, { password });
  if (data === undefined) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (data === null) return <PasswordExpired onLogout={logout} />;
  return <WarningList password={password} canEdit={data.canEdit} players={data.players} />;
}

export function WarningList({ password, canEdit, players }: { password: string; canEdit: boolean; players: Row[] }) {
  const remove = useMutation(api.kvk.nap.remove);
  const reset = useMutation(api.kvk.nap.reset);
  const [filter, setFilter] = useState<NapStep | null>(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [adding, setAdding] = useState(false);
  const [marking, setMarking] = useState<Marking | null>(null);

  // Events named so far, latest first, to pick again with one tap.
  const events = useMemo(() => {
    const marks = players.flatMap(timelineOf).filter((m) => m.event);
    return [...new Set(marks.sort((a, b) => b.date.localeCompare(a.date)).map((m) => m.event!))].slice(0, 6);
  }, [players]);

  const found = useMemo(
    () =>
      searchPlayers(
        players.filter((p) => !filter || p.step === filter).map((p) => ({ ...p, alliance: p.alliance ?? "" })),
        query,
      ),
    [players, filter, query],
  );
  const shown = found.slice(0, limit);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const showAll = () => {
    setFilter(null);
    setQuery("");
    setLimit(PAGE);
  };

  const list: ListProps = {
    rows: shown,
    canEdit,
    onMark: (row, step) => setMarking({ row, step }),
    onRemove: (row) => run(() => remove({ password, id: row._id }), `${row.name} removed.`),
  };

  const addButton = (
    <Button className="h-10 px-4" onClick={() => setAdding(true)}>
      <UserPlus />
      Add player
    </Button>
  );

  return (
    <div className="@container flex flex-col gap-4">
      {players.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-xl border border-dashed px-4 py-16 text-center">
          <div className="flex flex-col gap-1">
            <p className="text-base font-semibold">Nobody has a warning</p>
            <p className="text-sm text-muted-foreground">Players who spend more than allowed on events are listed here.</p>
          </div>
          {canEdit && addButton}
        </div>
      ) : (
        <>
          <div role="group" aria-label="Filter by status" className="grid grid-cols-5 gap-px overflow-hidden rounded-xl bg-border ring-1 ring-foreground/10">
            <Filter label="All players" count={players.length} on={filter === null} onClick={() => setFilter(null)} />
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
          </div>

          <section aria-label="Warned players" className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
            <div className="flex gap-2 border-b p-3">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  className="h-10 pl-9"
                  placeholder="Search this list"
                  aria-label="Search this list by name, alliance or ID"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              {canEdit && addButton}
            </div>

            {shown.length === 0 ? (
              <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
                <p className="text-sm text-muted-foreground">Nobody matches.</p>
                <Button variant="outline" className="h-10" onClick={showAll}>
                  Show all players
                </Button>
              </div>
            ) : (
              <>
                <WideList {...list} />
                <NarrowList {...list} />
              </>
            )}

            <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-2">
              <p aria-live="polite" className="text-sm text-muted-foreground tabular-nums">
                {shown.length} of {found.length} {found.length === 1 ? "player" : "players"}
              </p>
              {found.length > shown.length && (
                <Button variant="outline" className="h-10" onClick={() => setLimit(limit + PAGE)}>
                  Show more
                </Button>
              )}
              {canEdit && (
                <ConfirmButton
                  variant="ghost"
                  className="-mr-2 ml-auto h-10 text-destructive"
                  title="Reset all warnings?"
                  description={`All ${players.length} ${players.length === 1 ? "player" : "players"} and their dates and events are deleted. This can't be undone. Type ${RESET_WORD} to confirm.`}
                  actionLabel="Reset all"
                  confirmWord={RESET_WORD}
                  onConfirm={() =>
                    run(async () => {
                      await reset({ password });
                      showAll();
                    }, "All warnings are reset.")
                  }
                >
                  <RotateCcw />
                  Reset all
                </ConfirmButton>
              )}
            </div>
          </section>
        </>
      )}

      {canEdit && (
        <>
          <Dialog open={adding} onOpenChange={setAdding}>
            <DialogContent className="max-w-lg gap-4 p-5">
              {adding && (
                <AddPlayer password={password} listed={players} events={events} onClose={() => setAdding(false)} onSaved={showAll} />
              )}
            </DialogContent>
          </Dialog>
          <Dialog open={marking !== null} onOpenChange={(open) => !open && setMarking(null)}>
            <DialogContent className="max-w-md gap-4 p-5">
              {marking && <MarkPlayer password={password} marking={marking} events={events} onClose={() => setMarking(null)} />}
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}

function Filter({ label, count, dot, on, onClick }: { label: string; count: number; dot?: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "flex flex-col justify-between gap-1 px-2 py-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-inset @3xl:px-4 @3xl:py-3",
        on ? "bg-secondary" : "bg-card hover:bg-muted",
      )}
    >
      <span className={cn("flex items-start gap-1.5 text-xs @3xl:items-center @3xl:text-sm", on ? "text-foreground" : "text-muted-foreground")}>
        {dot && <span className={cn("mt-1 size-2 shrink-0 rounded-full @3xl:mt-0", dot)} aria-hidden />}
        {label}
      </span>
      <span className="text-xl font-semibold tabular-nums @3xl:text-2xl">{count}</span>
    </button>
  );
}

// ---- The list: a table where there is room, else rows that open ----

type ListProps = {
  rows: Row[];
  canEdit: boolean;
  onMark: (row: Row, step: NapStep) => void;
  onRemove: (row: Row) => Promise<unknown>;
};

function RemoveButton({ row, onRemove, children }: { row: Row; onRemove: ListProps["onRemove"]; children: ReactNode }) {
  return (
    <ConfirmButton
      variant="ghost"
      className="h-10 min-w-10 text-muted-foreground hover:text-destructive"
      title={`Remove ${row.name}?`}
      description="They are taken off the list and have no warnings any more."
      actionLabel="Remove"
      onConfirm={() => onRemove(row)}
    >
      {children}
    </ConfirmButton>
  );
}

function PlayerId({ gameId }: { gameId: string }) {
  return (
    <button
      type="button"
      title="Copy ID"
      aria-label={`Copy ID ${gameId}`}
      onClick={() => void copyText(gameId, "ID copied")}
      className="rounded font-mono text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60"
    >
      {gameId}
    </button>
  );
}

// One column per step, so when and why each was given reads from left to right.
function WideList({ rows, canEdit, onMark, onRemove }: ListProps) {
  return (
    <table className="hidden w-full table-fixed text-left @3xl:table">
      <thead>
        <tr className="border-b text-sm text-muted-foreground">
          <th scope="col" className="w-[24%] py-2.5 pl-4 font-medium">
            Player
          </th>
          {NAP_STEPS.map((s) => (
            <th key={s} scope="col" className="py-2.5 pl-4 font-medium">
              {STEP[s].label}
            </th>
          ))}
          {canEdit && (
            <th scope="col" className="w-16">
              <span className="sr-only">Remove</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody className="divide-y">
        {rows.map((row) => (
          <tr key={row._id} className="hover:bg-muted/30">
            <th scope="row" className="py-2 pl-4 font-normal">
              <span className="flex items-center gap-1.5">
                <AllianceTag alliance={row.alliance ?? ""} />
                <span className="truncate text-base font-semibold" title={row.name}>
                  {row.name}
                </span>
              </span>
              <PlayerId gameId={row.gameId} />
            </th>
            {NAP_STEPS.map((s) => (
              <td key={s} className="py-2 pl-1">
                <StepCell row={row} step={s} canEdit={canEdit} onMark={onMark} />
              </td>
            ))}
            {canEdit && (
              <td className="pr-3 text-right">
                <RemoveButton row={row} onRemove={onRemove}>
                  <Trash2 />
                  <span className="sr-only">Remove {row.name}</span>
                </RemoveButton>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const cellClass = "flex h-13 w-full min-w-0 flex-col justify-center rounded-lg border border-transparent px-3 text-left text-sm";

function StepCell({ row, step, canEdit, onMark }: { row: Row; step: NapStep; canEdit: boolean; onMark: ListProps["onMark"] }) {
  const mark = timelineOf(row).find((m) => m.step === step);
  const now = row.step === step;
  const label = STEP[step].label;

  const content = mark ? (
    <>
      <span className="font-medium tabular-nums">
        {formatDay(mark.date)}
        {now && <span className="sr-only"> (current status)</span>}
      </span>
      <span className={cn("truncate", !now && "text-muted-foreground")} title={mark.event}>
        {mark.event ?? "No event"}
      </span>
    </>
  ) : (
    <span className="text-muted-foreground">
      <span aria-hidden>–</span>
      <span className="sr-only">Not given</span>
    </span>
  );
  if (!canEdit) return <div className={cn(cellClass, now && STEP[step].on)}>{content}</div>;

  const action = mark ? `Edit ${label} of ${row.name}, ${formatDay(mark.date)}, ${mark.event ?? "no event"}${now ? ", current status" : ""}` : `Give ${row.name}: ${label}`;
  return (
    <button
      type="button"
      aria-label={action}
      onClick={() => onMark(row, step)}
      className={cn(
        cellClass,
        "outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
        now ? STEP[step].on : "hover:border-border hover:bg-muted",
      )}
    >
      {mark ? (
        content
      ) : (
        // The next step is spelled out; later ones stay quiet.
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Plus className="size-4" />
          {step === row.step + 1 && "Give"}
        </span>
      )}
    </button>
  );
}

// Phones and narrow windows: a short row with the latest step. Opening it shows the rest.
function NarrowList({ rows, canEdit, onMark, onRemove }: ListProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <ul className="divide-y @3xl:hidden">
      {rows.map((row) => {
        const open = openId === row._id;
        const marks = timelineOf(row);
        const last = marks[marks.length - 1];
        return (
          <li key={row._id}>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={`warned-${row._id}`}
              onClick={() => setOpenId(open ? null : row._id)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none hover:bg-muted/30 focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-inset"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-center gap-1.5">
                  <AllianceTag alliance={row.alliance ?? ""} />
                  <span className="truncate text-base font-semibold">{row.name}</span>
                </span>
                <span className="truncate text-sm text-muted-foreground">
                  {formatDay(last.date)}
                  {last.event && ` · ${last.event}`}
                </span>
              </span>
              <span className={cn("shrink-0 rounded-md border px-2 py-0.5 text-sm font-medium", STEP[row.step].on)}>{STEP[row.step].label}</span>
              <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
            </button>
            {open && (
              <div id={`warned-${row._id}`} className="flex flex-col gap-1 px-4 pb-3">
                <ol className="flex flex-col divide-y rounded-lg border">
                  {NAP_STEPS.map((s) => {
                    const mark = marks.find((m) => m.step === s);
                    return (
                      <li key={s} className="flex min-h-12 items-center gap-3 py-1.5 pr-1.5 pl-3">
                        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", mark ? STEP[s].dot : "bg-muted-foreground/30")} />
                        <span className="flex min-w-0 flex-1 flex-col text-sm">
                          <span className={cn(mark ? "font-medium" : "text-muted-foreground")}>{STEP[s].label}</span>
                          {mark && (
                            <span className="break-words text-muted-foreground">
                              {formatDay(mark.date)}
                              {mark.event && ` · ${mark.event}`}
                            </span>
                          )}
                        </span>
                        {canEdit && (
                          <Button
                            variant={mark ? "ghost" : "outline"}
                            className="h-10 px-3"
                            aria-label={mark ? `Edit ${STEP[s].label} of ${row.name}` : `Give ${row.name}: ${STEP[s].label}`}
                            onClick={() => onMark(row, s)}
                          >
                            {mark ? <Pencil /> : <Plus />}
                            {mark ? "Edit" : "Give"}
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ol>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">
                    ID <PlayerId gameId={row.gameId} />
                  </span>
                  {canEdit && (
                    <RemoveButton row={row} onRemove={onRemove}>
                      <Trash2 />
                      Remove player
                    </RemoveButton>
                  )}
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// ---- Giving or correcting a step ----

function MarkPlayer({ password, marking, events, onClose }: { password: string; marking: Marking; events: string[]; onClose: () => void }) {
  const setStep = useMutation(api.kvk.nap.setStep);
  const setMark = useMutation(api.kvk.nap.setMark);
  const { row, step } = marking;
  const marks = timelineOf(row);
  // The step before the current one, to go back to.
  const before = step === row.step ? marks.filter((m) => m.step < step).at(-1) : undefined;

  return (
    <MarkForm
      name={row.name}
      step={step}
      mark={marks.find((m) => m.step === step)}
      events={events}
      onClose={onClose}
      onSave={(mark) => (step > row.step ? setStep : setMark)({ password, id: row._id, step, ...mark })}
      undo={
        before && {
          label: `Back to ${STEP[before.step].label}`,
          run: () => setStep({ password, id: row._id, step: before.step, date: before.date, event: before.event }),
        }
      }
    />
  );
}

// Asks for which event a step was given, and when.
function MarkForm({
  name,
  step,
  mark,
  events,
  undo,
  onSave,
  onClose,
}: {
  name: string;
  step: NapStep;
  // Filled in when the step was already given.
  mark?: NapMark;
  events: string[];
  undo?: { label: string; run: () => Promise<unknown> };
  onSave: (mark: { date: string; event: string }) => Promise<unknown>;
  onClose: () => void;
}) {
  const [event, setEvent] = useState(mark?.event ?? "");
  const [date, setDate] = useState(mark?.date ?? today());
  const [busy, setBusy] = useState(false);
  const label = STEP[step].label;

  const work = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void work(() => onSave({ date, event }), `${name}: ${label} saved.`);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <DialogTitle className="flex items-center gap-2">
          <span className={cn("size-2.5 shrink-0 rounded-full", STEP[step].dot)} aria-hidden />
          {label}
        </DialogTitle>
        <DialogDescription>{name}</DialogDescription>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="nap-event">Event</Label>
        <Input
          id="nap-event"
          autoFocus
          className="h-10"
          value={event}
          maxLength={MAX_NAP_EVENT}
          placeholder="Which event did they overspend on?"
          onChange={(e) => setEvent(e.target.value)}
        />
        {events.length > 0 && (
          <div role="group" aria-label="Events used before" className="flex flex-wrap gap-1.5">
            {events.map((used) => (
              <Button
                key={used}
                type="button"
                variant={event === used ? "secondary" : "outline"}
                aria-pressed={event === used}
                className="max-w-full"
                onClick={() => setEvent(used)}
              >
                <span className="truncate">{used}</span>
              </Button>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="nap-date">Date</Label>
        <Input id="nap-date" type="date" required className="h-10" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {undo && (
          <Button
            type="button"
            variant="ghost"
            className="mr-auto -ml-2 h-10 text-muted-foreground"
            title={`Removes ${label} from ${name}`}
            disabled={busy}
            onClick={() => void work(undo.run, `${name}: ${undo.label.toLowerCase()}.`)}
          >
            <Undo2 />
            {undo.label}
          </Button>
        )}
        <DialogClose render={<Button type="button" variant="ghost" className="h-10" />}>Cancel</DialogClose>
        <Button type="submit" className="h-10 px-4" disabled={busy || !date}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

// ---- Adding a player ----

type Member = Found & { rank: string; power: number; tcLevel: number };
const SORTS = { power: "Power", rank: "Rank", name: "Name" } as const;
type Sort = keyof typeof SORTS;
const byPower = (a: Member, b: Member) => b.power - a.power || a.name.localeCompare(b.name);
const SORTERS: Record<Sort, (a: Member, b: Member) => number> = {
  power: byPower,
  // R5 first.
  rank: (a, b) => b.rank.localeCompare(a.rank) || byPower(a, b),
  name: (a, b) => a.name.localeCompare(b.name),
};
const MEMBER_PAGE = 50;

// Lists the saved members of our alliances to pick from, by alliance or search, or finds anyone in our
// kingdom by game ID. Then asks for the event and date of their 1st warning.
function AddPlayer({
  password,
  listed,
  events,
  onClose,
  onSaved,
}: {
  password: string;
  listed: Row[];
  events: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const rosters = useQuery(api.kvk.lookup.notSignedUp, { password });
  const lookup = useAction(api.kvk.lookup.player);
  const add = useMutation(api.kvk.nap.add);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Found | null>(null);

  const [alliance, setAlliance] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("power");
  const [limit, setLimit] = useState(MEMBER_PAGE);

  const members = useMemo<Member[]>(
    () =>
      (rosters ?? []).flatMap((r) =>
        r.members.map((m) => ({
          gameId: m.gameId,
          name: m.name,
          alliance: r.alliance,
          rank: m.rank,
          power: m.power ?? 0,
          tcLevel: m.tcLevel,
        })),
      ),
    [rosters],
  );
  const stepOf = useMemo(() => new Map(listed.map((p) => [p.gameId, p.step])), [listed]);
  const id = query.trim();
  // A search puts exact matches first, each part in the chosen order.
  const matches = useMemo(() => {
    const inAlliance = members.filter((m) => !alliance || m.alliance === alliance);
    return searchPlayers(inAlliance.sort(SORTERS[sort]), query);
  }, [members, alliance, query, sort]);
  const results = matches.slice(0, limit);
  // Back to the top of a new list.
  const listKey = `${alliance}|${sort}|${query}`;
  const isId = /^\d{3,15}$/.test(id);

  const lookUp = async () => {
    setBusy(true);
    const res = await lookup({ gameId: id })
      .catch((err) => void toast.error(errorMessage(err)))
      .finally(() => setBusy(false));
    if (!res) return;
    // Players of our kingdom outside the main alliances can be added too.
    if ((res.status === "ok" || res.status === "wrong_alliance") && res.name)
      return setPicked({ gameId: id, name: res.name, alliance: res.alliance ?? "" });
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

  if (picked)
    return (
      <>
        <Button variant="ghost" className="-mt-1 -ml-2 h-10 self-start text-muted-foreground" onClick={() => setPicked(null)}>
          <ArrowLeft />
          Pick someone else
        </Button>
        <MarkForm
          name={picked.name}
          step={1}
          events={events}
          onClose={onClose}
          onSave={async (mark) => {
            const { gameId, name, alliance: tag } = picked;
            await add({ password, gameId, name, alliance: tag, ...mark });
            onSaved();
          }}
        />
      </>
    );

  return (
    <>
      <div className="flex flex-col gap-1">
        <DialogTitle>Add player</DialogTitle>
        <DialogDescription>Pick an alliance and tap the player to give them a 1st warning.</DialogDescription>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          className="h-11 pl-9"
          placeholder="Search name or game ID"
          aria-label="Player's name or game ID"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(MEMBER_PAGE);
          }}
        />
      </div>
      <div role="group" aria-label="Alliance" className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
        {[null, ...ALLIANCES].map((tag) => (
          <button
            key={tag ?? "all"}
            type="button"
            aria-pressed={alliance === tag}
            onClick={() => {
              setAlliance(tag);
              setLimit(MEMBER_PAGE);
            }}
            className={cn(
              "flex h-10 items-center justify-center gap-1.5 rounded-lg border text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/60",
              alliance === tag ? "border-foreground/50 bg-secondary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {tag ? <AllianceTag alliance={tag} /> : "All"}
            <span className="text-xs tabular-nums">{tag ? members.filter((m) => m.alliance === tag).length : members.length}</span>
          </button>
        ))}
      </div>
      <div className="flex min-h-8 items-center justify-between gap-2">
        <p aria-live="polite" className="text-sm whitespace-nowrap text-muted-foreground tabular-nums">
          {rosters ? `${matches.length} ${matches.length === 1 ? "player" : "players"}` : "Loading players…"}
        </p>
        <div role="group" aria-label="Sort by" className="flex items-center gap-1">
          <span aria-hidden className="mr-1 hidden text-sm text-muted-foreground sm:inline">
            Sort
          </span>
          {(Object.keys(SORTS) as Sort[]).map((key) => (
            <Button
              key={key}
              type="button"
              variant={sort === key ? "secondary" : "ghost"}
              aria-pressed={sort === key}
              className={cn(sort !== key && "text-muted-foreground")}
              onClick={() => {
                setSort(key);
                setLimit(MEMBER_PAGE);
              }}
            >
              {SORTS[key]}
            </Button>
          ))}
        </div>
      </div>
      {results.length > 0 && (
        <ul key={listKey} aria-label="Players" className="h-[min(22rem,40dvh)] shrink-0 divide-y overflow-y-auto overscroll-contain rounded-lg border">
          {results.map((m) => {
            const step = stepOf.get(m.gameId);
            return (
              <li key={m.gameId}>
                <button
                  type="button"
                  disabled={!!step}
                  onClick={() => setPicked(m)}
                  className="flex min-h-13 w-full items-center gap-3 px-3 py-2 text-left text-sm outline-none enabled:hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-inset"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center gap-1.5">
                      <AllianceTag alliance={m.alliance} />
                      <span dir="auto" className={cn("truncate text-base font-medium", step && "text-muted-foreground")}>
                        {m.name}
                      </span>
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {[m.rank, m.tcLevel > 0 && tcLabel(m.tcLevel), `ID ${m.gameId}`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {step ? (
                    <span className="shrink-0 text-muted-foreground">On the list</span>
                  ) : (
                    <>
                      <span className="shrink-0 font-semibold tabular-nums">{formatPower(m.power)}</span>
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    </>
                  )}
                </button>
              </li>
            );
          })}
          {matches.length > results.length && (
            <li className="p-2">
              <Button type="button" variant="outline" className="h-10 w-full" onClick={() => setLimit(limit + MEMBER_PAGE)}>
                Show more
              </Button>
            </li>
          )}
        </ul>
      )}
      {isId && !members.some((m) => m.gameId === id) && (
        <Button type="button" variant="outline" className="h-10 self-start" disabled={busy || stepOf.has(id)} onClick={() => void lookUp()}>
          <Search />
          {stepOf.has(id) ? "Already on the list" : busy ? "Looking up…" : `Find ID ${id} in the game`}
        </Button>
      )}
      {id && !isId && results.length === 0 && rosters && (
        <p className="text-sm text-muted-foreground">Nobody in {alliance ?? "our alliances"} matches. Try {alliance ? "All or " : ""}their game ID.</p>
      )}
      {rosters && members.length === 0 && !id && (
        <p className="text-sm text-muted-foreground">
          The member lists aren&apos;t loaded yet. Press “Update from game” on the Overview page, or type a game ID.
        </p>
      )}
      <DialogClose render={<Button type="button" variant="ghost" className="h-10 self-end" />}>Cancel</DialogClose>
    </>
  );
}
