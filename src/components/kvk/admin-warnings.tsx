"use client";

import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import { NAP_STEPS, type NapStep } from "@convex/lib/nap";
import { useAction, useMutation, useQuery } from "convex/react";
import { Copy, Search, Trash2, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

const formatDay = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function AdminWarningsPage() {
  const { password, logout } = useAdmin();
  const data = useQuery(api.kvk.nap.board, { password });
  if (data === undefined) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (data === null) return <PasswordExpired onLogout={logout} />;
  return <WarningList password={password} canEdit={data.canEdit} players={data.players} />;
}

function WarningList({ password, canEdit, players }: { password: string; canEdit: boolean; players: Row[] }) {
  const setStep = useMutation(api.kvk.nap.setStep);
  const remove = useMutation(api.kvk.nap.remove);
  const [filter, setFilter] = useState<NapStep | null>(null);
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
      {canEdit && <AddPlayer password={password} listed={players} onAdded={() => setFilter(null)} />}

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
                      <span title="When the status last changed">{formatDay(p.changedAt)}</span>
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
                        onClick={() =>
                          p.step !== s && void run(() => setStep({ password, id: p._id, step: s }), `${p.name}: ${STEP[s].label}`)
                        }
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
                </li>
              ))}
            </ul>
          )}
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

// Finds a player in our alliances' saved member lists, or anyone in our kingdom by game ID. One tap adds them.
function AddPlayer({ password, listed, onAdded }: { password: string; listed: Row[]; onAdded: () => void }) {
  const rosters = useQuery(api.kvk.lookup.notSignedUp, { password });
  const lookup = useAction(api.kvk.lookup.player);
  const add = useMutation(api.kvk.nap.add);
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

  const work = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const save = async ({ gameId, name, alliance }: Found) => {
    await add({ password, gameId, name, alliance });
    toast.success(`${name}: 1st warning`);
    setQuery("");
    onAdded();
  };

  const lookUp = async () => {
    const res = await lookup({ gameId: id });
    // Players of our kingdom outside the main alliances can be added too.
    if ((res.status === "ok" || res.status === "wrong_alliance") && res.name)
      return await save({ gameId: id, name: res.name, alliance: res.alliance ?? "" });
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
                  disabled={busy || !!step}
                  onClick={() => void work(() => save(m))}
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
        <Button type="button" variant="outline" className="self-start" disabled={busy} onClick={() => void work(lookUp)}>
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
