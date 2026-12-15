"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { LINK_DEFAULT_PLAYERS, LINK_MAX_ALLIANCES, LINK_MAX_PLAYERS } from "@convex/lib/transfer";
import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { AlertTriangle, Castle, Check, Copy, ExternalLink, Link2, Plus, RefreshCw, Trash2, Trophy, Users } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { copyText, errorMessage } from "@/lib/client";
import { KINGDOM_ID } from "@/lib/kvk";
import { cn } from "@/lib/utils";
import { formatPower } from "./admin-transfers";
import { AllianceTag } from "./alliance-tag";
import { ConfirmButton } from "./confirm-button";

export type ShareLink = NonNullable<FunctionReturnType<typeof api.kvk.transferLinks.list>>[number];
type AllianceOption = FunctionReturnType<typeof api.kvk.transfers.kingdomAlliances>[number];
type Sources = { alliances: string[]; top: boolean };

export type LinkActions = {
  create: (link: { kingdom: number; label: string; limit: number; days?: number } & Sources) => Promise<string>;
  loadAlliances: (kingdom: number) => Promise<AllianceOption[]>;
  reloadMembers: (id: Id<"transferLinks">, sources: Sources) => Promise<number>;
  setActive: (id: Id<"transferLinks">, active: boolean) => Promise<unknown>;
  remove: (id: Id<"transferLinks">) => Promise<unknown>;
};

const DAYS = [
  { value: "0", label: "No end date" },
  { value: "1", label: "1 day" },
  { value: "3", label: "3 days" },
  { value: "7", label: "7 days" },
  { value: "14", label: "14 days" },
];

export const shareUrl = (token: string) => `${window.location.origin}/transfer/${token}`;

const sourceText = ({ alliances, top }: Sources) =>
  [alliances.join(", "), top ? "top 100 by power" : ""].filter(Boolean).join(" + ");

// The Share links window on the Transfer page.
export function ShareLinksDialog({ password, canEdit, open, onClose }: { password: string; canEdit: boolean; open: boolean; onClose: () => void }) {
  const links = useQuery(api.kvk.transferLinks.list, open ? { password } : "skip");
  const create = useAction(api.kvk.transferLinks.create);
  const reload = useAction(api.kvk.transferLinks.reloadMembers);
  const loadAlliances = useAction(api.kvk.transfers.kingdomAlliances);
  const update = useMutation(api.kvk.transferLinks.update);
  const remove = useMutation(api.kvk.transferLinks.remove);
  const actions: LinkActions = {
    create: (link) => create({ password, ...link }),
    loadAlliances: (kid) => loadAlliances({ password, kid }),
    reloadMembers: (id, sources) => reload({ password, id, ...sources }),
    setActive: (id, active) => update({ password, id, active }),
    remove: (id) => remove({ password, id }),
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[88dvh] max-w-3xl gap-0 overflow-hidden p-0">
        <LinksView links={links ?? null} canEdit={canEdit} actions={actions} />
      </DialogContent>
    </Dialog>
  );
}

