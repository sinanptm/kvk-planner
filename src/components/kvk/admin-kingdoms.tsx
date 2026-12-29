"use client";

import { api } from "@convex/_generated/api";
import {
  GROUP_FIRST,
  GROUP_LAST,
  GROUP_NUMBER,
  GROUP_SIZE,
  KINGDOM_METRICS,
  rankKingdoms,
  type KingdomMetric,
  type RankedKingdom,
} from "@convex/lib/kingdoms";
import { useMutation, useQuery } from "convex/react";
import { ArrowDown, ArrowUp, RefreshCw, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { errorMessage } from "@/lib/client";
import { KINGDOM_ID } from "@/lib/kvk";
import { cn } from "@/lib/utils";
import { useAdmin } from "./admin-frame";

const METRICS: Record<KingdomMetric, { label: string; hint: string }> = {
  top20: { label: "Top 20 migrant", hint: "Migrant scores of the 20 strongest governors, added up" },
  top100: { label: "Top 100 migrant", hint: "Migrant scores of the 100 strongest governors, added up" },
  mystic: { label: "Mystic Trial", hint: "Mystic Trial total of the top 100" },
  power: { label: "Overall power", hint: "Total power of the whole kingdom" },
};

type Snapshot = { id: string; at: number; ranked: RankedKingdom[] };

const formatValue = (n: number) => (Math.abs(n) >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n.toLocaleString("en-US"));
const formatChange = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${formatValue(Math.abs(n))}`;
const formatTime = (ms: number) =>
  new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

const kingdomOf = (snapshot: Snapshot | undefined, kid: number) => snapshot?.ranked.find((k) => k.kid === kid);

// Position in the group, with how many places it moved since an earlier snapshot.
function Position({ now, before, metric }: { now: RankedKingdom; before?: RankedKingdom; metric: KingdomMetric }) {
  const rank = now.ranks[metric];
  const earlier = before?.ranks[metric] ?? null;
  const moved = rank !== null && earlier !== null ? earlier - rank : 0;
  if (rank === null) return null;
  return (
    <span className="inline-flex items-center gap-1">
      #{rank}
      {moved !== 0 && (
        <span
          className={cn("inline-flex items-center font-medium", moved > 0 ? "text-success" : "text-destructive")}
          aria-label={moved > 0 ? `up ${moved}` : `down ${-moved}`}
        >
          {moved > 0 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
          {Math.abs(moved)}
        </span>
      )}
    </span>
  );
}

// How much the number itself changed. Nothing when it is the same or can't be compared.
function Change({ now, before, metric }: { now: RankedKingdom; before?: RankedKingdom; metric: KingdomMetric }) {
  const value = now[metric];
  const earlier = before?.[metric] ?? null;
  if (value === null || earlier === null || value === earlier) return null;
  return <span>{formatChange(value - earlier)}</span>;
}

function Score({ now, before, metric }: { now: RankedKingdom; before?: RankedKingdom; metric: KingdomMetric }) {
  const value = now[metric];
  if (value === null) return <div className="text-right text-muted-foreground">Not saved</div>;
  return (
    <div className="flex flex-col items-end tabular-nums">
      <span className="text-base font-semibold" title={value.toLocaleString("en-US")}>
        {formatValue(value)}
      </span>
      <span className="flex gap-2 text-xs text-muted-foreground">
        <Change now={now} before={before} metric={metric} />
        <Position now={now} before={before} metric={metric} />
      </span>
    </div>
  );
}

export function AdminKingdomsPage() {
  const { password, data: dashboard } = useAdmin();
  const canEdit = dashboard.access.transfer;
  const data = useQuery(api.kvk.kingdoms.history, { password });
  const job = useQuery(api.kvk.kingdoms.progress, { password });
  const refresh = useMutation(api.kvk.kingdoms.refresh);
  const [starting, setStarting] = useState(false);
  const [sort, setSort] = useState<{ metric: KingdomMetric; reversed: boolean }>({ metric: "top100", reversed: false });
  const [search, setSearch] = useState("");
  // The snapshot on show and the one it is compared with. Null means the newest, and the one before it.
  const [shownId, setShownId] = useState<string | null>(null);
  const [beforeId, setBeforeId] = useState<string | null>(null);
  const [openKid, setOpenKid] = useState<number | null>(null);

  // Newest first.
  const snapshots = useMemo<Snapshot[]>(() => (data ?? []).map((s) => ({ id: s.id, at: s.at, ranked: rankKingdoms(s.kingdoms) })), [data]);
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;

  const shownIndex = Math.max(0, snapshots.findIndex((s) => s.id === shownId));
  const shown: Snapshot | undefined = snapshots[shownIndex];
  const older = snapshots.slice(shownIndex + 1);
  const before: Snapshot | undefined = older.find((s) => s.id === beforeId) ?? older[0];
  const busy = starting || !!job?.running;

  const start = async () => {
    setStarting(true);
    try {
      await refresh({ password });
      setShownId(null);
      toast.success("Refresh started. It takes about 2 minutes.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setStarting(false);
    }
  };

  const q = search.trim().toLowerCase();
  const rows = (shown?.ranked ?? [])
    .filter((k) => `${k.kid} ${k.name ?? ""}`.toLowerCase().includes(q))
    .sort((a, b) => ((a.ranks[sort.metric] ?? 0) - (b.ranks[sort.metric] ?? 0)) * (sort.reversed ? -1 : 1) || a.kid - b.kid);
  const ours = kingdomOf(shown, KINGDOM_ID);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm" aria-live="polite">
          <p className="font-medium">
            Transfer group {GROUP_NUMBER}: kingdoms {GROUP_FIRST} to {GROUP_LAST}
          </p>
          {job?.running ? (
            <p className="text-muted-foreground">
              Loading from MightPulse: {job.done} of {GROUP_SIZE} kingdoms. You can leave this page.
            </p>
          ) : job?.error ? (
            <p className="text-destructive">{job.error}</p>
          ) : (
            <p className="text-muted-foreground">Every refresh is saved, so you can compare them.</p>
          )}
        </div>
        {canEdit && (
          <Button disabled={busy} onClick={() => void start()}>
            <RefreshCw className={cn(busy && "animate-spin")} />
            {busy ? "Refreshing…" : "Refresh ranking"}
          </Button>
        )}
      </div>

      {!shown ? (
        <p className="rounded-xl bg-card p-6 text-center text-sm text-muted-foreground ring-1 ring-foreground/10">
          {canEdit ? "Nothing saved yet. Press Refresh ranking to load all kingdoms." : "Nothing saved yet. An admin who can change transfers has to refresh first."}
        </p>
      ) : (
        <>
          {ours && (
            <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              {KINGDOM_METRICS.map((metric) => (
                <div key={metric} className="rounded-xl bg-card p-3 tabular-nums ring-1 ring-foreground/10">
                  <dt className="text-xs text-muted-foreground">
                    {KINGDOM_ID} · {METRICS[metric].label}
                  </dt>
                  <dd>
                    <p className="text-2xl font-bold">{ours[metric] === null ? "Not saved" : formatValue(ours[metric])}</p>
                    <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
                      <Position now={ours} before={kingdomOf(before, KINGDOM_ID)} metric={metric} />
                      <Change now={ours} before={kingdomOf(before, KINGDOM_ID)} metric={metric} />
                    </p>
                  </dd>
                </div>
              ))}
            </dl>
          )}

          <section aria-label="Ranking" className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
            <div className="flex flex-col gap-3 border-b p-3 sm:flex-row sm:flex-wrap sm:items-end">
              <SnapshotPicker label="Show" value={shown.id} snapshots={snapshots} onChange={setShownId} />
              {before && <SnapshotPicker label="Compare with" value={before.id} snapshots={older} onChange={setBeforeId} />}
              <div className="relative sm:ml-auto sm:w-56">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  aria-label="Find a kingdom"
                  placeholder="Find a kingdom"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-9 pl-8"
                />
              </div>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="sticky left-0 z-10 bg-card pl-3">Kingdom</TableHead>
                  {KINGDOM_METRICS.map((metric) => {
                    const on = sort.metric === metric;
                    return (
                      <TableHead
                        key={metric}
                        title={METRICS[metric].hint}
                        aria-sort={on ? (sort.reversed ? "ascending" : "descending") : undefined}
                        className="p-0"
                      >
                        <button
                          type="button"
                          onClick={() => setSort({ metric, reversed: on && !sort.reversed })}
                          className={cn(
                            "flex h-10 w-full items-center justify-end gap-1 px-3 outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
                            on && "text-primary",
                          )}
                        >
                          {METRICS[metric].label}
                          {on && (sort.reversed ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" />)}
                        </button>
                      </TableHead>
                    );
                  })}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((k) => {
                  const us = k.kid === KINGDOM_ID;
                  return (
                    <TableRow key={k.kid} className={cn(us && "bg-accent hover:bg-accent")}>
                      <TableCell className={cn("sticky left-0 z-10 pl-3", us ? "bg-accent" : "bg-card")}>
                        <span className="inline-block w-7 text-muted-foreground tabular-nums">{k.ranks[sort.metric] ?? "–"}</span>
                        <button
                          type="button"
                          onClick={() => setOpenKid(k.kid)}
                          aria-label={`History of kingdom ${k.kid}`}
                          className="rounded font-semibold tabular-nums underline decoration-muted-foreground/50 underline-offset-4 outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                          {k.kid}
                        </button>
                        <span className="ml-2 hidden text-muted-foreground sm:inline">{k.name}</span>
                      </TableCell>
                      {KINGDOM_METRICS.map((metric) => (
                        <TableCell key={metric} className="px-3">
                          <Score now={k} before={kingdomOf(before, k.kid)} metric={metric} />
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={KINGDOM_METRICS.length + 1} className="p-6 text-muted-foreground">
                      No kingdom in this group matches.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </section>
          <p className="max-w-prose text-xs text-muted-foreground">
            Migrant numbers are the scores of each kingdom&apos;s 20 or 100 strongest governors added up. The game picks Leading kingdoms by the top 20. Click a kingdom to see
            its history.
          </p>
        </>
      )}

      <Dialog open={openKid !== null} onOpenChange={(open) => !open && setOpenKid(null)}>
        <DialogContent className="max-w-3xl gap-4 p-4 sm:p-5">
          {openKid !== null && <KingdomHistory kid={openKid} snapshots={snapshots} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SnapshotPicker({
  label,
  value,
  snapshots,
  onChange,
}: {
  label: string;
  value: string;
  snapshots: Snapshot[];
  onChange: (id: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-lg border border-input bg-card px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {snapshots.map((s) => (
          <option key={s.id} value={s.id}>
            {formatTime(s.at)}
          </option>
        ))}
      </select>
    </label>
  );
}

// One kingdom in every saved refresh, newest first, each compared with the refresh before it.
function KingdomHistory({ kid, snapshots }: { kid: number; snapshots: Snapshot[] }) {
  const name = kingdomOf(snapshots[0], kid)?.name;
  return (
    <>
      <div className="flex flex-col gap-1">
        <DialogTitle>
          Kingdom {kid} {name}
        </DialogTitle>
        <DialogDescription>
          {snapshots.length === 1 ? "One refresh saved so far. Changes show from the second one." : `${snapshots.length} refreshes, each compared with the one before.`}
        </DialogDescription>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Refreshed</TableHead>
            {KINGDOM_METRICS.map((metric) => (
              <TableHead key={metric} className="text-right">
                {METRICS[metric].label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {snapshots.map((s, i) => {
            const now = kingdomOf(s, kid);
            return (
              now && (
                <TableRow key={s.id}>
                  <TableCell>{formatTime(s.at)}</TableCell>
                  {KINGDOM_METRICS.map((metric) => (
                    <TableCell key={metric}>
                      <Score now={now} before={kingdomOf(snapshots[i + 1], kid)} metric={metric} />
                    </TableCell>
                  ))}
                </TableRow>
              )
            );
          })}
        </TableBody>
      </Table>
    </>
  );
}
