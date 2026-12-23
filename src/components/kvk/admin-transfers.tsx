"use client";

import { api } from "@convex/_generated/api";
import type { Doc } from "@convex/_generated/dataModel";
import {
  HIGH_POWER,
  TRANSFER_STATUSES,
  inviteOf,
  invitesUsed,
  type TransferInvite,
  type TransferStatus,
} from "@convex/lib/transfer";
import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { AlertTriangle, ArrowLeft, Castle, Check, Copy, Globe, Hash, Link2, Pencil, Plus, RefreshCw, Search, Star, Trash2, UserPlus, X, type LucideIcon } from "lucide-react";
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { copyText, errorMessage } from "@/lib/client";
import { ALLIANCES, KINGDOM_ID, tcLabel } from "@/lib/kvk";
import { cn } from "@/lib/utils";
import { useAdmin } from "./admin-frame";
import { AllianceTag } from "./alliance-tag";
import { ShareLinksDialog } from "./admin-transfer-links";
import { ConfirmButton } from "./confirm-button";
import { PasswordExpired } from "./password-expired";

type Row = Doc<"transfers">;
type Settings = { powerCap: number; normalSlots: number; specialSlots: number };

const STATUS: Record<TransferStatus, { label: string; tone: string }> = {
  interested: { label: "Interested", tone: "bg-sky-500/15 text-sky-300 border-sky-500/30" },
  approved: { label: "Approved", tone: "bg-violet-500/15 text-violet-300 border-violet-500/30" },
  invited: { label: "Invite sent", tone: "bg-warning/15 text-warning border-warning/30" },
  transferred: { label: "Transferred", tone: "bg-success/15 text-success border-success/30" },
  rejected: { label: "Rejected", tone: "bg-destructive/15 text-destructive border-destructive/30" },
};

const UNIQUE_ALLIANCES = [...new Set(ALLIANCES)];

// Power, as a badge when it's above HIGH_POWER (195M).
function PowerValue({ power, className }: { power: number | undefined; className?: string }) {
  if ((power ?? 0) > HIGH_POWER)
    return (
      <span
        className="inline-flex items-center rounded-md border border-violet-400/40 bg-violet-500/20 px-1.5 py-0.5 font-mono font-semibold text-violet-200 tabular-nums"
        title="Over 195M power"
      >
        {formatPower(power)}
      </span>
    );
  return <span className={className}>{formatPower(power)}</span>;
}

export const formatPower = (n: number | undefined) => {
  if (!n || n <= 0) return "—";
  const m = n / 1_000_000;
  if (m >= 1000) return `${(m / 1000).toFixed(2)}B`;
  return m >= 100 ? `${Math.round(m)}M` : `${m.toFixed(1)}M`;
};

// "120M", "1.2b", "350k" or a plain number. Undefined when empty, NaN when it can't be read.
export function parsePower(raw: string): number | undefined {
  const s = raw.trim().toLowerCase().replace(/[,\s_]/g, "");
  if (!s) return undefined;
  const m = /^(\d+(?:\.\d+)?)([kmb]?)$/.exec(s);
  if (!m) return NaN;
  const mult = { "": 1, k: 1e3, m: 1e6, b: 1e9 }[m[2] as "" | "k" | "m" | "b"];
  return Math.round(Number(m[1]) * mult);
}

export function AdminTransfersPage() {
  const { password, logout } = useAdmin();
  const data = useQuery(api.kvk.transfers.board, { password });
  if (data === undefined) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (data === null) return <PasswordExpired onLogout={logout} />;
  return <TransferBoard password={password} canEdit={data.canEdit} settings={data.settings} players={data.players} />;
}

