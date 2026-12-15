"use client";

import { api } from "@convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { AlertTriangle, Check, Info, Link2Off, Plus, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/client";
import { tcLabel } from "@/lib/kvk";
import { cn } from "@/lib/utils";
import { formatPower } from "./admin-transfers";
import { AllianceTag } from "./alliance-tag";

type OpenLink = Extract<FunctionReturnType<typeof api.kvk.transferLinks.open>, { state: "open" | "closed" | "expired" }>;

// Rows shown before a search narrows the list.
const SHOWN = 60;

export function TransferSharePage({ token }: { token: string }) {
  const link = useQuery(api.kvk.transferLinks.open, { token });

  if (link === undefined) return <p className="text-sm text-muted-foreground">Loading…</p>;

  if (link.state !== "open") {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <Link2Off className="size-8 text-muted-foreground" />
          <h1 className="text-lg font-semibold">
            {link.state === "missing" ? "This link doesn't work" : link.state === "expired" ? "This link has expired" : "This link is closed"}
          </h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            Ask the Kingdom 2323 admins for a new link if you still have players who want to transfer.
          </p>
        </CardContent>
      </Card>
    );
  }

  return <OpenPage token={token} link={link} />;
}

function OpenPage({ token, link }: { token: string; link: OpenLink }) {
  const add = useMutation(api.kvk.transferLinks.add);
  const withdraw = useMutation(api.kvk.transferLinks.withdraw);
  const [query, setQuery] = useState("");
  const [alliance, setAlliance] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const left = Math.max(0, link.limit - link.players.length);
  const alliances = useMemo(() => {
    const count = new Map<string, number>();
    for (const m of link.members) if (m.alliance) count.set(m.alliance, (count.get(m.alliance) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]);
  }, [link.members]);

  const matches = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return link.members.filter((m) => {
      if (alliance && m.alliance !== alliance) return false;
      const hay = `${m.name} ${m.gameId}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [link.members, query, alliance]);
  const shown = matches.slice(0, SHOWN);

  // Players added through this link that can still be taken back (no admin has acted on them yet).
  const removable = useMemo(() => new Set(link.players.filter((p) => p.canWithdraw).map((p) => p.gameId)), [link.players]);

  const addMember = async ({ gameId, name }: { gameId: string; name: string }) => {
    setBusy(gameId);
    setError(null);
    try {
      await add({ token, gameId });
      toast.success(`${name} added.`, { action: { label: "Undo", onClick: () => void removeMember({ gameId, name }) } });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const removeMember = async ({ gameId, name }: { gameId: string; name: string }) => {
    setBusy(gameId);
    setError(null);
    try {
      await withdraw({ token, gameId });
      toast.success(`${name} removed.`, { action: { label: "Add back", onClick: () => void addMember({ gameId, name }) } });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Kingdom transfer"
        title={`Moving to Kingdom ${link.ourKingdom}`}
        description={
          <>
            Welcome, <span className="font-medium text-foreground">Kingdom {link.kingdom}</span>! Search for the players who&apos;d like to
            join us and tap <span className="font-medium text-foreground">Add</span> next to their names. Our admins review every player
            and reach out with an invite.
          </>
        }
      />

      <Card className="gap-0 py-0">
        <div className="flex flex-col gap-3 border-b p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search a name or game ID"
              aria-label="Search a name or game ID"
              className="h-10 pl-9 text-base"
            />
          </div>
          {alliances.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              <Chip on={alliance === null} onClick={() => setAlliance(null)}>
                All · {link.members.length}
              </Chip>
              {alliances.map(([tag, n]) => (
                <Chip key={tag} on={alliance === tag} onClick={() => setAlliance(alliance === tag ? null : tag)}>
                  {tag} · {n}
                </Chip>
              ))}
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            {link.players.length} of {link.limit} added{left === 0 ? ": the list is full" : ""}
            {link.expiresAt ? ` · open until ${new Date(link.expiresAt).toLocaleDateString()}` : ""}
          </p>
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <button type="button" aria-label="Hide" onClick={() => setError(null)}>
                <X className="size-4" />
              </button>
            </p>
          )}
        </div>

        {link.members.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">There are no players on this link yet. Ask the Kingdom 2323 admins to add your alliance.</p>
        ) : matches.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            Nobody matches. If the player isn&apos;t here, ask the Kingdom 2323 admins to add their alliance.
          </p>
        ) : (
          <ul>
            {shown.map((m) => (
              <li key={m.gameId} className={cn("flex items-center gap-3 border-b px-4 py-2.5 text-sm last:border-b-0", m.taken === "listed" && "opacity-60")}>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex min-w-0 items-center gap-1.5">
                    {m.alliance && <AllianceTag alliance={m.alliance} />}
                    <span className="truncate font-medium">{m.name}</span>
                    {m.rank && <span className="shrink-0 text-xs text-muted-foreground">{m.rank}</span>}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">{m.gameId}</span>
                </span>
                <span className="hidden w-12 font-mono text-xs sm:block">{m.tcLevel ? tcLabel(m.tcLevel) : "—"}</span>
                <span className="w-14 text-right font-mono tabular-nums">{formatPower(m.power ?? undefined)}</span>
                <span className="flex shrink-0 justify-end sm:w-36">
                  {m.taken === "added" ? (
                    <span className="flex items-center gap-1.5">
                      <span
                        className={cn("items-center gap-1 text-xs text-success", removable.has(m.gameId) ? "hidden sm:flex" : "flex")}
                        title={removable.has(m.gameId) ? undefined : "Our admins are handling this player"}
                      >
                        <Check className="size-4" />
                        Added
                      </span>
                      {removable.has(m.gameId) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground"
                          disabled={busy !== null}
                          aria-label={`Remove ${m.name}`}
                          onClick={() => void removeMember(m)}
                        >
                          <X />
                          {busy === m.gameId ? "…" : "Remove"}
                        </Button>
                      )}
                    </span>
                  ) : m.taken === "listed" ? (
                    <span className="text-right text-xs text-muted-foreground">On our list</span>
                  ) : (
                    <Button size="sm" variant="outline" disabled={busy !== null || left === 0} onClick={() => void addMember(m)}>
                      <Plus />
                      {busy === m.gameId ? "Adding…" : "Add"}
                    </Button>
                  )}
                </span>
              </li>
            ))}
            {matches.length > SHOWN && (
              <li className="px-4 py-2.5 text-center text-xs text-muted-foreground">
                Showing {SHOWN} of {matches.length}. Search a name to find the rest.
              </li>
            )}
          </ul>
        )}
      </Card>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Added so far</h2>
        {link.players.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody yet.</p>
        ) : (
          <Card className="py-0">
            <ul>
              {link.players.map((p) => (
                <li key={p.gameId} className="flex items-center gap-3 border-b px-4 py-2.5 text-sm last:border-b-0">
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    {p.alliance && <AllianceTag alliance={p.alliance} />}
                    <span className="truncate font-medium">{p.name}</span>
                  </span>
                  <span className="hidden w-12 font-mono text-xs sm:block">{p.tcLevel ? tcLabel(p.tcLevel) : "—"}</span>
                  <span className="w-14 text-right font-mono tabular-nums">{formatPower(p.power ?? undefined)}</span>
                  {p.canWithdraw ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground"
                      disabled={busy !== null}
                      aria-label={`Remove ${p.name}`}
                      onClick={() => void removeMember(p)}
                    >
                      <X />
                      {busy === p.gameId ? "…" : "Remove"}
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">With our admins</span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          Added someone by mistake? Click Remove. You can do that until our admins pick the player up. Invites are sent in the game by our King.
        </p>
      </section>
    </>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-full border px-2.5 py-0.5 font-mono text-xs transition-colors",
        on ? "border-primary bg-primary/15 text-foreground" : "text-muted-foreground hover:bg-white/5",
      )}
    >
      {children}
    </button>
  );
}
