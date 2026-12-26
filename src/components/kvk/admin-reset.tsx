"use client";

import { api } from "@convex/_generated/api";
import { RESET_WORD, type ResetPart } from "@convex/lib/reset";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowRightLeft, CalendarClock, Castle, Check, RotateCcw, ShieldCheck, UserRoundCog, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { errorMessage } from "@/lib/client";
import { cn } from "@/lib/utils";
import { useAdmin } from "./admin-frame";
import { ConfirmButton } from "./confirm-button";

type Preview = NonNullable<FunctionReturnType<typeof api.kvk.reset.preview>>;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const PARTS: { key: ResetPart; icon: LucideIcon; title: string; text: string; holds: (p: Preview) => string; empty: (p: Preview) => boolean }[] = [
  {
    key: "signups",
    icon: CalendarClock,
    title: "Sign-ups and prep turns",
    text: "Every player's speedups and their Day 1, 2 and 4 turns. Sign-ups and all three days open again, the schedule is unpublished and the start date is cleared.",
    holds: (p) => `${plural(p.signups, "sign-up")} · ${plural(p.turns, "turn")}`,
    empty: (p) => p.signups === 0 && p.turns === 0,
  },
  {
    key: "battle",
    icon: Castle,
    title: "Castle battle",
    text: "All teams, their ratios and host alliance, and the notes on players (on leave, locked, heroes). Teams are hidden from players again.",
    holds: (p) => `${plural(p.teams, "team")} · ${plural(p.teamPlayers, "player")} in teams`,
    empty: (p) => p.teams === 0 && p.battleNotes === 0,
  },
  {
    key: "heroes",
    icon: UserRoundCog,
    title: "Hero plan",
    text: "The leader and joiner heroes for rallies and garrisons. Keep it if you'll use the same heroes again.",
    holds: (p) => (p.heroPlan ? "Heroes picked" : "Nothing picked"),
    empty: (p) => !p.heroPlan,
  },
  {
    key: "transfers",
    icon: ArrowRightLeft,
    title: "Kingdom transfer list",
    text: "Every player on the transfer list, and the share links. The power cap and invite limits stay.",
    holds: (p) => plural(p.transfers, "player"),
    empty: (p) => p.transfers === 0,
  },
];

// Chosen at first: what one KvK leaves behind. Heroes and transfers often carry over, so they are opt-in.
const DEFAULT_PARTS: ResetPart[] = ["signups", "battle"];

export function AdminResetPage() {
  const { password, data } = useAdmin();
  const preview = useQuery(api.kvk.reset.preview, data.access.owner ? { password } : "skip");
  const run = useMutation(api.kvk.reset.run);

  if (!data.access.owner || preview === null) return <p className="text-sm text-muted-foreground">Only the main admin can reset KvK data.</p>;
  if (preview === undefined) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return <ResetView preview={preview} onReset={(parts) => run({ password, parts, confirm: RESET_WORD })} />;
}

export function ResetView({
  preview,
  onReset,
}: {
  preview: Preview;
  onReset: (parts: ResetPart[]) => Promise<FunctionReturnType<typeof api.kvk.reset.run>>;
}) {
  const [chosen, setChosen] = useState<Set<ResetPart>>(new Set(DEFAULT_PARTS));
  const picked = PARTS.filter((p) => chosen.has(p.key));

  const toggle = (key: ResetPart) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const reset = async () => {
    try {
      const res = await onReset(picked.map((p) => p.key));
      const done = [
        res.signups && plural(res.signups, "sign-up"),
        res.turns && plural(res.turns, "turn"),
        res.teams && plural(res.teams, "team"),
        res.heroPlan && "the hero plan",
        res.transfers && plural(res.transfers, "transfer player"),
      ].filter(Boolean);
      toast.success(done.length ? `Reset done. Deleted ${done.join(", ")}.` : "Reset done.");
      setChosen(new Set(DEFAULT_PARTS));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Clear what the last KvK left behind before the next one starts. Pick the parts to wipe. This can&apos;t be undone. Only you, the main
        admin, can see this page.
      </p>

      <div className="flex flex-col gap-2">
        {PARTS.map(({ key, icon: Icon, title, text, holds, empty }) => {
          const on = chosen.has(key);
          return (
            <button
              key={key}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => toggle(key)}
              className={cn(
                "flex items-start gap-3 rounded-xl border p-4 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                on ? "border-destructive/50 bg-destructive/5" : "hover:bg-white/5",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border",
                  on && "border-destructive bg-destructive text-white",
                )}
              >
                {on && <Check className="size-3.5" />}
              </span>
              <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-medium">{title}</span>
                  <span className={cn("text-xs", empty(preview) ? "text-muted-foreground" : "text-foreground")}>{holds(preview)}</span>
                </span>
                <span className="text-sm text-muted-foreground">{text}</span>
              </span>
            </button>
          );
        })}
      </div>

      <Card className="py-0">
        <CardContent className="flex items-start gap-3 py-3 text-sm text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          Always kept: admin passwords, the event name{preview.eventName ? ` (${preview.eventName})` : ""}, transfer limits and the
          alliance member lists and scores fetched from the game.
        </CardContent>
      </Card>

      <div className="flex items-center justify-end gap-3">
        {picked.length === 0 && <span className="text-sm text-muted-foreground">Pick at least one part.</span>}
        {picked.length > 0 && (
          <ConfirmButton
            title="Reset KvK data?"
            description={
              <>
                This deletes for good: {picked.map((p) => `${p.title.toLowerCase()} (${p.holds(preview)})`).join("; ")}. It can&apos;t be
                undone.
              </>
            }
            actionLabel="Reset for good"
            confirmWord={RESET_WORD}
            onConfirm={reset}
          >
            <RotateCcw />
            Reset {picked.length === PARTS.length ? "everything" : `${picked.length} part${picked.length === 1 ? "" : "s"}`}
          </ConfirmButton>
        )}
      </div>
    </div>
  );
}
