"use client";

import { api } from "@convex/_generated/api";
import { searchPlayers } from "@convex/lib/search";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Crown, Search, ShieldPlus, Swords, Users, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ALLIANCE_STYLES } from "@/lib/kvk";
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
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Users className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <CardTitle>{t("teams.title")}</CardTitle>
            <CardDescription>{t("teams.desc", { teams: teams.length, players: total })}</CardDescription>
          </div>
        </div>
      </CardHeader>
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
            // Teams side by side, like the admin board; they scroll sideways when they don't fit.
            <div className="flex items-start gap-2 overflow-x-auto overscroll-x-contain pb-2">
              {shown.map((team) => (
                <TeamColumn key={team.name} team={team} />
              ))}
            </div>
          )}
      </CardContent>
    </Card>
  );
}

function TeamColumn({ team }: { team: Teams[number] }) {
  const { t } = useLanguage();
  const mine = team.members.some((m) => m.you);
  return (
    <section
      className={cn(
        "flex w-64 shrink-0 flex-col gap-2 rounded-xl border bg-muted/30 p-2 sm:w-72",
        mine && "border-primary/60 bg-primary/5",
      )}
    >
      <div className="flex flex-col gap-1.5 border-b p-1 pb-2.5">
        <div className="flex items-center gap-2">
          <h3 className="min-w-0 flex-1 truncate text-base font-bold">{team.name}</h3>
          {team.alliance && <AllianceTag alliance={team.alliance} className="h-5 px-1.5 text-[11px]" />}
        </div>
        <p className="text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">{team.members.length}</span> {t("teams.players")}
        </p>
        {team.rallyRatio && (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Swords className="size-3.5 text-rose-400" />
            {t("battle.rally")} <span className="ml-auto font-mono font-semibold text-foreground">{ratioText(team.rallyRatio)}</span>
          </p>
        )}
        {team.garrisonRatio && (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <ShieldPlus className="size-3.5 text-emerald-400" />
            {t("battle.garrison")}{" "}
            <span className="ml-auto font-mono font-semibold text-foreground">{ratioText(team.garrisonRatio)}</span>
          </p>
        )}
      </div>
      <ul className="flex max-h-[32rem] flex-col gap-1 overflow-y-auto overscroll-contain p-0.5">
        {team.members.map((m, i) => (
          <li
            key={`${m.name}-${i}`}
            className={cn(
              "flex min-h-11 flex-col justify-center gap-0.5 rounded-lg border px-2.5 py-1.5",
              ALLIANCE_STYLES[m.alliance]?.tile ?? "bg-muted/40",
              m.you && "ring-2 ring-primary",
            )}
          >
            <span className="flex items-center gap-1.5 text-[11px]">
              <AllianceTag alliance={m.alliance} className="h-4 px-1 text-[10px]" />
              {m.you && (
                <span className="rounded bg-primary px-1.5 text-[10px] leading-4 font-bold text-primary-foreground">
                  {t("teams.you")}
                </span>
              )}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="min-w-0 truncate text-sm font-semibold">{m.name}</span>
              {m.leader && (
                <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-warning">
                  <Crown className="size-3" />
                  {t("teams.leader")}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
