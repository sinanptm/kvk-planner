"use client";

import { isRatio, type Ratio } from "@convex/lib/battle";
import { Check, Minus, Plus, Settings2, Shield, Swords, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ALLIANCES, ALLIANCE_STYLES } from "@/lib/kvk";
import { cn } from "@/lib/utils";
import { AllianceTag } from "./alliance-tag";

export type TeamSettings = { alliance: string | null; rallyRatio: Ratio | null; garrisonRatio: Ratio | null };

const PARTS: { key: keyof Ratio; label: string; short: string; bar: string; text: string; ring: string }[] = [
  { key: "infantry", label: "Infantry", short: "Inf", bar: "bg-sky-500", text: "text-sky-300", ring: "focus-within:ring-sky-500/50" },
  { key: "cavalry", label: "Cavalry", short: "Cav", bar: "bg-amber-500", text: "text-amber-300", ring: "focus-within:ring-amber-500/50" },
  { key: "archer", label: "Archer", short: "Arc", bar: "bg-emerald-500", text: "text-emerald-300", ring: "focus-within:ring-emerald-500/50" },
];

const KINDS = {
  rally: {
    title: "Rally troops",
    hint: "Attack: what members send when they join a rally.",
    icon: Swords,
    tone: "from-rose-400 to-red-600",
    presets: [
      [50, 20, 30],
      [40, 30, 30],
      [60, 20, 20],
      [10, 40, 50],
    ],
  },
  garrison: {
    title: "Garrison troops",
    hint: "Defense: what members send to reinforce a garrison.",
    icon: Shield,
    tone: "from-emerald-400 to-teal-600",
    presets: [
      [60, 20, 20],
      [70, 30, 0],
      [50, 20, 30],
      [60, 10, 30],
    ],
  },
} satisfies Record<string, { title: string; hint: string; icon: LucideIcon; tone: string; presets: number[][] }>;

type Kind = keyof typeof KINDS;

const toRatio = ([infantry, cavalry, archer]: number[]): Ratio => ({ infantry, cavalry, archer });
const same = (a: Ratio | null, b: Ratio | null) =>
  a === b || (!!a && !!b && a.infantry === b.infantry && a.cavalry === b.cavalry && a.archer === b.archer);
const total = (r: Ratio) => r.infantry + r.cavalry + r.archer;

// A thin bar in the three troop colours.
export function RatioBar({ ratio, className }: { ratio: Ratio; className?: string }) {
  return (
    <div className={cn("flex h-1.5 overflow-hidden rounded-full bg-white/10", className)}>
      {PARTS.map((p) => (
        <span key={p.key} className={p.bar} style={{ width: `${Math.min(ratio[p.key], 100)}%` }} />
      ))}
    </div>
  );
}

// What a team card shows: host alliance and both troop ratios, or a prompt to set them.
export function TeamSummary({
  settings,
  moving,
  canEdit,
  onOpen,
}: {
  settings: TeamSettings;
  // Members who are in another alliance than the host.
  moving: number;
  canEdit: boolean;
  onOpen: () => void;
}) {
  const { alliance, rallyRatio, garrisonRatio } = settings;
  if (!alliance && !rallyRatio && !garrisonRatio)
    return canEdit ? (
      <button
        type="button"
        onClick={onOpen}
        className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed px-2 py-2 text-xs text-muted-foreground outline-none hover:border-primary/50 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Settings2 className="size-3.5" />
        Set host alliance and troop ratios
      </button>
    ) : null;
  return (
    <button
      type="button"
      onClick={canEdit ? onOpen : undefined}
      disabled={!canEdit}
      title={canEdit ? "Team settings" : undefined}
      className="flex flex-col gap-1.5 rounded-lg bg-muted/50 p-2 text-left outline-none enabled:hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {alliance && (
        <span className="flex items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">Host</span>
          <AllianceTag alliance={alliance} className="h-4 px-1 text-[10px]" />
          {moving > 0 && (
            <span className="ml-auto text-[11px] font-medium text-warning">
              {moving} {moving === 1 ? "moves" : "move"} in
            </span>
          )}
        </span>
      )}
      {(["rally", "garrison"] as const).map((kind) => {
        const ratio = kind === "rally" ? rallyRatio : garrisonRatio;
        if (!ratio) return null;
        const Icon = KINDS[kind].icon;
        return (
          <span key={kind} className="flex items-center gap-2 text-xs">
            <Icon className={cn("size-3 shrink-0", kind === "rally" ? "text-rose-300" : "text-emerald-300")} />
            <span className="flex shrink-0 gap-1 font-mono text-[11px] font-semibold">
              {PARTS.map((p) => (
                <span key={p.key} className={p.text}>
                  {ratio[p.key]}
                </span>
              ))}
            </span>
            <RatioBar ratio={ratio} className="flex-1" />
          </span>
        );
      })}
    </button>
  );
}