function TransferBoard({
  password,
  canEdit,
  settings,
  players,
}: {
  password: string;
  canEdit: boolean;
  settings: Settings;
  players: Row[];
}) {
  const update = useMutation(api.kvk.transfers.update);
  const remove = useMutation(api.kvk.transfers.remove);
  const refresh = useAction(api.kvk.transfers.refresh);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<TransferStatus | "all">("all");
  const [editing, setEditing] = useState<Row | null>(null);
  const [adding, setAdding] = useState(false);
  const [sharing, setSharing] = useState(false);
  // Labels of share links, to show which link brought a player.
  const links = useQuery(api.kvk.transferLinks.list, { password });
  const linkLabel = useMemo(() => new Map((links ?? []).map((l) => [l._id as string, l.label || `#${l.kingdom}`])), [links]);
  const refreshMany = useAction(api.kvk.transfers.refreshMany);
  // The row being updated from the game, or "all" while every player is.
  const [refreshing, setRefreshing] = useState<string | null>(null);

  const used = invitesUsed(players, settings.powerCap);
  const counts = useMemo(() => {
    const c = Object.fromEntries(TRANSFER_STATUSES.map((s) => [s, 0])) as Record<TransferStatus, number>;
    for (const p of players) c[p.status]++;
    return c;
  }, [players]);

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return players
      .filter((p) => filter === "all" || p.status === filter)
      .filter((p) => {
        if (words.length === 0) return true;
        const hay = [p.name, p.gameId, p.fromAlliance, p.toAlliance, p.fromKingdom && `#${p.fromKingdom}`, p.fromKingdom, p.notes, p.contact]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .sort((a, b) => (b.power ?? 0) - (a.power ?? 0) || a.name.localeCompare(b.name));
  }, [players, filter, query]);

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    try {
      await fn();
      if (done) toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const refreshRow = async (p: Row) => {
    setRefreshing(p._id);
    try {
      const res = await refresh({ password, id: p._id });
      if (res.status === "ok") toast.success(`${res.name ?? p.name} updated from the game.`);
      else
        toast.error(
          {
            not_found: "No player with this ID in the game.",
            pending: "The game is still looking this player up. Try again in a few seconds.",
            error: "Couldn't reach the game right now. Try again in a minute.",
          }[res.status],
        );
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRefreshing(null);
    }
  };

  // Updates every player on the list. The game allows about 60 players a minute, so a long list waits in
  // between. Oldest data first, so pressing it again after a stop carries on.
  const refreshAll = async () => {
    setRefreshing("all");
    let left = [...players].sort((a, b) => (a.fetchedAt ?? 0) - (b.fetchedAt ?? 0)).map((p) => p.gameId);
    const all = left.length;
    const total = { updated: 0, notFound: 0, pending: 0 };
    const id = toast.loading(`Updating ${all} ${all === 1 ? "player" : "players"} from the game…`);
    try {
      let waits = 0;
      while (left.length > 0) {
        const res = await refreshMany({ password, gameIds: left });
        left = left.slice(res.checked);
        total.updated += res.updated;
        total.notFound += res.notFound;
        total.pending += res.pending;
        const progress = `${all - left.length} of ${all} players checked.`;
        if (res.wait === 0) {
          waits = 0;
          if (left.length > 0) toast.loading(progress, { id });
          continue;
        }
        if (++waits > 3) throw new ConvexError("The game's lookup limit is in use. Try again in a few minutes.");
        toast.loading(progress, { id, description: "Waiting for the game's one-minute limit. Keep this page open." });
        await new Promise((resolve) => setTimeout(resolve, res.wait * 1000));
        toast.loading(progress, { id, description: undefined });
      }
      const missed = [
        total.notFound && `${total.notFound} not found in the game`,
        total.pending && `${total.pending} still loading, press Refresh stats again in a minute`,
      ].filter(Boolean);
      const message = `${total.updated} ${total.updated === 1 ? "player" : "players"} updated from the game.`;
      if (missed.length) toast.warning(message, { id, description: `${missed.join(" · ")}.` });
      else toast.success(message, { id, description: undefined });
    } catch (err) {
      toast.error(errorMessage(err), { id, description: total.updated ? `${total.updated} players were updated before this.` : undefined });
    } finally {
      setRefreshing(null);
    }
  };

  // Migrant score is shown only when the game has it for someone on the list.
  const hasMigrant = players.some((p) => p.migrant);

  // Which share link brought the player, and whether they're already in our kingdom.
  const originNotes = (p: Row) => (
    <>
      {(p.linkId || p.submittedBy) && (
        <span className="flex items-center gap-1 text-xs text-muted-foreground" title="Sent through a share link">
          <Link2 className="size-3" />
          {(p.linkId && linkLabel.get(p.linkId)) ?? p.submittedBy ?? "Share link"}
        </span>
      )}
      {p.fromKingdom === KINGDOM_ID && p.status !== "transferred" && <span className="text-xs text-success">Now in our kingdom</span>}
    </>
  );

  const rowActions = (p: Row) =>
    canEdit && (
      <div className="flex justify-end gap-0.5">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Update ${p.name} from the game`}
          title="Update power, kingdom and alliance from the game"
          disabled={refreshing !== null}
          onClick={() => void refreshRow(p)}
        >
          <RefreshCw className={cn(refreshing === p._id && "animate-spin")} />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
          <Pencil />
        </Button>
        <ConfirmButton
          size="icon-sm"
          variant="ghost"
          className="text-destructive"
          title={`Remove ${p.name}?`}
          description="They are taken off the transfer list."
          actionLabel="Remove"
          onConfirm={() => run(() => remove({ password, id: p._id }), `${p.name} removed.`)}
        >
          <Trash2 />
        </ConfirmButton>
      </div>
    );

  const pickers = (p: Row, className?: string) => {
    const overCap = settings.powerCap > 0 && (p.power ?? 0) > settings.powerCap;
    return {
      invite: (
        <InvitePicker
          value={p.invite ?? null}
          effective={inviteOf(p, settings.powerCap)}
          overCap={overCap}
          disabled={!canEdit}
          onChange={(next) => void run(() => update({ password, id: p._id, invite: next }))}
          className={className}
        />
      ),
      status: (
        <StatusPicker
          value={p.status}
          disabled={!canEdit}
          onChange={(status) => void run(() => update({ password, id: p._id, status }))}
          className={className}
        />
      ),
    };
  };

  return (
    <div className="flex flex-col gap-4">
      <LimitCards password={password} canEdit={canEdit} settings={settings} used={used} counts={counts} total={players.length} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-auto sm:max-w-xs sm:min-w-52 sm:flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, ID, kingdom, notes"
            className="pl-8"
          />
        </div>
        <div className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>*]:shrink-0">
          <FilterChip on={filter === "all"} onClick={() => setFilter("all")} label="All" count={players.length} />
          {TRANSFER_STATUSES.map((s) => (
            <FilterChip key={s} on={filter === s} onClick={() => setFilter(s)} label={STATUS[s].label} count={counts[s]} />
          ))}
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto [&>*]:flex-1 sm:[&>*]:flex-none">
          {canEdit && players.length > 0 && (
            <Button
              variant="outline"
              title="Update everyone's power, TC level, Mystic, kingdom and alliance from the game"
              disabled={refreshing !== null}
              onClick={() => void refreshAll()}
            >
              <RefreshCw className={cn(refreshing === "all" && "animate-spin")} />
              {refreshing === "all" ? "Refreshing…" : "Refresh stats"}
            </Button>
          )}
          <Button variant="outline" onClick={() => setSharing(true)}>
            <Link2 />
            Share links
          </Button>
          {canEdit && (
            <Button onClick={() => setAdding(true)}>
              <UserPlus />
              Add player
            </Button>
          )}
        </div>
      </div>

      {players.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No players yet. {canEdit ? "Press Add player and enter their game ID." : "Admins who can edit transfers can add them."}
          </CardContent>
        </Card>
      ) : (
        <>
        <div className="flex flex-col gap-2 md:hidden">
          {shown.map((p) => {
            const overCap = settings.powerCap > 0 && (p.power ?? 0) > settings.powerCap;
            const { invite, status } = pickers(p, "w-full");
            const notes = [p.contact, p.notes].filter(Boolean).join(" · ");
            return (
              <Card key={p._id} size="sm" className="gap-0 py-0">
                <div className="flex flex-col gap-2.5 p-3">
                  <div className="flex items-start gap-2">
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate font-medium">{p.name}</span>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <button
                          type="button"
                          onClick={() => void copyText(p.gameId, "ID copied")}
                          className="flex items-center gap-1 font-mono hover:text-foreground"
                        >
                          {p.gameId}
                          <Copy className="size-3" />
                        </button>
                        <span className="flex items-center gap-1.5">
                          <span className="font-mono text-foreground/80">{p.fromKingdom ? `#${p.fromKingdom}` : "—"}</span>
                          {p.fromAlliance && <AllianceTag alliance={p.fromAlliance} />}
                        </span>
                      </span>
                      {originNotes(p)}
                    </div>
                    <div className="-mt-1 -mr-1 shrink-0">{rowActions(p)}</div>
                  </div>
                  <dl className="grid grid-cols-[auto_1fr_1fr_auto] gap-3 rounded-lg bg-muted/40 px-2.5 py-2 text-xs [&_dd>span]:items-start">
                    <div className="flex flex-col gap-1">
                      <dt className="text-muted-foreground">Power</dt>
                      <dd className="flex flex-col items-start gap-0.5 font-mono text-sm tabular-nums">
                        <PowerValue power={p.power} className={cn(overCap && "text-warning")} />
                        <span className="text-[11px] text-muted-foreground">{p.tcLevel ? tcLabel(p.tcLevel) : "—"}</span>
                      </dd>
                    </div>
                    <div className="flex flex-col gap-1">
                      <dt className="text-muted-foreground">Mystic</dt>
                      <dd>
                        <RankedScore score={p.mystic} rank={p.mysticRank} format={formatScore} />
                      </dd>
                    </div>
                    <div className="flex flex-col gap-1">
                      <dt className="text-muted-foreground">Migrant</dt>
                      <dd>
                        <RankedScore score={p.migrant} rank={p.migrantRank} format={formatCompact} />
                      </dd>
                    </div>
                    <div className="flex flex-col gap-1">
                      <dt className="text-muted-foreground">Joins</dt>
                      <dd>{p.toAlliance ? <AllianceTag alliance={p.toAlliance} /> : <span className="text-muted-foreground">—</span>}</dd>
                    </div>
                  </dl>
                  {notes && <p className="text-xs text-muted-foreground">{notes}</p>}
                  <div className="grid grid-cols-2 gap-2">
                    {status}
                    {invite}
                  </div>
                </div>
              </Card>
            );
          })}
          {shown.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">Nobody matches.</p>}
        </div>
        <Card className="hidden py-0 md:flex">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Player</TableHead>
                <TableHead>From</TableHead>
                <TableHead className="text-right">Power</TableHead>
                <TableHead>Level</TableHead>
                <TableHead className="text-right">Mystic Trial</TableHead>
                {hasMigrant && <TableHead className="text-right">Migrant</TableHead>}
                <TableHead>Joins</TableHead>
                <TableHead>Invite</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Notes</TableHead>
                <TableHead className="w-px" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((p) => {
                const overCap = settings.powerCap > 0 && (p.power ?? 0) > settings.powerCap;
                return (
                  <TableRow key={p._id}>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium">{p.name}</span>
                        <button
                          type="button"
                          onClick={() => void copyText(p.gameId, "ID copied")}
                          className="flex items-center gap-1 self-start font-mono text-xs text-muted-foreground hover:text-foreground"
                        >
                          {p.gameId}
                          <Copy className="size-3" />
                        </button>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-sm">{p.fromKingdom ? `#${p.fromKingdom}` : "—"}</span>
                        {p.fromAlliance && <AllianceTag alliance={p.fromAlliance} />}
                      </div>
                      {originNotes(p)}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      <PowerValue power={p.power} className={cn(overCap && "text-warning")} />
                    </TableCell>
                    <TableCell className="font-mono text-xs">{p.tcLevel ? tcLabel(p.tcLevel) : "—"}</TableCell>
                    <TableCell className="text-right">
                      <RankedScore score={p.mystic} rank={p.mysticRank} format={formatScore} />
                    </TableCell>
                    {hasMigrant && (
                      <TableCell className="text-right">
                        <RankedScore score={p.migrant} rank={p.migrantRank} format={formatCompact} />
                      </TableCell>
                    )}
                    <TableCell>{p.toAlliance ? <AllianceTag alliance={p.toAlliance} /> : <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell>{pickers(p).invite}</TableCell>
                    <TableCell>{pickers(p).status}</TableCell>
                    <TableCell className="max-w-56">
                      <p className="truncate text-xs text-muted-foreground" title={[p.contact, p.notes].filter(Boolean).join(" · ")}>
                        {[p.contact, p.notes].filter(Boolean).join(" · ") || "—"}
                      </p>
                    </TableCell>
                    <TableCell>{rowActions(p)}</TableCell>
                  </TableRow>
                );
              })}
              {shown.length === 0 && (
                <TableRow>
                  <TableCell colSpan={hasMigrant ? 11 : 10} className="py-8 text-center text-sm text-muted-foreground">
                    Nobody matches.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Card>
        </>
      )}

      {canEdit && (
        <>
          <PlayerDialog
            password={password}
            row={editing}
            powerCap={settings.powerCap}
            onClose={() => setEditing(null)}
          />
          <AddWizard
            password={password}
            open={adding}
            powerCap={settings.powerCap}
            listed={players}
            onClose={() => setAdding(false)}
          />
        </>
      )}
      <ShareLinksDialog password={password} canEdit={canEdit} open={sharing} onClose={() => setSharing(false)} />
    </div>
  );
}

