"use client";

import { api } from "@convex/_generated/api";
import { HEROES, HERO_BY_ID, ROLE_MAX, type Hero, type HeroRole, type Troop } from "@convex/lib/heroes";
import { useMutation, useQuery } from "convex/react";
import { Info, Search, Shield, ShieldPlus, Swords, X, type LucideIcon } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/lib/client";
import { cn } from "@/lib/utils";
import { useAdmin } from "./admin-frame";
import { PasswordExpired } from "./password-expired";

export type HeroPicks = Record<HeroRole, string[]>;

const ROLES: { role: HeroRole; title: string; hint: string; icon: LucideIcon; tone: string }[] = [
  {
    role: "rallyLead",
    title: "Rally leader",
    hint: "The 3 heroes of the player who starts the rally.",
    icon: Swords,
    tone: "from-amber-300 to-orange-600",
  },
  {
    role: "garrisonLead",
    title: "Garrison leader",
    hint: "The 3 heroes of the player who holds the castle or turret.",
    icon: Shield,
    tone: "from-sky-400 to-blue-600",
  },
  {
    role: "rallyJoin",
    title: "Rally joiners (attack)",
    hint: "Hero to put in the first slot when joining a rally.",
    icon: Swords,
    tone: "from-rose-400 to-red-600",
  },
  {
    role: "garrisonJoin",
    title: "Garrison joiners (defense)",
    hint: "Hero to put in the first slot when reinforcing a garrison.",
    icon: ShieldPlus,
    tone: "from-emerald-400 to-teal-600",
  },
];

const TROOPS: { key: Troop | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "infantry", label: "Infantry" },
  { key: "cavalry", label: "Cavalry" },
  { key: "archer", label: "Archer" },
];

const TROOP_STYLE: Record<Troop, string> = {
  infantry: "bg-sky-500/20 text-sky-200",
  cavalry: "bg-amber-500/20 text-amber-200",
  archer: "bg-emerald-500/20 text-emerald-200",
};

const RARITY_RING: Record<Hero["rarity"], string> = {
  legendary: "ring-amber-400/60",
  epic: "ring-violet-400/60",
  rare: "ring-sky-400/50",
};

const genLabel = (hero: Hero) => (hero.rarity === "legendary" ? `Gen ${hero.gen}` : hero.rarity === "epic" ? "Epic" : "Rare");

export function AdminHeroesPage() {
  const { password, logout } = useAdmin();
  const data = useQuery(api.kvk.heroes.plan, { password });
  const setRole = useMutation(api.kvk.heroes.setRole).withOptimisticUpdate((store, { role, heroes }) => {
    const current = store.getQuery(api.kvk.heroes.plan, { password });
    if (current) store.setQuery(api.kvk.heroes.plan, { password }, { ...current, picks: { ...current.picks, [role]: heroes } });
  });
  if (data === undefined) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (data === null) return <PasswordExpired onLogout={logout} />;
  return (
    <HeroesView
      picks={data.picks}
      canEdit={data.canEdit}
      onSave={(role, heroes) => setRole({ password, role, heroes }).catch((err) => toast.error(errorMessage(err)))}
    />
  );
}