export function LinksView({ links, canEdit, actions }: { links: ShareLink[] | null; canEdit: boolean; actions: LinkActions }) {
  const [now] = useState(() => new Date().getTime());
  const [editing, setEditing] = useState<Id<"transferLinks"> | null>(null);
  return (
    <>
      <div className="flex shrink-0 flex-col gap-1 border-b px-4 py-3 sm:px-5 sm:py-4">
        <DialogTitle className="text-lg">Share links</DialogTitle>
        <DialogDescription className="text-xs sm:text-sm">
          Make a link for one kingdom and send it to someone there, like their King or an R5. Pick which of their alliances to offer: we
          load the members from the game, and they search the names and add the players who want to move to us. Those arrive here as
          Interested for you to decide.
        </DialogDescription>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4 sm:p-5">
        {canEdit && <NewLink actions={actions} />}
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Links</h3>
          {links === null ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : links.length === 0 ? (
            <p className="text-sm text-muted-foreground">No links yet.</p>
          ) : (
            <ul className="overflow-hidden rounded-lg border">
              {links.map((l) => {
                const expired = l.expiresAt !== null && l.expiresAt <= now;
                const full = l.used >= l.limit;
                const state = !l.active ? "Closed" : expired ? "Expired" : full ? "Full" : "Open";
                const noMembers = l.memberCount === 0;
                return (
                  <li key={l._id} className="flex flex-col gap-3 border-b px-3 py-3 text-sm last:border-b-0">
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      <span className="flex min-w-0 basis-full flex-col gap-0.5 sm:basis-0 sm:flex-1">
                        <span className="flex items-center gap-2">
                          <span className="font-mono font-medium">#{l.kingdom}</span>
                          {l.label && <span className="truncate">{l.label}</span>}
                          <span
                            className={cn(
                              "rounded px-1.5 text-[11px]",
                              state === "Open" ? "bg-success/15 text-success" : "bg-muted text-muted-foreground",
                            )}
                          >
                            {state}
                          </span>
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {l.used} of {l.limit} players
                          {l.expiresAt !== null && ` · ${expired ? "ended" : "until"} ${new Date(l.expiresAt).toLocaleDateString()}`}
                        </span>
                        {expired || l.membersRemovedAt !== null ? (
                          <span className="text-xs text-muted-foreground">
                            {l.membersRemovedAt !== null
                              ? `Member list deleted ${new Date(l.membersRemovedAt).toLocaleDateString()}, when the link expired.`
                              : "Expired: its member list is deleted within 15 minutes."}
                          </span>
                        ) : noMembers ? (
                          <span className="flex items-center gap-1 text-xs text-warning">
                            <AlertTriangle className="size-3" />
                            No member list yet: they can&apos;t add anyone.
                            {canEdit && " Click Members to pick alliances."}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {l.memberCount} members from {sourceText(l)}
                            {l.membersAt !== null && ` · loaded ${new Date(l.membersAt).toLocaleDateString()}`}
                          </span>
                        )}
                      </span>
                      <Button variant="outline" size="sm" onClick={() => void copyText(shareUrl(l.token), "Link copied")}>
                        <Copy />
                        Copy link
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Open the link"
                        nativeButton={false}
                        render={<a href={shareUrl(l.token)} target="_blank" rel="noreferrer" />}
                      >
                        <ExternalLink />
                      </Button>
                      {canEdit && (
                        <>
                          {!expired && (
                            <Button
                              variant={noMembers ? "default" : "ghost"}
                              size="sm"
                              aria-expanded={editing === l._id}
                              onClick={() => setEditing(editing === l._id ? null : l._id)}
                            >
                              <Users />
                              Members
                            </Button>
                          )}
                          <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title="Closed links take no more players">
                            <Switch
                              checked={l.active}
                              onCheckedChange={(on) => void actions.setActive(l._id, on).catch((err) => toast.error(errorMessage(err)))}
                            />
                            Open
                          </label>
                          <ConfirmButton
                            variant="ghost"
                            size="icon-sm"
                            title="Delete this link?"
                            description={`The link for #${l.kingdom} stops working. The ${l.used} player${l.used === 1 ? "" : "s"} it brought stay on the list.`}
                            actionLabel="Delete link"
                            onConfirm={() => actions.remove(l._id)}
                          >
                            <Trash2 />
                          </ConfirmButton>
                        </>
                      )}
                    </div>
                    {editing === l._id && !expired && <EditMembers link={l} actions={actions} onDone={() => setEditing(null)} />}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      {error}
    </p>
  );
}

// Which alliances of a kingdom, and/or its top 100 players, a link offers.
function SourcePicker({
  kingdom,
  alliances,
  value,
  onChange,
}: {
  kingdom: number;
  alliances: AllianceOption[];
  value: Sources;
  onChange: (next: Sources) => void;
}) {
  const chosen = new Set(value.alliances);
  // Alliances picked before that are no longer in the top list still show, so they can be unticked.
  const extra = value.alliances.filter((t) => !alliances.some((a) => a.tag === t));
  const atMax = chosen.size >= LINK_MAX_ALLIANCES;
  const toggle = (tag: string) =>
    onChange({ ...value, alliances: chosen.has(tag) ? value.alliances.filter((t) => t !== tag) : [...value.alliances, tag] });
  const pickedMembers = alliances.filter((a) => chosen.has(a.tag)).reduce((sum, a) => sum + a.members, 0);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label>Players to offer</Label>
        <span className="text-xs text-muted-foreground">
          {chosen.size} of {LINK_MAX_ALLIANCES} alliances{pickedMembers > 0 && ` · about ${pickedMembers} members`}
        </span>
      </div>
      <div className="max-h-72 overflow-y-auto rounded-lg border">
        <Row checked={value.top} onClick={() => onChange({ ...value, top: !value.top })}>
          <Trophy className="size-4 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">
            Top 100 <span className="hidden sm:inline">players of #{kingdom}</span> by power
          </span>
          <span className="hidden text-xs text-muted-foreground sm:inline">any alliance</span>
        </Row>
        {[...extra.map((tag) => ({ tag, name: "", members: 0, power: 0 })), ...alliances].map((a, i) => (
          <Row key={a.tag} checked={chosen.has(a.tag)} disabled={!chosen.has(a.tag) && atMax} onClick={() => toggle(a.tag)}>
            <span className="hidden w-5 text-right font-mono text-xs text-muted-foreground sm:inline">{i < extra.length ? "" : i - extra.length + 1}</span>
            <AllianceTag alliance={a.tag} />
            <span className="min-w-0 flex-1 truncate">{a.name}</span>
            {a.members > 0 && <span className="hidden font-mono text-xs text-muted-foreground sm:inline">{a.members} members</span>}
            {a.power > 0 && <span className="w-14 text-right font-mono text-xs tabular-nums">{formatPower(a.power)}</span>}
          </Row>
        ))}
        {alliances.length === 0 && extra.length === 0 && <p className="p-3 text-sm text-muted-foreground">No alliances found in the game.</p>}
      </div>
    </div>
  );
}

function Row({ checked, disabled, onClick, children }: { checked: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-white/5 disabled:opacity-50",
        checked && "bg-primary/10",
      )}
    >
      <span
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded border",
          checked ? "border-primary bg-primary text-primary-foreground" : "border-input",
        )}
      >
        {checked && <Check className="size-3" />}
      </span>
      {children}
    </button>
  );
}

function NewLink({ actions }: { actions: LinkActions }) {
  const [kingdom, setKingdom] = useState("");
  const [alliances, setAlliances] = useState<AllianceOption[] | null>(null);
  const [sources, setSources] = useState<Sources>({ alliances: [], top: false });
  const [label, setLabel] = useState("");
  const [limit, setLimit] = useState(String(LINK_DEFAULT_PLAYERS));
  const [days, setDays] = useState("7");
  const [busy, setBusy] = useState<"alliances" | "make" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const kid = Number(kingdom);
  const kingdomOk = Number.isInteger(kid) && kid > 0 && kid !== KINGDOM_ID;
  const max = Number(limit);
  const ok =
    kingdomOk && alliances !== null && (sources.alliances.length > 0 || sources.top) && Number.isInteger(max) && max >= 1 && max <= LINK_MAX_PLAYERS;

  const showAlliances = async () => {
    setBusy("alliances");
    setError(null);
    try {
      setAlliances(await actions.loadAlliances(kid));
      setSources({ alliances: [], top: false });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("make");
    setError(null);
    try {
      const token = await actions.create({ kingdom: kid, label, limit: max, days: days === "0" ? undefined : Number(days), ...sources });
      await copyText(shareUrl(token), "Link made and copied. Paste it to them.");
      setKingdom("");
      setAlliances(null);
      setSources({ alliances: [], top: false });
      setLabel("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-xl border p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Link2 className="size-4" />
        New link
      </h3>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex w-32 flex-col gap-1.5">
          <Label htmlFor="l-kid">Kingdom</Label>
          <Input
            id="l-kid"
            inputMode="numeric"
            value={kingdom}
            placeholder="e.g. 1450"
            onChange={(e) => {
              setKingdom(e.target.value.replace(/\D/g, ""));
              setAlliances(null);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (kingdomOk && !busy) void showAlliances();
            }}
          />
        </div>
        {alliances === null && (
          <Button type="button" variant="outline" disabled={!kingdomOk || busy !== null} onClick={() => void showAlliances()}>
            <Castle />
            {busy === "alliances" ? "Loading…" : "Show alliances"}
          </Button>
        )}
        {kingdom && kid === KINGDOM_ID && <p className="pb-2 text-sm text-warning">That is our own kingdom.</p>}
      </div>

      {alliances !== null && (
        <>
          <SourcePicker kingdom={kid} alliances={alliances} value={sources} onChange={setSources} />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_7rem_9rem]">
            <div className="col-span-2 flex flex-col gap-1.5 sm:col-span-1">
              <Label htmlFor="l-label">Who it&apos;s for</Label>
              <Input id="l-label" value={label} maxLength={60} placeholder="e.g. their King, R5 John" onChange={(e) => setLabel(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="l-limit">Max players</Label>
              <Input id="l-limit" inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ""))} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="l-days">Open for</Label>
              <Select value={days} onValueChange={(v) => v && setDays(v)}>
                <SelectTrigger id="l-days" className="w-full">
                  {DAYS.find((d) => d.value === days)?.label}
                </SelectTrigger>
                <SelectContent>
                  {DAYS.map((d) => (
                    <SelectItem key={d.value} value={d.value}>
                      {d.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </>
      )}

      <ErrorLine error={error} />

      {alliances !== null && (
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            {busy === "make"
              ? "Loading the members from the game…"
              : days === "0"
                ? "Members are loaded from the game and kept until you delete the link."
                : "Members are loaded from the game. When the link expires, their saved data is deleted."}
          </p>
          <Button type="submit" disabled={!ok || busy !== null}>
            <Plus />
            {busy === "make" ? "Making…" : "Make link"}
          </Button>
        </div>
      )}
    </form>
  );
}

// Changes which alliances a link offers, or loads the same ones again for fresh power and names.
function EditMembers({ link, actions, onDone }: { link: ShareLink; actions: LinkActions; onDone: () => void }) {
  const [alliances, setAlliances] = useState<AllianceOption[] | null>(null);
  const [sources, setSources] = useState<Sources>({ alliances: link.alliances, top: link.top });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    actions.loadAlliances(link.kingdom).then(
      (list) => live && setAlliances(list),
      (err) => live && setError(errorMessage(err)),
    );
    return () => {
      live = false;
    };
    // Load once when the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link._id]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const count = await actions.reloadMembers(link._id, sources);
      toast.success(`${count} members loaded for #${link.kingdom}.`);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-3">
      {alliances === null ? (
        !error && <p className="text-sm text-muted-foreground">Loading the alliances of #{link.kingdom}…</p>
      ) : (
        <SourcePicker kingdom={link.kingdom} alliances={alliances} value={sources} onChange={setSources} />
      )}
      <ErrorLine error={error} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">Players already added stay. Loading again also updates power and names.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onDone}>
            Cancel
          </Button>
          <Button size="sm" disabled={busy || alliances === null || (sources.alliances.length === 0 && !sources.top)} onClick={() => void save()}>
            <RefreshCw className={cn(busy && "animate-spin")} />
            {busy ? "Loading…" : "Load members"}
          </Button>
        </div>
      </div>
    </div>
  );
}