function FilterChip({ on, onClick, label, count }: { on: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm",
        on ? "border-primary/50 bg-primary/15 text-foreground" : "text-muted-foreground hover:bg-white/5 hover:text-foreground",
      )}
    >
      {label}
      <span className="font-mono text-[11px] text-muted-foreground">{count}</span>
    </button>
  );
}

// ---- Power cap and invite counters ----

function LimitCards({
  password,
  canEdit,
  settings,
  used,
  counts,
  total,
}: {
  password: string;
  canEdit: boolean;
  settings: Settings;
  used: { normal: number; special: number };
  counts: Record<TransferStatus, number>;
  total: number;
}) {
  const save = useMutation(api.kvk.transfers.saveSettings);
  const saveField = async (change: Partial<Settings>) => {
    try {
      await save({ password, ...change });
      toast.success("Saved.");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <StatCard label="Power cap" hint="Players above it need a special invite.">
        <EditableValue
          value={settings.powerCap}
          display={settings.powerCap > 0 ? formatPower(settings.powerCap) : "Not set"}
          disabled={!canEdit}
          parse={parsePower}
          placeholder="e.g. 150M"
          onSave={(powerCap) => saveField({ powerCap })}
        />
      </StatCard>
      <StatCard label="Normal invites" hint="Approved, invited and transferred players under the cap.">
        <div className="flex items-baseline gap-1">
          <span className={cn("text-2xl font-semibold tabular-nums", used.normal > settings.normalSlots && "text-destructive")}>
            {used.normal}
          </span>
          <span className="text-muted-foreground">/</span>
          <EditableValue
            value={settings.normalSlots}
            display={String(settings.normalSlots)}
            disabled={!canEdit}
            parse={(s) => (s.trim() ? Number(s) : undefined)}
            onSave={(normalSlots) => saveField({ normalSlots })}
            small
          />
        </div>
      </StatCard>
      <StatCard label="Special invites" hint="For players over the power cap. The King gets 1 a month, up to 3.">
        <div className="flex items-baseline gap-1">
          <span className={cn("text-2xl font-semibold tabular-nums", used.special > settings.specialSlots && "text-destructive")}>
            {used.special}
          </span>
          <span className="text-muted-foreground">/</span>
          <EditableValue
            value={settings.specialSlots}
            display={String(settings.specialSlots)}
            disabled={!canEdit}
            parse={(s) => (s.trim() ? Number(s) : undefined)}
            onSave={(specialSlots) => saveField({ specialSlots })}
            small
          />
        </div>
      </StatCard>
      <StatCard label="Transferred" hint={`${counts.approved + counts.invited} more approved or invited, ${counts.interested} still deciding.`}>
        <div className="flex items-baseline gap-1">
          <span className="text-2xl font-semibold tabular-nums text-success">{counts.transferred}</span>
          <span className="text-muted-foreground">of {total} on the list</span>
        </div>
      </StatCard>
    </div>
  );
}

function StatCard({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-1">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
        {children}
        <p className="hidden text-xs text-muted-foreground sm:block">{hint}</p>
      </CardContent>
    </Card>
  );
}

// A number shown big; click it to type a new one.
function EditableValue({
  value,
  display,
  disabled,
  parse,
  placeholder,
  onSave,
  small,
}: {
  value: number;
  display: string;
  disabled: boolean;
  parse: (s: string) => number | undefined;
  placeholder?: string;
  onSave: (n: number) => Promise<void>;
  small?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const textClass = small ? "text-lg text-muted-foreground" : "text-2xl";

  if (draft === null)
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setDraft(value ? String(value) : "")}
        title={disabled ? undefined : "Click to change"}
        className={cn(
          "self-start rounded-md font-semibold tabular-nums",
          textClass,
          !disabled && "underline decoration-dotted decoration-muted-foreground/50 underline-offset-4 hover:text-primary",
        )}
      >
        {display}
      </button>
    );

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const n = parse(draft) ?? 0;
    if (!Number.isFinite(n) || n < 0) return toast.error("Enter a number, like 150M.");
    if (n !== value) await onSave(n);
    setDraft(null);
  };

  return (
    <form onSubmit={submit} className="flex items-center gap-1.5">
      <Input
        autoFocus
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setDraft(null)}
        onBlur={() => void submit()}
        className={cn("h-8", small ? "w-16" : "w-32")}
      />
    </form>
  );
}