// The page itself, for any picks (kept apart so it can be shown with test data).
export function HeroesView({
  picks,
  canEdit,
  onSave,
}: {
  picks: HeroPicks;
  canEdit: boolean;
  onSave: (role: HeroRole, heroes: string[]) => void;
}) {
  const [active, setActive] = useState<HeroRole>("rallyLead");
  const [troop, setTroop] = useState<Troop | "all">("all");
  const [search, setSearch] = useState("");

  const picked = picks[active];
  const activeInfo = ROLES.find((r) => r.role === active)!;
  const full = picked.length >= ROLE_MAX[active];

  const toggle = (id: string) => {
    if (!canEdit) return;
    if (picked.includes(id)) onSave(active, picked.filter((x) => x !== id));
    else if (full) toast.error(`${activeInfo.title} takes at most ${ROLE_MAX[active]} heroes. Remove one first.`);
    else onSave(active, [...picked, id]);
  };

  const query = search.trim().toLowerCase();
  const shown = HEROES.filter((hero) => (troop === "all" || hero.troop === troop) && hero.name.toLowerCase().includes(query));

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {ROLES.map((info) => (
          <RoleCard
            key={info.role}
            info={info}
            heroes={picks[info.role]}
            active={info.role === active}
            canEdit={canEdit}
            onSelect={() => setActive(info.role)}
            onRemove={(id) => onSave(info.role, picks[info.role].filter((x) => x !== id))}
          />
        ))}
      </div>

      <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">
              {canEdit ? "Pick heroes for: " : "Heroes · "}
              <span className="text-primary">{activeInfo.title}</span>
            </h2>
            <p className="text-sm text-muted-foreground">
              {canEdit
                ? `Tap a hero to add or remove it. ${picked.length}/${ROLE_MAX[active]} picked, first pick first.`
                : "View only: changes are blocked."}
            </p>
          </div>
          <div className="flex rounded-lg border p-0.5">
            {TROOPS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTroop(t.key)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium",
                  troop === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-48">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a hero" className="pl-8" />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10">
          {shown.map((hero) => {
            const at = picked.indexOf(hero.id);
            return (
              <button
                key={hero.id}
                type="button"
                disabled={!canEdit}
                onClick={() => toggle(hero.id)}
                aria-pressed={at >= 0}
                className={cn(
                  "group relative flex flex-col items-center gap-1 rounded-lg border p-1.5 text-center transition outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  at >= 0 ? "border-primary bg-primary/10" : "hover:bg-white/5",
                  !canEdit && "cursor-default",
                )}
              >
                <HeroPortrait hero={hero} className="w-full" />
                {at >= 0 && (
                  <span className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground shadow">
                    {at + 1}
                  </span>
                )}
                <span className="w-full truncate text-xs font-medium">{hero.name}</span>
                <span className="flex items-center gap-1 text-[10px]">
                  <span className={cn("rounded px-1", TROOP_STYLE[hero.troop])}>{hero.troop}</span>
                  <span className="text-muted-foreground">{genLabel(hero)}</span>
                </span>
              </button>
            );
          })}
          {shown.length === 0 && <p className="col-span-full py-6 text-center text-sm text-muted-foreground">No hero found.</p>}
        </div>
      </section>

      <section className="flex gap-3 rounded-xl border border-sky-500/30 bg-sky-500/5 p-4 text-sm">
        <Info className="mt-0.5 size-4 shrink-0 text-sky-300" />
        <div className="flex flex-col gap-1.5 text-muted-foreground">
          <p className="font-medium text-foreground">How joining works</p>
          <p>
            A joiner only adds troops and <b className="text-foreground">one skill</b>: the first skill of the hero in their
            first slot. Their other heroes, gear and buffs do nothing.
          </p>
          <p>
            A rally or garrison uses at most <b className="text-foreground">4 joiner skills</b>. Higher skill level wins, then
            whoever joined first, so get the skill to level 5: any level 5 skill, even a weak one, pushes out a level 4 one.
          </p>
          <p>
            The same skill from different players adds up, different skills multiply, so a mix (for example 2 Chenko + 2
            Amane) hits harder than 4 of one.
          </p>
        </div>
      </section>
    </div>
  );
}

function RoleCard({
  info,
  heroes,
  active,
  canEdit,
  onSelect,
  onRemove,
}: {
  info: (typeof ROLES)[number];
  heroes: string[];
  active: boolean;
  canEdit: boolean;
  onSelect: () => void;
  onRemove: (id: string) => void;
}) {
  const Icon = info.icon;
  const slots = Array.from({ length: ROLE_MAX[info.role] }, (_, i) => heroes[i]);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect())}
      className={cn(
        "flex cursor-pointer flex-col gap-3 rounded-xl border bg-card p-3 transition outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        active ? "border-primary ring-1 ring-primary" : "hover:border-white/20",
      )}
    >
      <div className="flex items-start gap-2.5">
        <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg bg-linear-to-br text-white", info.tone)}>
          <Icon className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold">{info.title}</p>
          <p className="text-xs text-muted-foreground">{info.hint}</p>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {slots.map((id, i) => {
          const hero = id ? HERO_BY_ID.get(id) : undefined;
          return hero ? (
            <div key={id} className="relative flex flex-col items-center gap-0.5">
              <HeroPortrait hero={hero} className="w-full" />
              <span className="w-full truncate text-center text-[10px]">{hero.name}</span>
              {canEdit && (
                <button
                  type="button"
                  aria-label={`Remove ${hero.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemove(hero.id);
                  }}
                  className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full border bg-background text-muted-foreground shadow hover:text-destructive"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          ) : (
            <div
              key={i}
              className="flex aspect-square items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground"
            >
              {i + 1}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HeroPortrait({ hero, className }: { hero: Hero; className?: string }) {
  return (
    <span className={cn("relative block aspect-square overflow-hidden rounded-lg bg-muted ring-2", RARITY_RING[hero.rarity], className)}>
      <Image src={`/heroes/${hero.id}.webp`} alt={hero.name} fill sizes="96px" className="object-cover" />
    </span>
  );
}
