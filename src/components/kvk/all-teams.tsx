"use client";

import { api } from "@convex/_generated/api";
import { searchPlayers } from "@convex/lib/search";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ChevronDown, Crown, Search, ShieldPlus, Swords, Users, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AllianceTag } from "./alliance-tag";

type Teams = NonNullable<FunctionReturnType<typeof api.kvk.battle.teams>>;
type Ratio = NonNullable<Teams[number]["rallyRatio"]>;

const ratioText = (r: Ratio) => `${r.infantry}/${r.cavalry}/${r.archer}`;

// Every castle battle team, for players to see who fights where. Hidden until the admin shows the teams.
export function AllTeams({ gameId }: { gameId: string | null }) {
  const teams = useQuery(api.kvk.battle.teams, gameId ? { gameId } : {});
  if (!teams || teams.length === 0) return null;
  return <AllTeamsView teams={teams} />;
}

export function AllTeamsView({ teams }: { teams: Teams }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // The team picked in the chips; null shows every team.
  const [picked, setPicked] = useState<string | null>(null);
  const q = query.trim();
  const total = teams.reduce((sum, team) => sum + team.members.length, 0);

  const shown = teams
    .filter((team) => picked === null || team.name === picked)
    .map((team) => ({ ...team, members: q ? searchPlayers(team.members.map((m) => ({ ...m, gameId: "" })), q) : team.members }))
    .filter((team) => !q || team.members.length > 0);

  return (
    <Card>
      <CardHeader>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex w-full items-center gap-3 text-left outline-none"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Users className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <CardTitle>{t("teams.title")}</CardTitle>
            <CardDescription>{t("teams.desc", { teams: teams.length, players: total })}</CardDescription>
          </span>
          <ChevronDown className={cn("size-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
      </CardHeader>
      {open && (
        <CardContent className="flex flex-col gap-4">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label={t("teams.search")}
              placeholder={t("teams.search")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-11 pr-9 pl-9"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear"
                onClick={() => setQuery("")}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[null, ...teams.map((team) => team.name)].map((name) => (
              <Button
                key={name ?? "all"}
                size="sm"
                variant={picked === name ? "default" : "outline"}
                onClick={() => setPicked(name)}
              >
                {name ?? t("teams.all")}
              </Button>
            ))}
          </div>

          {shown.length === 0 ? (
            <p className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
              {t("teams.none")}
            </p>
          ) : (
            <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
              {shown.map((team) => (
                <TeamCard key={team.name} team={team} />
              ))}
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}

function TeamCard({ team }: { team: Teams[number] }) {
  const { t } = useLanguage();
  const mine = team.members.some((m) => m.you);
  return (
    <section className={cn("flex flex-col gap-3 rounded-xl border bg-muted/30 p-3", mine && "border-primary/50 bg-primary/5")}>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <h3 className="min-w-0 flex-1 truncate text-base font-bold">{team.name}</h3>
          {team.alliance && <AllianceTag alliance={team.alliance} className="h-5 px-1.5 text-[11px]" />}
          <span className="font-mono text-xs text-muted-foreground">{team.members.length}</span>
        </div>
        {(team.rallyRatio || team.garrisonRatio) && (
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {team.rallyRatio && (
              <span className="flex items-center gap-1">
                <Swords className="size-3.5 text-rose-400" />
                {t("battle.rally")} <span className="font-mono font-semibold text-foreground">{ratioText(team.rallyRatio)}</span>
              </span>
            )}
            {team.garrisonRatio && (
              <span className="flex items-center gap-1">
                <ShieldPlus className="size-3.5 text-emerald-400" />
                {t("battle.garrison")}{" "}
                <span className="font-mono font-semibold text-foreground">{ratioText(team.garrisonRatio)}</span>
              </span>
            )}
          </p>
        )}
      </div>
      <ul className="flex max-h-80 flex-col gap-1 overflow-y-auto overscroll-contain">
        {team.members.map((m, i) => (
          <li
            key={`${m.name}-${i}`}
            className={cn(
              "flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm",
              m.you ? "bg-primary/15 ring-1 ring-primary/50" : "bg-background/40",
            )}
          >
            <AllianceTag alliance={m.alliance} className="h-4 shrink-0 px-1 text-[10px]" />
            <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
            {m.leader && (
              <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-warning">
                <Crown className="size-3" />
                {t("teams.leader")}
              </span>
            )}
            {m.you && (
              <span className="shrink-0 rounded bg-primary px-1.5 text-[10px] leading-4 font-bold text-primary-foreground">
                {t("teams.you")}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
