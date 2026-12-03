"use client";

import { api } from "@convex/_generated/api";
import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { ArrowLeft, ArrowRight, CalendarClock, Castle, CircleAlert, CircleCheck, Clock, Crown, Lock, LogOut, Search, ShieldPlus, Swords, TriangleAlert } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import { HERO_BY_ID } from "@convex/lib/heroes";
import { HeroPortrait } from "./hero-portrait";
import { AllianceTag } from "./alliance-tag";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { errorMessage, storage, useStoredString } from "@/lib/client";
import {
  ALLIANCES,
  DAYS,
  SLOTS_KEY,
  MIN_SLOTS,
  DAY_KEYS,
  dayScoreOf,
  formatDuration,
  formatTruegold,
  formatSlotLocal,
  playerLabel,
  slotRangeUtc,
  KINGDOM_ID,
  slotUtc,
  tcLabel,
  useToday,
  type DayKey,
} from "@/lib/kvk";
import { useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PlayerName } from "./alliance-tag";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDayDate } from "./day-date";
import { DayCard, EMPTY_ENTRY, SPEEDUP_FIELDS, useEntryForm, type Entry } from "./entry-form";

// When sign-ups close, in UTC, in the player's language ("Sun 30 Nov, 18:00").
const closeTime = (ms: number, lang: string) =>
  new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang === "ar" ? "ar-u-nu-latn" : lang, {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(ms);

export function KvkSignup() {
  const settings = useQuery(api.kvk.schedule.settings);
  // The game ID this browser signed up with (or looked up), so the entry and turn show on return visits.
  const [gameId, setGameId] = useStoredString("kvk:gameId");
  const entry = useQuery(api.kvk.players.get, gameId ? { gameId } : "skip");
  // Castle battle team, once the admin shows the teams. Players in a team can open the page without a sign-up.
  const battle = useQuery(api.kvk.battle.mine, gameId ? { gameId } : "skip");
  const loading = gameId === undefined || (!!gameId && (entry === undefined || battle === undefined));
  const { t, lang } = useLanguage();

  return (
    <>
      <PageHeader
        eyebrow={settings?.eventName ?? "KvK"}
        // With prep hidden, the page is only for finding your castle battle team.
        title={settings && !settings.showPrep ? t("castle.title") : t("signup.title")}
        description={settings && !settings.showPrep ? t("castle.desc") : t("signup.desc")}
      />
      {loading || settings === undefined ? null : gameId && (entry || battle) ? (
        <PlayerArea
          gameId={gameId}
          entry={entry ?? null}
          battle={battle ?? null}
          showPrep={settings.showPrep}
          onSwitch={() => setGameId(null)}
        />
      ) : settings.signupsOpen ? (
        <>
          {settings.closesAt !== null && (
            <Notice icon={Clock} title={t("closing.title", { time: closeTime(settings.closesAt, lang) })}>
              {t("closing.body")}
            </Notice>
          )}
          <SignupForm onSignedUp={setGameId} />
        </>
      ) : (
        <ClosedArea onFound={setGameId} castleOnly={!settings.showPrep} />
      )}
    </>
  );
}

type Battle = NonNullable<FunctionReturnType<typeof api.kvk.battle.mine>>;

function PlayerArea({
  gameId,
  entry,
  battle,
  showPrep,
  onSwitch,
}: {
  gameId: string;
  entry: Entry | null;
  battle: Battle | null;
  // Off once prep is over: the entry and turns are no longer shown.
  showPrep: boolean;
  onSwitch: () => void;
}) {
  const turns = useQuery(api.kvk.players.myTurns, entry && showPrep ? { gameId } : "skip");
  const { t } = useLanguage();
  const who = entry ?? battle?.player ?? { name: gameId, alliance: "" };

  return (
    <>
      <Card size="sm">
        <CardContent className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-bold text-primary">
            {who.name.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex font-semibold">
              <PlayerName player={who} />
            </p>
            <p className="text-xs text-muted-foreground">
              ID <span className="font-mono">{gameId}</span>
              {entry ? (
                <span className="text-success"> · {t("signup.signedUp")}</span>
              ) : (
                <span> · {t("battle.notSignedUp")}</span>
              )}
            </p>
          </div>
          <Button variant="ghost" size="sm" onClick={onSwitch}>
            <LogOut data-icon="inline-start" />
            {t("signup.notYou")}
          </Button>
        </CardContent>
      </Card>

      {battle && <MyBattle battle={battle} />}
      {entry && showPrep && turns && <MyTurns turns={turns} entry={entry} />}

      {entry && showPrep && (
        <>
          <Notice icon={Lock} title={t("final.title")}>
            {t("final.body")}
          </Notice>
          <EntrySummary entry={entry} />
        </>
      )}
    </>
  );
}

const RATIO_STYLE = [
  { key: "infantry", bar: "bg-sky-500", text: "text-sky-300" },
  { key: "cavalry", bar: "bg-amber-500", text: "text-amber-300" },
  { key: "archer", bar: "bg-emerald-500", text: "text-emerald-300" },
] as const;

function RatioView({ label, icon: Icon, tone, ratio }: { label: string; icon: typeof Swords; tone: string; ratio: Battle["rallyRatio"] }) {
  const { t } = useLanguage();
  if (!ratio) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
        <Icon className={cn("size-3.5", tone)} />
        {label}
      </p>
      <div className="grid grid-cols-3 gap-2 text-center">
        {RATIO_STYLE.map(({ key, text }) => (
          <div key={key}>
            <p className={cn("font-mono text-xl font-bold", text)}>{ratio[key]}%</p>
            <p className="text-[11px] text-muted-foreground">{t(`battle.${key}`)}</p>
          </div>
        ))}
      </div>
      <div className="flex h-1.5 overflow-hidden rounded-full bg-white/10">
        {RATIO_STYLE.map(({ key, bar }) => (
          <span key={key} className={bar} style={{ width: `${ratio[key]}%` }} />
        ))}
      </div>
    </div>
  );
}

// The player's castle battle plan: team, where it fights, troop ratio and joiner heroes.
export function MyBattle({ battle }: { battle: Battle }) {
  const { t } = useLanguage();
  // In another alliance than the team's host: has to move before the battle.
  const moving = !!battle.alliance && !!battle.player && battle.player.alliance !== battle.alliance;
  const heroes = [
    { id: battle.rallyHero, list: battle.joinHeroes.rally, label: t("battle.rallyHero"), icon: Swords, tone: "text-rose-300" },
    {
      id: battle.garrisonHero,
      list: battle.joinHeroes.garrison,
      label: t("battle.garrisonHero"),
      icon: ShieldPlus,
      tone: "text-emerald-300",
    },
  ];
  return (
    <Card className="ring-primary/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Castle className="size-5 text-primary" />
          {t("battle.title")}
        </CardTitle>
        <CardDescription>{t("battle.desc")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-3">
        {moving && (
          <p className="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm font-semibold text-warning md:col-span-3">
            <TriangleAlert className="size-4 shrink-0" />
            {t("battle.moveTo", { alliance: battle.alliance! })}
          </p>
        )}
        <div className="flex flex-col gap-1 rounded-lg bg-muted p-3">
          <p className="text-xs font-medium text-muted-foreground">{t("battle.team")}</p>
          <p className="text-xl font-bold text-primary">{battle.team}</p>
          {battle.alliance && (
            <p className="flex items-center gap-1.5 text-sm">
              <span className="text-muted-foreground">{t("battle.host")}:</span>
              <AllianceTag alliance={battle.alliance} className="h-5 px-1.5 text-xs" />
            </p>
          )}
          <p className="flex items-center gap-1 text-sm font-medium text-warning">
            <Crown className="size-3.5" />
            {battle.leader === null ? t("battle.youLead") : t("battle.leader", { name: battle.leader })}
          </p>
        </div>
        {(battle.rallyRatio || battle.garrisonRatio) && (
          <div className="flex flex-col gap-3 rounded-lg bg-muted p-3">
            <RatioView label={t("battle.rallyRatio")} icon={Swords} tone="text-rose-300" ratio={battle.rallyRatio} />
            <RatioView label={t("battle.garrisonRatio")} icon={ShieldPlus} tone="text-emerald-300" ratio={battle.garrisonRatio} />
          </div>
        )}
        {(battle.rallyHero || battle.garrisonHero) && (
          <div className="flex flex-col gap-2 rounded-lg bg-muted p-3">
            {heroes.map(({ id, list, label, icon: Icon, tone }) => {
              const hero = id ? HERO_BY_ID.get(id) : undefined;
              if (!hero) return null;
              // The other heroes on the alliance's list, in order: use one if yours isn't at 5 stars.
              const backups = list.filter((x) => x !== hero.id).flatMap((x) => HERO_BY_ID.get(x) ?? []);
              return (
                <div key={label} className="flex flex-col gap-2">
                  <div className="flex items-center gap-3">
                    <HeroPortrait hero={hero} className="size-12 shrink-0" />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Icon className={cn("size-3.5", tone)} />
                        {label}
                      </p>
                      <p className="font-semibold">{hero.name}</p>
                    </div>
                  </div>
                  {backups.length > 0 && (
                    <div className="flex flex-col gap-1.5 rounded-md border border-white/10 bg-background/40 p-2">
                      <p className="text-xs text-muted-foreground">{t("battle.backupHint", { hero: hero.name })}</p>
                      <div className="flex flex-wrap gap-2">
                        {backups.map((b) => (
                          <div key={b.id} className="flex w-11 flex-col items-center gap-0.5">
                            <HeroPortrait hero={b} className="size-9" />
                            <span className="w-full truncate text-center text-[10px]">{b.name}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            <p className="text-xs text-muted-foreground">{t("battle.heroHint")}</p>
          </div>
        )}
        {battle.leadHeroes && (battle.leadHeroes.rally.length > 0 || battle.leadHeroes.garrison.length > 0) && (
          <div className="flex flex-col gap-3 rounded-lg border border-warning/30 bg-warning/5 p-3 md:col-span-3">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-warning">
              <Crown className="size-4" />
              {t("battle.leadHeroes")}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  { ids: battle.leadHeroes.rally, label: t("battle.leadRally"), icon: Swords, tone: "text-rose-300" },
                  { ids: battle.leadHeroes.garrison, label: t("battle.leadGarrison"), icon: ShieldPlus, tone: "text-emerald-300" },
                ] as const
              ).map(({ ids, label, icon: Icon, tone }) => {
                const picked = ids.flatMap((id) => HERO_BY_ID.get(id) ?? []);
                if (picked.length === 0) return null;
                return (
                  <div key={label} className="flex flex-col gap-1.5">
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Icon className={cn("size-3.5", tone)} />
                      {label}
                    </p>
                    <div className="flex gap-2">
                      {picked.map((hero) => (
                        <div key={hero.id} className="flex w-16 flex-col items-center gap-0.5">
                          <HeroPortrait hero={hero} className="size-14" />
                          <span className="w-full truncate text-center text-xs font-medium">{hero.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Sign-ups closed: no new entries, but players who already signed up can still open theirs.
// Sign-ups closed: look up an entry. With prep hidden (castleOnly) it only looks for a castle battle team.
function ClosedArea({ onFound, castleOnly }: { onFound: (gameId: string) => void; castleOnly: boolean }) {
  const convex = useConvex();
  const { t } = useLanguage();
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  // The ID that was checked and has no entry (typing a different ID hides the message).
  const [missing, setMissing] = useState<string | null>(null);
  const id = raw.trim();

  const open = async (gameId: string) => {
    if (!/^\d{3,15}$/.test(gameId)) return void toast.error(t("lookup.badId"));
    setBusy(true);
    try {
      const [entry, battle] = await Promise.all([
        convex.query(api.kvk.players.get, { gameId }),
        convex.query(api.kvk.battle.mine, { gameId }),
      ]);
      if (battle || (entry && !castleOnly)) onFound(gameId);
      else setMissing(gameId);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void open(id);
      }}
    >
      {!castleOnly && (
        <Notice icon={Lock} title={t("closed.title")}>
          {t("closed.body")}
        </Notice>
      )}
      <IdCheck
        title={t(castleOnly ? "castle.lookupTitle" : "closed.lookupTitle")}
        value={raw}
        onChange={setRaw}
        onPick={(picked) => {
          setRaw(picked);
          void open(picked);
        }}
        result={null}
        message={missing === id ? t(castleOnly ? "castle.notFound" : "closed.notFound") : null}
        checking={busy}
      />
      <Button type="submit" className="h-12 self-start px-8 text-base" disabled={busy}>
        {busy ? t("lookup.checking") : t(castleOnly ? "castle.open" : "closed.open")}
        <Search data-icon="inline-end" />
      </Button>
    </form>
  );
}

function Notice({ icon: Icon, title, children }: { icon: typeof Lock; title: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm">
      <Icon className="mt-0.5 size-4 shrink-0 text-warning" />
      <div>
        <p className="font-semibold">{title}</p>
        <p className="text-muted-foreground">{children}</p>
      </div>
    </div>
  );
}

// Read-only view of what the player submitted.
function EntrySummary({ entry, title, description }: { entry: Entry; title?: string; description?: string }) {
  const { t } = useLanguage();
  const dateOf = useDayDate();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title ?? t("entry.title")}</CardTitle>
        <CardDescription>{description ?? t("entry.desc")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-3">
        {DAY_KEYS.map((day) => {
          const slots = entry[SLOTS_KEY[day]];
          return (
            <div key={day} className="flex flex-col gap-3 rounded-lg bg-muted p-3">
              <p className="text-xs font-medium text-muted-foreground">
                {t(`day.${day}`)}
                {dateOf(day) && ` · ${dateOf(day)}`} · {t(`day.${day}.title`)}
              </p>
              {slots.length === 0 ? (
                <p className="py-4 text-center text-sm font-medium text-muted-foreground">{t("entry.skipped")}</p>
              ) : (
              <>
              <dl className="flex flex-col gap-1 text-sm">
                {day === "d1" && (
                  <>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{t("entry.tc")}</dt>
                      <dd className="font-mono">{entry.tcLevel ? tcLabel(entry.tcLevel) : "—"}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">{t("entry.truegold")}</dt>
                      <dd className="font-mono">{formatTruegold(entry.truegold)}</dd>
                    </div>
                  </>
                )}
                {SPEEDUP_FIELDS[day].map((key) => (
                  <div key={key} className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">{t(`speedup.${key}`)}</dt>
                    <dd className="font-mono">{formatDuration(entry[key])}</dd>
                  </div>
                ))}
                <div className="flex justify-between gap-3 border-t pt-1 font-semibold">
                  <dt>{t("entry.total")}</dt>
                  <dd className="font-mono text-primary">{formatDuration(dayScoreOf(entry, day))}</dd>
                </div>
              </dl>
              <div className="flex flex-col gap-1.5">
                <p className="text-xs text-muted-foreground">
                  {slots.length > 0 ? t("entry.timesPicked", { n: slots.length }) : t("entry.noTimes")}
                </p>
                <div className="flex flex-wrap gap-1">
                  {slots.map((s) => (
                    <Badge key={s} variant="secondary" className="font-mono">
                      {slotUtc(s)}
                    </Badge>
                  ))}
                </div>
              </div>
              </>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function MyTurns({ turns, entry }: { turns: { day: DayKey; slot: number }[]; entry: Entry }) {
  const today = useToday();
  const { t } = useLanguage();
  const dateOf = useDayDate();
  return (
    <Card className="ring-primary/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarClock className="size-5 text-primary" />
          {t("turns.title")}
        </CardTitle>
        <CardDescription>{t("turns.desc")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-3">
        {DAY_KEYS.map((day) => {
          const mine = turns.filter((turn) => turn.day === day);
          const signedUp = entry[SLOTS_KEY[day]].length > 0;
          return (
            <div key={day} className="flex flex-col gap-1 rounded-lg bg-muted p-3">
              <p className="text-xs font-medium text-muted-foreground">
                {t(`day.${day}`)}
                {dateOf(day) && ` · ${dateOf(day)}`} · {DAYS[day].position}
              </p>
              {mine.length > 0 ? (
                mine.map((turn) => (
                  <div key={turn.slot}>
                    <p className="font-mono text-xl font-bold text-primary">{slotRangeUtc(turn.slot)}</p>
                    <p className="text-xs text-muted-foreground">
                      UTC{today && ` · ${formatSlotLocal(turn.slot, today)} ${t("turns.yourTime")}`}
                    </p>
                  </div>
                ))
              ) : (
                <p className="text-sm">
                  {signedUp ? t("turns.waitlist") : t("turns.noTimes")}
                </p>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

// First and only submission, one section at a time: details (with game ID), each day, review.
// Asks for confirmation at the end because the entry cannot be edited afterwards.
// The unfinished sign-up is saved in this browser as the player goes, so a reload
// (or a crash) brings them back to the same step with everything they entered.
const DRAFT_KEY = "kvk:signupDraft";
type Draft = {
  rawGameId: string;
  lookup: { id: string; result: LookupResult } | null;
  form: Entry;
  skipped: DayKey[];
  step: number;
};
function readDraft(): Draft | null {
  try {
    const raw = storage.get(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<Draft>;
    // Ignore drafts from an older version of the form (different fields).
    if (!d.form || !Object.keys(EMPTY_ENTRY).every((k) => k in d.form!)) return null;
    return {
      rawGameId: typeof d.rawGameId === "string" ? d.rawGameId : "",
      lookup: d.lookup ?? null,
      form: d.form,
      skipped: Array.isArray(d.skipped) ? d.skipped.filter((x) => DAY_KEYS.includes(x)) : [],
      step: typeof d.step === "number" && d.step >= 0 && d.step <= DAY_KEYS.length + 1 ? d.step : 0,
    };
  } catch {
    return null;
  }
}

function SignupForm({ onSignedUp }: { onSignedUp: (gameId: string) => void }) {
  const convex = useConvex();
  const save = useMutation(api.kvk.players.save);
  const lookupPlayer = useAction(api.kvk.lookup.player);
  // Only rendered in the browser (never on the server), so reading the draft here is safe.
  const [draft] = useState(readDraft);
  const [rawGameId, setRawGameId] = useState(draft?.rawGameId ?? "");
  // Result of checking the game ID, and the ID it was for (typing a new ID clears it).
  const [lookup, setLookup] = useState<{ id: string; result: LookupResult } | null>(draft?.lookup ?? null);
  const [form, set, setForm] = useEntryForm(draft?.form ?? EMPTY_ENTRY);
  // Days the player said they don't need a turn on. Their speedups and times are cleared.
  const [skipped, setSkipped] = useState<DayKey[]>(draft?.skipped ?? []);
  const setSkip = (day: DayKey, skip: boolean) => {
    setSkipped((s) => (skip ? [...s, day] : s.filter((d) => d !== day)));
    if (skip)
      setForm((f) => ({
        ...f,
        [SLOTS_KEY[day]]: [],
        ...Object.fromEntries(SPEEDUP_FIELDS[day].map((key) => [key, 0])),
      }));
  };
  const [step, setStep] = useState(draft?.step ?? 0);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    storage.set(DRAFT_KEY, JSON.stringify({ rawGameId, lookup, form, skipped, step } satisfies Draft));
  }, [rawGameId, lookup, form, skipped, step]);
  const [saving, setSaving] = useState(false);
  const { t } = useLanguage();
  const steps = [t("step.details"), ...DAY_KEYS.map((d) => t(`day.${d}`)), t("step.review")];
  const gameId = rawGameId.trim();
  const last = steps.length - 1;

  const go = (next: number) => {
    setStep(next);
    window.scrollTo({ top: 0 });
  };

  // Leaving the details step: a game ID that already signed up goes straight to its (final) entry.
  const next = async () => {
    if (step > 0) {
      const day = DAY_KEYS[step - 1];
      const picked = form[SLOTS_KEY[day]];
      if (!skipped.includes(day) && picked.length < MIN_SLOTS)
        return void toast.error(t("toast.pickTime", { day: t(`day.${day}`) }));
      if (step === DAY_KEYS.length && skipped.length === DAY_KEYS.length) return void toast.error(t("toast.allSkipped"));
      return go(step + 1);
    }
    // Step 1: the game ID must be found in the game, in our kingdom and alliances.
    if (lookup?.id === gameId && lookup.result.status === "ok") return go(1);
    if (!/^\d{3,15}$/.test(gameId)) return void toast.error(t("lookup.badId"));
    await checkId(gameId);
  };

  // Looks a game ID up in the game. Also used when the player picks their name from the search.
  const checkId = async (id: string) => {
    setSaving(true);
    try {
      if (await convex.query(api.kvk.players.get, { gameId: id })) {
        toast.info(t("toast.alreadySignedUp"));
        storage.set(DRAFT_KEY, null);
        return onSignedUp(id);
      }
      const result = await lookupPlayer({ gameId: id });
      setLookup({ id, result });
      if (result.status === "ok")
        setForm((f) => ({ ...f, name: result.name ?? "", alliance: result.alliance ?? "", tcLevel: result.tcLevel ?? 0 }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };
  const verified = lookup?.id === gameId && lookup.result.status === "ok";

  const submit = async () => {
    setSaving(true);
    try {
      const { name: _name, alliance: _alliance, tcLevel: _tcLevel, ...rest } = form;
      await save({ gameId, ...rest });
      toast.success(t("toast.signedUp"));
      storage.set(DRAFT_KEY, null);
      onSignedUp(gameId);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
      setConfirming(false);
    }
  };

  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (step < last) next();
        else setConfirming(true);
      }}
      className="flex flex-col gap-6"
    >
      <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((label, i) => (
          <li key={i} aria-current={i === step ? "step" : undefined}>
            <button
              type="button"
              disabled={i >= step}
              onClick={() => go(i)}
              className="flex w-full flex-col gap-1.5 text-left disabled:cursor-default"
            >
              <span className={cn("h-1.5 rounded-full", i <= step ? "bg-primary" : "bg-muted")} />
              <span
                className={cn("truncate text-xs font-medium", i === step ? "text-foreground" : "text-muted-foreground")}
              >
                {i + 1}. {label}
              </span>
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <IdCheck
          value={rawGameId}
          onChange={setRawGameId}
          onPick={(id) => {
            setRawGameId(id);
            void checkId(id);
          }}
          result={lookup?.id === gameId ? lookup.result : null}
          checking={saving}
        />
      )}
      {DAY_KEYS.map(
        (day, i) =>
          step === i + 1 && (
            <DayCard
              key={day}
              day={day}
              form={form}
              set={set}
              step={i + 2}
              tcEditable={false}
              skipped={skipped.includes(day)}
              onSkipChange={(skip) => setSkip(day, skip)}
            />
          ),
      )}
      {step === last && (
        <EntrySummary
          entry={form}
          title={t("review.title")}
          description={t("review.desc", {
            name: playerLabel({ name: form.name.trim(), alliance: form.alliance.trim() }),
            id: gameId,
          })}
        />
      )}

      <div className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t bg-background/90 px-4 py-3 backdrop-blur-md sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        {step === last && (
          <p className="flex items-center gap-1.5 text-xs font-medium text-warning">
            <TriangleAlert className="size-3.5 shrink-0" />
            {t("final.line")}
          </p>
        )}
        <div className="flex gap-2">
          {step > 0 && (
            <Button type="button" variant="outline" className="h-12 px-5 text-base" onClick={() => go(step - 1)}>
              <ArrowLeft data-icon="inline-start" />
              {t("step.back")}
            </Button>
          )}
          <Button type="submit" className="h-12 flex-1 text-base sm:flex-none sm:px-8" disabled={saving}>
            {step === last
              ? t("action.signUp")
              : step === 0 && !verified
                ? saving
                  ? t("lookup.checking")
                  : t("lookup.check")
                : t("step.next", { step: steps[step + 1] })}
            {step < last && (step > 0 || verified) && <ArrowRight data-icon="inline-end" />}
            {step === 0 && !verified && <Search data-icon="inline-end" />}
          </Button>
        </div>
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirm.title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("confirm.desc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("confirm.back")}</AlertDialogCancel>
            <AlertDialogAction disabled={saving} onClick={submit}>
              {saving ? t("action.saving") : t("confirm.submit")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </form>
  );
}

type LookupResult = {
  status: "ok" | "not_found" | "wrong_kingdom" | "wrong_alliance" | "pending" | "error";
  name?: string;
  alliance?: string;
  tcLevel?: number;
  kid?: number;
};

// Step 1: the player types only their game ID. Name, alliance and Town Center level come from the game.
// The game ID field. Typing a name instead searches our alliances' members, so players who
// don't know their ID can tap their name.
function IdCheck({
  title,
  value,
  onChange,
  onPick,
  result,
  message,
  checking,
}: {
  title?: string;
  message?: string | null;
  value: string;
  onChange: (value: string) => void;
  onPick: (gameId: string) => void;
  result: LookupResult | null;
  checking: boolean;
}) {
  const { t } = useLanguage();
  const text = value.trim();
  const isName = text.length >= 2 && !/^\d+$/.test(text);
  const matches = useQuery(api.kvk.lookup.searchMembers, isName ? { query: text } : "skip");
  const problem =
    message ??
    (result && result.status !== "ok"
      ? {
          not_found: t("lookup.notFound"),
          wrong_kingdom: t("lookup.wrongKingdom", { kid: result.kid ?? "?", ours: KINGDOM_ID }),
          wrong_alliance: t("lookup.wrongAlliance", { alliance: result.alliance || "—", alliances: ALLIANCES.join(", ") }),
          pending: t("lookup.pending"),
          error: t("lookup.error"),
        }[result.status]
      : null);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-3 text-base">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
            1
          </span>
          {title ?? t("details.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="game-id">{t("field.gameId")}</Label>
          <Input
            id="game-id"
            required
            maxLength={40}
            autoComplete="off"
            placeholder={t("field.gameIdPlaceholder")}
            value={value}
            disabled={checking}
            onChange={(e) => onChange(e.target.value)}
            className="h-11 text-base"
          />
        </div>
        {isName && matches !== undefined && (
          <div className="flex flex-col gap-2">
            {matches.length > 0 ? (
              <>
                <p className="text-xs text-muted-foreground">{t("lookup.tapYou")}</p>
                <ul className="flex flex-col divide-y rounded-lg border">
                  {matches.map((m) => (
                    <li key={m.gameId}>
                      <button
                        type="button"
                        disabled={checking}
                        onClick={() => onPick(m.gameId)}
                        className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/50 disabled:opacity-50"
                      >
                        <span className="flex min-w-0 flex-1 flex-col">
                          <PlayerName player={m} className="max-w-full font-medium" />
                          <span className="font-mono text-xs text-muted-foreground">ID {m.gameId}</span>
                        </span>
                        <span className="shrink-0 font-mono text-xs text-muted-foreground">
                          {m.tcLevel ? tcLabel(m.tcLevel) : ""}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t("lookup.noNameMatch")}</p>
            )}
          </div>
        )}
        {result?.status === "ok" && (
          <div className="flex items-center gap-3 rounded-lg border border-success/40 bg-success/10 p-3">
            <CircleCheck className="size-5 shrink-0 text-success" />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">{t("lookup.found")}</p>
              <PlayerName player={{ name: result.name ?? "", alliance: result.alliance ?? "" }} className="max-w-full font-semibold" />
            </div>
            <span className="shrink-0 rounded-md bg-muted px-2 py-1 font-mono text-xs font-semibold">
              {result.tcLevel ? tcLabel(result.tcLevel) : "—"}
            </span>
          </div>
        )}
        {problem && (
          <div className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
            <p>{problem}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