// ---- Row pickers ----

function StatusPicker({
  value,
  disabled,
  onChange,
  className,
}: {
  value: TransferStatus;
  disabled: boolean;
  onChange: (s: TransferStatus) => void;
  className?: string;
}) {
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(v) => {
        if (v && v !== value) onChange(v as TransferStatus);
      }}
    >
      <SelectTrigger size="sm" aria-label="Status" className={cn("w-32 border", STATUS[value].tone, className)}>
        {STATUS[value].label}
      </SelectTrigger>
      <SelectContent>
        {TRANSFER_STATUSES.map((s) => (
          <SelectItem key={s} value={s}>
            <span className={cn("size-2 rounded-full", STATUS[s].tone.split(" ")[0])} />
            {STATUS[s].label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const AUTO = "auto";

function InvitePicker({
  value,
  effective,
  overCap,
  disabled,
  onChange,
  className,
}: {
  value: TransferInvite | null;
  effective: TransferInvite;
  overCap: boolean;
  disabled: boolean;
  onChange: (v: TransferInvite | null) => void;
  className?: string;
}) {
  // Set to normal by hand while over the cap: the game won't let them in without a special invite.
  const mismatch = overCap && effective === "normal";
  return (
    <Select
      value={value ?? AUTO}
      disabled={disabled}
      onValueChange={(v) => {
        if (!v) return;
        const next = v === AUTO ? null : (v as TransferInvite);
        if (next !== value) onChange(next);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label="Invite"
        className={cn("w-auto min-w-28", effective === "special" && "border-amber-400/40 bg-amber-400/10 text-amber-300", className)}
        title={value ? "Set by hand" : "From the power cap"}
      >
        <span className="flex items-center gap-1">
          {effective === "special" && <Star className="size-3.5" />}
          {mismatch && <AlertTriangle className="size-3.5 text-warning" />}
          {effective === "special" ? "Special" : "Normal"}
          {!value && <span className="text-[10px] text-muted-foreground">auto</span>}
        </span>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={AUTO}>Auto (from power cap)</SelectItem>
        <SelectItem value="normal">Normal</SelectItem>
        <SelectItem value="special">Special</SelectItem>
      </SelectContent>
    </Select>
  );
}

// ---- Add and edit ----

type Form = {
  gameId: string;
  name: string;
  fromKingdom: string;
  fromAlliance: string;
  power: string;
  tcLevel: string;
  toAlliance: string;
  contact: string;
  notes: string;
};

const EMPTY_FORM: Form = { gameId: "", name: "", fromKingdom: "", fromAlliance: "", power: "", tcLevel: "", toAlliance: "", contact: "", notes: "" };
const NONE = "none";

const formOf = (r: Row): Form => ({
  gameId: r.gameId,
  name: r.name,
  fromKingdom: r.fromKingdom ? String(r.fromKingdom) : "",
  fromAlliance: r.fromAlliance ?? "",
  power: r.power ? String(r.power) : "",
  tcLevel: r.tcLevel ? String(r.tcLevel) : "",
  toAlliance: r.toAlliance ?? "",
  contact: r.contact ?? "",
  notes: r.notes ?? "",
});

function PlayerDialog({
  password,
  row,
  powerCap,
  onClose,
}: {
  password: string;
  row: Row | null;
  powerCap: number;
  onClose: () => void;
}) {
  const update = useMutation(api.kvk.transfers.update);
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [openedFor, setOpenedFor] = useState<Row | null>(null);
  if (row !== openedFor) {
    setOpenedFor(row);
    if (row) setForm(formOf(row));
  }
  const set = (key: keyof Form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const power = parsePower(form.power);
  const overCap = powerCap > 0 && (power ?? 0) > powerCap;
  const kingdom = form.fromKingdom.trim() ? Number(form.fromKingdom) : undefined;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (power !== undefined && !Number.isFinite(power)) return toast.error("Power should look like 120M, 1.2B or 120000000.");
    const details = {
      name: form.name,
      fromKingdom: kingdom,
      fromAlliance: form.fromAlliance,
      power,
      tcLevel: form.tcLevel.trim() ? Number(form.tcLevel) : undefined,
      toAlliance: form.toAlliance,
      contact: form.contact,
      notes: form.notes,
    };
    setBusy(true);
    try {
      if (row) await update({ password, id: row._id, ...details });
      toast.success("Saved.");
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={row !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-lg gap-4 overflow-y-auto p-5">
        <div className="flex flex-col gap-1">
          <DialogTitle>Edit {row?.name}</DialogTitle>
          <DialogDescription>Change their details. Use the refresh button in the list to update them from the game.</DialogDescription>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <p className="font-mono text-xs text-muted-foreground">Game ID {form.gameId}</p>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" id="t-name">
              <Input id="t-name" value={form.name} maxLength={40} onChange={(e) => set("name")(e.target.value)} />
            </Field>
            <Field label="Kingdom (server)" id="t-kingdom">
              <Input
                id="t-kingdom"
                inputMode="numeric"
                value={form.fromKingdom}
                placeholder="e.g. 1450"
                onChange={(e) => set("fromKingdom")(e.target.value.replace(/\D/g, ""))}
              />
            </Field>
            <Field label="Alliance there" id="t-from-alliance">
              <Input id="t-from-alliance" value={form.fromAlliance} maxLength={10} onChange={(e) => set("fromAlliance")(e.target.value)} />
            </Field>
            <Field label="Power" id="t-power" hint={power && Number.isFinite(power) ? formatPower(power) : undefined}>
              <Input id="t-power" value={form.power} placeholder="e.g. 120M" onChange={(e) => set("power")(e.target.value)} />
            </Field>
            <Field
              label="TC level"
              id="t-tc"
              hint={form.tcLevel.trim() && Number(form.tcLevel) > 0 ? tcLabel(Number(form.tcLevel)) : undefined}
            >
              <Input
                id="t-tc"
                inputMode="numeric"
                value={form.tcLevel}
                placeholder="e.g. 35"
                onChange={(e) => set("tcLevel")(e.target.value.replace(/\D/g, ""))}
              />
            </Field>
            <Field label="Joins alliance" id="t-to">
              <Select value={form.toAlliance || NONE} onValueChange={(v) => v && set("toAlliance")(v === NONE ? "" : v)}>
                <SelectTrigger id="t-to" className="w-full">
                  {form.toAlliance ? <AllianceTag alliance={form.toAlliance} /> : <span className="text-muted-foreground">Not decided</span>}
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not decided</SelectItem>
                  {UNIQUE_ALLIANCES.map((a) => (
                    <SelectItem key={a} value={a}>
                      <AllianceTag alliance={a} />
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          {kingdom === KINGDOM_ID && (
            <p className="text-sm text-success">This player is already in kingdom {KINGDOM_ID}.</p>
          )}
          {overCap && (
            <p className="flex items-center gap-1.5 text-sm text-amber-300">
              <Star className="size-4" />
              Over the power cap ({formatPower(powerCap)}): needs a special invite.
            </p>
          )}

          <Field label="Contact" id="t-contact">
            <Input
              id="t-contact"
              value={form.contact}
              maxLength={100}
              placeholder="Discord name, who talked to them…"
              onChange={(e) => set("contact")(e.target.value)}
            />
          </Field>
          <Field label="Notes" id="t-notes">
            <textarea
              id="t-notes"
              value={form.notes}
              maxLength={500}
              rows={3}
              placeholder="Anything to remember"
              onChange={(e) => set("notes")(e.target.value)}
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </Field>

          <div className="flex justify-end gap-2">
            <DialogClose render={<Button type="button" variant="ghost" />}>Cancel</DialogClose>
            <Button type="submit" disabled={busy || !form.name.trim()}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, id, hint, children }: { label: string; id: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="flex items-baseline justify-between">
        {label}
        {hint && <span className="font-mono text-xs font-normal text-muted-foreground">{hint}</span>}
      </Label>
      {children}
    </div>
  );
}

// A score with the player's rank in their own kingdom under it, or a dash when the game has none.
function RankedScore({ score, rank, format }: { score?: number; rank?: number; format: (n: number) => string }) {
  if (!score) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-col items-end leading-tight">
      <span className="font-mono text-sm tabular-nums">{format(score)}</span>
      {rank ? <span className="text-[11px] text-muted-foreground">#{rank} in kingdom</span> : null}
    </span>
  );
}
const formatScore = (n: number) => n.toLocaleString("en-US");
// Migrant scores run from thousands to millions: 732K, 1.4M.
const formatCompact = (n: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);

// ---- Add players: by game ID, from an alliance, or from a kingdom ----

type Candidate = FunctionReturnType<typeof api.kvk.transfers.alliancePlayers>[number];
type AllianceOption = FunctionReturnType<typeof api.kvk.transfers.kingdomAlliances>[number];
type Mode = "ids" | "alliance" | "kingdom";
type Step = "mode" | "source" | "pick";

const MODES: { key: Mode; icon: LucideIcon; title: string; text: string }[] = [
  { key: "ids", icon: Hash, title: "By game ID", text: "Paste one or more game IDs. Everything else comes from the game." },
  { key: "alliance", icon: Castle, title: "From an alliance", text: "Load an alliance in another kingdom and pick its members." },
  { key: "kingdom", icon: Globe, title: "From a kingdom", text: "Load the 100 strongest players of another kingdom and pick." },
];

const STEPS: { key: Step; label: string }[] = [
  { key: "mode", label: "How" },
  { key: "source", label: "Find" },
  { key: "pick", label: "Pick" },
];

// Game IDs typed or pasted in any form: "123, 456" or one per line.
const parseIds = (text: string) => [...new Set(text.match(/\d{3,15}/g) ?? [])];

// How long ago, from a time in seconds since epoch, measured from `now` (ms).
function ago(seconds: number | undefined, now: number) {
  if (!seconds) return "—";
  const mins = Math.max(0, (now - seconds * 1000) / 60_000);
  if (mins < 60) return "now";
  if (mins < 24 * 60) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / (24 * 60))}d ago`;
}

function AddWizard({
  password,
  open,
  powerCap,
  listed,
  onClose,
}: {
  password: string;
  open: boolean;
  powerCap: number;
  listed: Row[];
  onClose: () => void;
}) {
  const loadAlliances = useAction(api.kvk.transfers.kingdomAlliances);
  const loadAlliance = useAction(api.kvk.transfers.alliancePlayers);
  const loadKingdom = useAction(api.kvk.transfers.kingdomPlayers);
  const loadIds = useAction(api.kvk.transfers.playersByIds);
  const addMany = useMutation(api.kvk.transfers.addMany);

  const [step, setStep] = useState<Step>("mode");
  const [mode, setMode] = useState<Mode>("ids");
  const [idsText, setIdsText] = useState("");
  const [kid, setKid] = useState("");
  const [tag, setTag] = useState("");
  const [alliances, setAlliances] = useState<AllianceOption[] | null>(null);
  const [candidates, setCandidates] = useState<{ list: Candidate[]; title: string; loadedAt: number; missing: string[] } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [toAlliance, setToAlliance] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  // Shown inside the window: toasts would sit behind its backdrop.
  const [error, setError] = useState<string | null>(null);

  // Start over each time the window opens.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setStep("mode");
      setIdsText("");
      setKid("");
      setTag("");
      setAlliances(null);
      setCandidates(null);
      setPicked(new Set());
      setQuery("");
      setToAlliance("");
      setNotes("");
      setError(null);
    }
  }

  // Anything typed or loaded would be lost by closing, so closing asks first.
  const dirty = step !== "mode" && (idsText.trim() !== "" || kid !== "" || candidates !== null);
  const requestClose = () => {
    if (busy === "add") return;
    if (dirty) setConfirmClose(true);
    else onClose();
  };

  const listedIds = useMemo(() => new Set(listed.map((p) => p.gameId)), [listed]);
  const ids = parseIds(idsText);
  const kingdom = Number(kid);
  const kingdomOk = Number.isInteger(kingdom) && kingdom > 0 && kingdom !== KINGDOM_ID;

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const showPlayers = (list: Candidate[], title: string, missing: string[] = [], pickAll = false) => {
    const sorted = [...list].sort((a, b) => (b.power ?? 0) - (a.power ?? 0));
    setCandidates({ list: sorted, title, loadedAt: new Date().getTime(), missing });
    // Players typed in by ID were chosen already, so they start ticked.
    setPicked(new Set(pickAll ? sorted.filter((p) => !listedIds.has(p.gameId)).map((p) => p.gameId) : []));
    setQuery("");
    setStep("pick");
  };

  const fetchIds = () =>
    run("players", async () => {
      if (ids.length > 50) throw new Error("At most 50 game IDs at a time.");
      const res = await loadIds({ password, ids });
      if (res.players.length === 0)
        throw new Error(
          res.pending.length ? "The game is still looking these up. Try again in a few seconds." : "None of these IDs were found in the game.",
        );
      showPlayers(res.players, `${res.players.length} of ${ids.length} found`, [...res.notFound, ...res.pending], true);
    });

  const fetchAlliance = (t: string) =>
    run("players", async () => {
      const list = await loadAlliance({ password, kid: kingdom, tag: t });
      setTag(t);
      showPlayers(list, `Kingdom #${kingdom} · ${t} · ${list.length} members`);
    });

  const fetchKingdom = () =>
    run("players", async () => {
      const list = await loadKingdom({ password, kid: kingdom });
      showPlayers(list, `Kingdom #${kingdom} · top ${list.length} by power`);
    });

  const fetchAlliances = () =>
    run("alliances", async () => {
      setAlliances(await loadAlliances({ password, kid: kingdom }));
    });

  const shown = useMemo(() => {
    if (!candidates) return [];
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return candidates.list;
    return candidates.list.filter((p) => {
      const hay = `${p.name} ${p.gameId} ${p.alliance ?? ""}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [candidates, query]);

  const pickable = shown.filter((p) => !listedIds.has(p.gameId));
  const pickHasMigrant = (candidates?.list ?? []).some((p) => p.migrant);
  const allShownPicked = pickable.length > 0 && pickable.every((p) => picked.has(p.gameId));
  const pickedPower = (candidates?.list ?? []).filter((p) => picked.has(p.gameId)).reduce((sum, p) => sum + (p.power ?? 0), 0);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAll = () =>
    setPicked((prev) => {
      const next = new Set(prev);
      for (const p of pickable) {
        if (allShownPicked) next.delete(p.gameId);
        else next.add(p.gameId);
      }
      return next;
    });

  const submit = () =>
    run("add", async () => {
      const players = (candidates?.list ?? [])
        .filter((p) => picked.has(p.gameId))
        .map(({ gameId, name, alliance, power, tcLevel, kingdom, mystic, mysticRank, migrant, migrantRank }) => ({
          gameId,
          name,
          alliance,
          power,
          tcLevel,
          kingdom,
          mystic,
          mysticRank,
          migrant,
          migrantRank,
        }));
      const res = await addMany({
        password,
        fromKingdom: mode === "ids" ? undefined : kingdom,
        players,
        toAlliance,
        notes,
      });
      toast.success(
        `${res.added} player${res.added === 1 ? "" : "s"} added${res.skipped ? `, ${res.skipped} already on the list` : ""}.`,
      );
      onClose();
    });

  const back = () => {
    setError(null);
    setStep(step === "pick" ? "source" : "mode");
  };
  const stepIndex = STEPS.findIndex((s) => s.key === step);

  // The main button at the bottom right, for the step and way of adding.
  const primary =
    step === "source"
      ? mode === "ids"
        ? { label: ids.length ? `Look up ${ids.length} ID${ids.length === 1 ? "" : "s"}` : "Look up", disabled: ids.length === 0, onClick: fetchIds }
        : mode === "kingdom"
          ? { label: "Load top 100 players", disabled: !kingdomOk, onClick: fetchKingdom }
          : { label: "Load members", disabled: !kingdomOk || !tag, onClick: () => fetchAlliance(tag) }
      : step === "pick"
        ? { label: `Add ${picked.size} player${picked.size === 1 ? "" : "s"}`, disabled: picked.size === 0, onClick: submit }
        : null;

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && requestClose()}>
        <DialogContent className="h-[min(88dvh,780px)] max-w-4xl gap-0 overflow-hidden p-0">
          {/* Header: title and the three steps */}
          <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 border-b px-4 py-3 sm:px-5 sm:py-4">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <DialogTitle className="text-lg">Add players</DialogTitle>
              <DialogDescription>
                {step === "mode"
                  ? "Choose how you want to find them."
                  : step === "source"
                    ? MODES.find((m) => m.key === mode)?.title
                    : candidates?.title}
              </DialogDescription>
            </div>
            <ol className="order-last flex w-full items-center gap-2 sm:order-none sm:w-auto">
              {STEPS.map((s, i) => (
                <li key={s.key} className="flex items-center gap-2">
                  {i > 0 && <span className={cn("h-px w-4 sm:w-6", i <= stepIndex ? "bg-primary" : "bg-border")} />}
                  <span
                    className={cn(
                      "flex size-6 items-center justify-center rounded-full border text-xs font-semibold",
                      i < stepIndex && "border-primary bg-primary text-primary-foreground",
                      i === stepIndex && "border-primary text-primary",
                      i > stepIndex && "text-muted-foreground",
                    )}
                  >
                    {i < stepIndex ? <Check className="size-3.5" /> : i + 1}
                  </span>
                  <span className={cn("text-sm", i === stepIndex ? "font-medium" : "text-muted-foreground")}>{s.label}</span>
                </li>
              ))}
            </ol>
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={requestClose}>
              <X />
            </Button>
          </div>

          {/* Body */}
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5">
            {step === "mode" && (
              <div className="grid gap-3 sm:grid-cols-3">
                {MODES.map(({ key, icon: Icon, title, text }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setMode(key);
                      setAlliances(null);
                      setStep("source");
                    }}
                    className="group grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 rounded-xl border p-4 text-left outline-none transition-colors hover:border-primary/60 hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex sm:flex-col sm:items-start sm:gap-3 sm:p-5"
                  >
                    <span className="row-span-2 flex size-11 items-center justify-center rounded-xl bg-primary/15 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                      <Icon className="size-5" />
                    </span>
                    <span className="text-base font-semibold">{title}</span>
                    <span className="text-sm text-muted-foreground">{text}</span>
                  </button>
                ))}
              </div>
            )}

            {step === "source" && mode === "ids" && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="w-ids">Game IDs</Label>
                <textarea
                  id="w-ids"
                  autoFocus
                  value={idsText}
                  rows={6}
                  placeholder={"12345678\n23456789, 34567890"}
                  onChange={(e) => setIdsText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && ids.length && !busy) void fetchIds();
                  }}
                  className="w-full rounded-lg border border-input bg-transparent px-3 py-2 font-mono text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                />
                <p className={cn("text-xs", ids.length > 50 ? "text-destructive" : "text-muted-foreground")}>
                  {ids.length === 0
                    ? "One per line, or separated by spaces or commas. Up to 50 at a time."
                    : `${ids.length} ID${ids.length === 1 ? "" : "s"}${ids.length > 50 ? ": at most 50 at a time" : ""}`}
                </p>
              </div>
            )}

            {step === "source" && mode !== "ids" && (
              <div className="flex flex-col gap-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Kingdom number" id="w-kid">
                    <Input
                      id="w-kid"
                      autoFocus
                      inputMode="numeric"
                      value={kid}
                      placeholder="e.g. 1450"
                      onChange={(e) => {
                        setKid(e.target.value.replace(/\D/g, ""));
                        setAlliances(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter" || !kingdomOk || busy) return;
                        e.preventDefault();
                        if (mode === "kingdom") void fetchKingdom();
                        else if (tag) void fetchAlliance(tag);
                        else void fetchAlliances();
                      }}
                    />
                  </Field>
                  {mode === "alliance" && (
                    <Field label="Alliance tag" id="w-tag" hint="or pick one below">
                      <Input
                        id="w-tag"
                        value={tag}
                        maxLength={6}
                        placeholder="e.g. ABC"
                        onChange={(e) => setTag(e.target.value.trim())}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && kingdomOk && tag && !busy) {
                            e.preventDefault();
                            void fetchAlliance(tag);
                          }
                        }}
                      />
                    </Field>
                  )}
                </div>
                {kid && kingdom === KINGDOM_ID && <p className="text-sm text-warning">That is our own kingdom.</p>}

                {mode === "alliance" &&
                  (alliances === null ? (
                    <Button
                      variant="outline"
                      className="self-start"
                      disabled={!kingdomOk || busy !== null}
                      onClick={() => void fetchAlliances()}
                    >
                      <Castle />
                      {busy === "alliances" ? "Loading…" : "Show this kingdom's alliances"}
                    </Button>
                  ) : (
                    <div className="flex min-h-0 flex-col gap-1.5">
                      <p className="text-xs text-muted-foreground">
                        {alliances.length} strongest alliances in #{kingdom}. Click one to load its members.
                      </p>
                      <div className="overflow-hidden rounded-lg border">
                        {alliances.map((a, i) => (
                          <button
                            key={a.tag}
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void fetchAlliance(a.tag)}
                            className="flex w-full items-center gap-3 border-b px-3 py-2.5 text-left text-sm last:border-b-0 hover:bg-white/5 disabled:opacity-60"
                          >
                            <span className="w-6 text-right font-mono text-xs text-muted-foreground">{i + 1}</span>
                            <AllianceTag alliance={a.tag} />
                            <span className="min-w-0 flex-1 truncate">{a.name}</span>
                            <span className="hidden font-mono text-xs text-muted-foreground sm:inline">{a.members} members</span>
                            <span className="w-16 text-right font-mono text-xs tabular-nums">{formatPower(a.power)}</span>
                          </button>
                        ))}
                        {alliances.length === 0 && <p className="p-3 text-sm text-muted-foreground">No alliances found.</p>}
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {step === "pick" && candidates && (
              <>
                {candidates.missing.length > 0 && (
                  <p className="flex items-start gap-1.5 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                    Not found: <span className="font-mono">{candidates.missing.join(", ")}</span>
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-48 flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, ID or alliance" className="pl-8" />
                  </div>
                  <Button variant="outline" disabled={pickable.length === 0} onClick={toggleAll}>
                    {allShownPicked ? "Unselect shown" : `Select all shown (${pickable.length})`}
                  </Button>
                </div>

                <div className="min-h-40 flex-1 overflow-y-auto rounded-lg border">
                  <div className="sticky top-0 z-10 flex items-center gap-3 border-b bg-popover px-3 py-2 text-xs font-medium text-muted-foreground">
                    <span className="w-4" />
                    <span className="flex-1">Player</span>
                    {mode !== "alliance" && <span className="hidden w-14 md:block">Alliance</span>}
                    {mode === "ids" && <span className="hidden w-14 md:block">Kingdom</span>}
                    <span className="w-16 text-right">Power</span>
                    <span className="hidden w-12 md:block">Level</span>
                    <span className="hidden w-24 text-right md:block">Mystic Trial</span>
                    {pickHasMigrant && <span className="hidden w-24 text-right md:block">Migrant</span>}
                    {mode !== "kingdom" && <span className="hidden w-14 text-right md:block">Active</span>}
                  </div>
                  {shown.map((p) => {
                    const onList = listedIds.has(p.gameId);
                    const over = powerCap > 0 && (p.power ?? 0) > powerCap;
                    return (
                      <label
                        key={p.gameId}
                        className={cn(
                          "flex items-center gap-3 border-b px-3 py-2 text-sm last:border-b-0",
                          onList ? "opacity-50" : "cursor-pointer hover:bg-white/5",
                          picked.has(p.gameId) && "bg-primary/10",
                        )}
                      >
                        <input
                          type="checkbox"
                          className="size-4 accent-primary"
                          disabled={onList}
                          checked={picked.has(p.gameId)}
                          onChange={() => toggle(p.gameId)}
                        />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate font-medium">{p.name}</span>
                            {p.rank && <span className="text-[11px] text-muted-foreground">{p.rank}</span>}
                            {onList && <span className="rounded bg-muted px-1.5 text-[11px]">Already on the list</span>}
                          </span>
                          <span className="font-mono text-xs text-muted-foreground">{p.gameId}</span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground md:hidden">
                            {mode !== "alliance" && p.alliance && <AllianceTag alliance={p.alliance} />}
                            {mode === "ids" && p.kingdom ? <span className="font-mono">#{p.kingdom}</span> : null}
                            {p.tcLevel ? <span className="font-mono">{tcLabel(p.tcLevel)}</span> : null}
                            {p.mystic ? <span>Mystic {formatScore(p.mystic)}{p.mysticRank ? ` (#${p.mysticRank})` : ""}</span> : null}
                            {p.migrant ? <span>Migrant {formatCompact(p.migrant)}</span> : null}
                          </span>
                        </span>
                        {mode !== "alliance" && (
                          <span className="hidden w-14 md:block">{p.alliance ? <AllianceTag alliance={p.alliance} /> : <span className="text-muted-foreground">—</span>}</span>
                        )}
                        {mode === "ids" && <span className="hidden w-14 font-mono text-xs md:block">{p.kingdom ? `#${p.kingdom}` : "—"}</span>}
                        <span className={cn("flex w-16 items-center justify-end gap-1 font-mono text-sm tabular-nums", over && "text-amber-300")}>
                          {over && <Star className="size-3" />}
                          <PowerValue power={p.power} />
                        </span>
                        <span className="hidden w-12 font-mono text-xs md:block">{p.tcLevel ? tcLabel(p.tcLevel) : "—"}</span>
                        <span className="hidden w-24 justify-end md:flex">
                          <RankedScore score={p.mystic} rank={p.mysticRank} format={formatScore} />
                        </span>
                        {pickHasMigrant && (
                          <span className="hidden w-24 justify-end md:flex">
                            <RankedScore score={p.migrant} rank={p.migrantRank} format={formatCompact} />
                          </span>
                        )}
                        {mode !== "kingdom" && (
                          <span className="hidden w-14 text-right text-xs text-muted-foreground md:block">
                            {ago(p.lastActiveAt, candidates.loadedAt)}
                          </span>
                        )}
                      </label>
                    );
                  })}
                  {shown.length === 0 && <p className="p-3 text-sm text-muted-foreground">Nobody matches.</p>}
                </div>

                <div className="grid shrink-0 gap-3 sm:grid-cols-2">
                  <Field label="They will join" id="w-to">
                    <Select value={toAlliance || NONE} onValueChange={(v) => v && setToAlliance(v === NONE ? "" : v)}>
                      <SelectTrigger id="w-to" className="w-full">
                        {toAlliance ? <AllianceTag alliance={toAlliance} /> : <span className="text-muted-foreground">Not decided</span>}
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>Not decided</SelectItem>
                        {UNIQUE_ALLIANCES.map((a) => (
                          <SelectItem key={a} value={a}>
                            <AllianceTag alliance={a} />
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field label="Note for all of them" id="w-notes">
                    <Input id="w-notes" value={notes} maxLength={500} placeholder="e.g. came with their R4" onChange={(e) => setNotes(e.target.value)} />
                  </Field>
                </div>
              </>
            )}
          </div>

          {error && (
            <p role="alert" className="flex shrink-0 items-start gap-2 border-t border-destructive/30 bg-destructive/10 px-5 py-2.5 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <button type="button" aria-label="Hide message" onClick={() => setError(null)} className="opacity-70 hover:opacity-100">
                <X className="size-4" />
              </button>
            </p>
          )}

          {/* Footer: back, a short summary and the main button */}
          <div className="flex shrink-0 items-center gap-2 border-t bg-muted/20 px-3 py-3 sm:gap-3 sm:px-5">
            {step !== "mode" ? (
              <Button variant="ghost" onClick={back} disabled={busy !== null}>
                <ArrowLeft />
                Back
              </Button>
            ) : (
              <Button variant="ghost" onClick={requestClose}>
                Cancel
              </Button>
            )}
            <span className="min-w-0 flex-1 text-xs text-muted-foreground sm:text-sm">
              {step === "pick" && picked.size > 0 && `${picked.size} picked · ${formatPower(pickedPower)} power in total`}
            </span>
            {primary && (
              <Button disabled={primary.disabled || busy !== null} onClick={() => void primary.onClick()}>
                {step === "pick" ? <Plus /> : <Search />}
                {busy === "players" || busy === "add" ? (step === "pick" ? "Adding…" : "Loading…") : primary.label}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close without adding?</AlertDialogTitle>
            <AlertDialogDescription>
              {picked.size > 0
                ? `You picked ${picked.size} player${picked.size === 1 ? "" : "s"}. They won't be added.`
                : "What you typed and loaded will be lost."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep adding</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmClose(false);
                onClose();
              }}
            >
              Close
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