// Host alliance and troop ratios of one team. Saved together with Save.
export function TeamSettingsDialog({
  open,
  onOpenChange,
  teamName,
  settings,
  allianceCount,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamName: string;
  settings: TeamSettings;
  // How many members are in each alliance, to show who would move.
  allianceCount: Record<string, number>;
  onSave: (changes: Partial<TeamSettings>) => Promise<unknown>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Remounts each time it opens, so it starts from what is saved. */}
        {open && (
          <SettingsForm
            teamName={teamName}
            settings={settings}
            allianceCount={allianceCount}
            onSave={onSave}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SettingsForm({
  teamName,
  settings,
  allianceCount,
  onSave,
  onDone,
}: {
  teamName: string;
  settings: TeamSettings;
  allianceCount: Record<string, number>;
  onSave: (changes: Partial<TeamSettings>) => Promise<unknown>;
  onDone: () => void;
}) {
  const [alliance, setAlliance] = useState(settings.alliance);
  const [rally, setRally] = useState(settings.rallyRatio);
  const [garrison, setGarrison] = useState(settings.garrisonRatio);
  const [busy, setBusy] = useState(false);
  const valid = (!rally || isRatio(rally)) && (!garrison || isRatio(garrison));
  const members = Object.values(allianceCount).reduce((a, b) => a + b, 0);
  const moving = alliance ? members - (allianceCount[alliance] ?? 0) : 0;

  const save = async () => {
    const changes: Partial<TeamSettings> = {};
    if (alliance !== settings.alliance) changes.alliance = alliance;
    if (!same(rally, settings.rallyRatio)) changes.rallyRatio = rally;
    if (!same(garrison, settings.garrisonRatio)) changes.garrisonRatio = garrison;
    if (Object.keys(changes).length === 0) return onDone();
    setBusy(true);
    try {
      await onSave(changes);
      onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex items-start gap-3 border-b p-4">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
          <Settings2 className="size-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <DialogTitle>{teamName}</DialogTitle>
          <DialogDescription>Players in this team see these on their page.</DialogDescription>
        </div>
        <DialogClose render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
          <X />
        </DialogClose>
      </div>

      <div className="flex flex-col gap-5 p-4">
        <section className="flex flex-col gap-2">
          <div>
            <h3 className="text-sm font-semibold">Host alliance</h3>
            <p className="text-xs text-muted-foreground">Members from other alliances move here for the battle.</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={alliance === null}
              onClick={() => setAlliance(null)}
              className={cn(
                "h-9 rounded-lg border px-3 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                alliance === null ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              None
            </button>
            {ALLIANCES.map((tag) => {
              const on = alliance === tag;
              const count = allianceCount[tag] ?? 0;
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setAlliance(tag)}
                  className={cn(
                    "flex h-9 items-center gap-1.5 rounded-lg border px-3 font-mono text-xs font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    on ? cn(ALLIANCE_STYLES[tag]?.tile, "ring-2 ring-white/70") : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {on && <Check className="size-3.5" />}
                  {tag}
                  {count > 0 && <span className="font-sans text-[10px] font-normal opacity-70">{count}</span>}
                </button>
              );
            })}
          </div>
          {alliance && (
            <p className={cn("text-xs", moving > 0 ? "text-warning" : "text-muted-foreground")}>
              {moving > 0
                ? `${moving} of ${members} members are in another alliance and will be told to move to ${alliance}.`
                : `Everyone in this team is already in ${alliance}.`}
            </p>
          )}
        </section>

        <div className="grid gap-3 sm:grid-cols-2">
          <RatioCard kind="rally" ratio={rally} onChange={setRally} />
          <RatioCard kind="garrison" ratio={garrison} onChange={setGarrison} />
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t p-4">
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button disabled={!valid || busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </>
  );
}

function RatioCard({ kind, ratio, onChange }: { kind: Kind; ratio: Ratio | null; onChange: (r: Ratio | null) => void }) {
  const info = KINDS[kind];
  const Icon = info.icon;
  const sum = ratio ? total(ratio) : 0;
  const set = (key: keyof Ratio, value: number) =>
    onChange({ ...(ratio ?? { infantry: 0, cavalry: 0, archer: 0 }), [key]: Math.max(0, Math.min(100, Math.round(value) || 0)) });

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-3">
      <div className="flex items-start gap-2.5">
        <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg bg-linear-to-br text-white", info.tone)}>
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">{info.title}</h3>
          <p className="text-xs text-muted-foreground">{info.hint}</p>
        </div>
        {ratio && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1">
        {info.presets.map((preset) => {
          const on = !!ratio && same(ratio, toRatio(preset));
          return (
            <button
              key={preset.join()}
              type="button"
              onClick={() => onChange(toRatio(preset))}
              className={cn(
                "rounded-md border px-2 py-1 font-mono text-[11px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                on ? "border-primary bg-primary/15 text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {preset.join("/")}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {PARTS.map((p) => (
          <div key={p.key} className={cn("flex flex-col items-center gap-1 rounded-lg bg-muted/60 p-2 ring-2 ring-transparent", p.ring)}>
            <span className={cn("text-[11px] font-semibold", p.text)}>{p.label}</span>
            <div className="flex items-baseline">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                aria-label={`${info.title}: ${p.label} %`}
                placeholder="–"
                value={ratio ? ratio[p.key] : ""}
                onChange={(e) => set(p.key, Number(e.target.value))}
                className="w-11 [appearance:textfield] bg-transparent text-center font-mono text-2xl font-bold outline-none [&::-webkit-inner-spin-button]:appearance-none"
              />
              <span className="text-xs text-muted-foreground">%</span>
            </div>
            <div className="flex gap-1">
              {[-5, 5].map((step) => (
                <button
                  key={step}
                  type="button"
                  aria-label={`${step > 0 ? "More" : "Less"} ${p.label}`}
                  onClick={() => set(p.key, (ratio?.[p.key] ?? 0) + step)}
                  className="flex size-6 items-center justify-center rounded-md border text-muted-foreground hover:bg-white/5 hover:text-foreground"
                >
                  {step > 0 ? <Plus className="size-3" /> : <Minus className="size-3" />}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {ratio ? (
        <div className="flex flex-col gap-1.5">
          <RatioBar ratio={ratio} className="h-2" />
          <p className={cn("flex items-center gap-1 text-xs font-medium", sum === 100 ? "text-success" : "text-warning")}>
            {sum === 100 ? <Check className="size-3.5" /> : <TriangleAlert className="size-3.5" />}
            {sum === 100 ? "Adds up to 100%" : `Adds up to ${sum}%, needs 100%`}
          </p>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Not set. Pick a preset or type the numbers.</p>
      )}
    </section>
  );
}
