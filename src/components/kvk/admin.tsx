"use client";

import { api } from "@convex/_generated/api";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { CalendarCheck, CalendarDays, Castle, ClipboardList, Clock, Eye, Lock, LockOpen, X, UserX, Users, type LucideIcon } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { errorMessage } from "@/lib/client";
import { DAYS, DAY_KEYS, SLOTS, dayDate, type DayKey } from "@/lib/kvk";
import { cn } from "@/lib/utils";
import { AdminBattle } from "./admin-battle";
import { AdminDay } from "./admin-day";
import { useAdmin } from "./admin-frame";
import { ConfirmButton } from "./confirm-button";
import { AdminMissing } from "./admin-missing";
import { AdminPlayers } from "./admin-players";

export type Dashboard = NonNullable<FunctionReturnType<typeof api.kvk.admin.dashboard>>;

// "players" and "missing" are tabs here; the day values come from links made before the sidebar.
const TABS = ["players", "missing", "d1", "d2", "d4"] as const;
// Tabs share the width on phones and sit as a compact bar on wide screens.
const TAB_CLASS = "flex-1 gap-1.5 lg:flex-none lg:px-6";

// Sign-ups, the schedule and how full each day is, then the players and who hasn't signed up as tabs.
// One box for the players and one per open day.
const STAT_COLS: Record<number, string> = { 1: "", 2: "grid-cols-3", 3: "lg:grid-cols-4" };

export function AdminOverview() {
  const { password, data } = useAdmin();
  const router = useRouter();
  // The open tab lives in the URL (?tab=missing), so reloads, links and the back button keep it.
  const [tab, setTab] = useQueryState(
    "tab",
    parseAsStringLiteral(TABS).withDefault("players").withOptions({ history: "push" }),
  );
  const oldDay = tab !== "players" && tab !== "missing" ? tab : null;
  useEffect(() => {
    if (oldDay) router.replace(`/admin/turns/${oldDay}`);
  }, [oldDay, router]);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 xl:grid-cols-2">
        <div className="flex flex-col gap-3">
          <SignupsBanner password={password} data={data} />
          <EventDates password={password} data={data} />
        </div>
        <PlayerPageCard password={password} data={data} />
      </div>
      <div className={cn("grid grid-cols-2 gap-3", STAT_COLS[data.settings.openDays.length])}>
        <Stat icon={Users} label="Players signed up" shortLabel="Players" value={data.players.length} />
        {data.settings.openDays.map((day) => {
          const filled = data.turns.filter((t) => t.day === day).length;
          return (
            <Link
              key={day}
              href={`/admin/turns/${day}`}
              className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Stat
                icon={CalendarCheck}
                label={`${DAYS[day].label} · ${DAYS[day].title}`}
                shortLabel={DAYS[day].label}
                value={`${filled}/${SLOTS.length}`}
                progress={filled / SLOTS.length}
              />
            </Link>
          );
        })}
      </div>
      <Tabs value={oldDay ? "players" : tab} onValueChange={(value) => void setTab(value as (typeof TABS)[number])}>
        <TabsList className="w-full group-data-horizontal/tabs:h-10 lg:w-auto lg:self-start">
          <TabsTrigger value="players" className={TAB_CLASS}>
            <Users />
            Players
            <span className="font-mono text-xs text-muted-foreground">{data.players.length}</span>
          </TabsTrigger>
          <TabsTrigger value="missing" className={TAB_CLASS}>
            <UserX />
            Not signed up
          </TabsTrigger>
        </TabsList>
        <TabsContent value="players" className="mt-2">
          <AdminPlayers password={password} data={data} />
        </TabsContent>
        <TabsContent value="missing" className="mt-2">
          <AdminMissing password={password} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export function AdminTurnsPage({ day }: { day: DayKey }) {
  const { password, data } = useAdmin();
  const { busy, setOpen } = useSetDayOpen(password);
  if (!data.settings.openDays.includes(day))
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3">
          <p className="font-semibold">
            {DAYS[day].label} · {DAYS[day].title} is closed
          </p>
          <p className="text-sm text-muted-foreground">
            Players can&apos;t sign up for this day or see it. Sign-ups and turns saved before are kept.
          </p>
          <Button className="h-10" disabled={busy || !data.access.appointments} onClick={() => void setOpen(day, true)}>
            <LockOpen data-icon="inline-start" />
            Open this day
          </Button>
        </CardContent>
      </Card>
    );
  return <AdminDay password={password} day={day} data={data} />;
}

export function AdminCastlePage() {
  const { password, logout } = useAdmin();
  return <AdminBattle password={password} onLogout={logout} />;
}

function Stat({
  icon: Icon,
  label,
  shortLabel,
  value,
  progress,
}: {
  icon: LucideIcon;
  label: string;
  shortLabel: string;
  value: string | number;
  progress?: number;
}) {
  return (
    <Card size="sm" className="h-full transition-colors hover:bg-muted/40">
      <CardContent className="flex h-full flex-col gap-2 sm:gap-3">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs font-medium text-muted-foreground">
            <span className="sm:hidden">{shortLabel}</span>
            <span className="hidden sm:inline">{label}</span>
          </span>
          <span className="hidden size-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary sm:flex">
            <Icon className="size-4" />
          </span>
        </div>
        <span className="font-mono text-xl font-bold sm:text-2xl">{value}</span>
        {progress !== undefined && (
          <div className="mt-auto h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress * 100}%` }} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Says whether players can still sign up, with the button that opens or closes sign-ups.
// Closing stops new player sign-ups only; admins can still add and edit players.
function SignupsBanner({ password, data }: { password: string; data: Dashboard }) {
  const update = useMutation(api.kvk.admin.updateSettings);
  const [busy, setBusy] = useState(false);
  const open = data.settings.signupsOpen;

  const setOpen = async (signupsOpen: boolean) => {
    setBusy(true);
    try {
      await update({ password, signupsOpen });
      toast.success(signupsOpen ? "Sign-ups are open again." : "Sign-ups closed.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl border p-4",
        open ? "border-success/40 bg-success/10" : "border-destructive/40 bg-destructive/10",
      )}
    >
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="flex flex-1 items-center gap-3">
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-full",
            open ? "bg-success/20 text-success" : "bg-destructive/20 text-destructive",
          )}
        >
          {open ? <LockOpen className="size-5" /> : <Lock className="size-5" />}
        </span>
        <div>
          <p className="font-semibold">{open ? "Sign-ups are open" : "Sign-ups are closed"}</p>
          <p className="text-sm text-muted-foreground">
            {open ? "Players can still send entries." : "No new entries. You can still add players here."}
          </p>
        </div>
      </div>
      {open ? (
        <ConfirmButton
          title="Close sign-ups?"
          description="Players won't be able to sign up anymore. You can open sign-ups again at any time."
          actionLabel="Close sign-ups"
          className="h-11 shrink-0 px-5"
          onConfirm={() => setOpen(false)}
        >
          <Lock data-icon="inline-start" />
          Close sign-ups
        </ConfirmButton>
      ) : (
        <Button variant="outline" className="h-11 shrink-0 px-5" disabled={busy} onClick={() => setOpen(true)}>
          <LockOpen data-icon="inline-start" />
          Reopen
        </Button>
      )}
    </div>
      {open && <CloseTimer password={password} closesAt={data.settings.closesAt} />}
    </div>
  );
}

// "2026-11-30T18:00" (as typed in a datetime-local box) read as UTC, in ms.
const fromUtcInput = (value: string) => Date.parse(`${value}:00Z`);
const utcLabel = (ms: number) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(ms) + " UTC";

// Plan when sign-ups close by themselves. The time is typed and shown in UTC.
function CloseTimer({ password, closesAt }: { password: string; closesAt: number | null }) {
  const setCloseTime = useMutation(api.kvk.admin.setCloseTime);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);

  const save = async (next: number | null) => {
    setBusy(true);
    try {
      await setCloseTime({ password, closesAt: next });
      toast.success(next === null ? "Automatic close removed." : `Sign-ups will close ${utcLabel(next)}.`);
      setValue("");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 border-t border-success/20 pt-3">
      {closesAt !== null ? (
        <div className="flex flex-wrap items-center gap-2">
          <Clock className="size-4 shrink-0 text-warning" />
          <p className="flex-1 text-sm">
            Closes automatically <span className="font-mono font-semibold">{utcLabel(closesAt)}</span>
          </p>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => save(null)}>
            <X data-icon="inline-start" />
            Cancel
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            if (value) void save(fromUtcInput(value));
          }}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Label htmlFor="close-at" className="text-xs text-muted-foreground">
              Close automatically at (UTC)
            </Label>
            <Input
              id="close-at"
              type="datetime-local"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="h-9 font-mono [color-scheme:dark]"
            />
          </div>
          <Button type="submit" variant="outline" className="h-9" disabled={busy || !value}>
            <Clock data-icon="inline-start" />
            Set
          </Button>
        </form>
      )}
    </div>
  );
}

// What players see on the public pages, each with its own switch.
function PlayerPageCard({ password, data }: { password: string; data: Dashboard }) {
  const update = useMutation(api.kvk.admin.updateSettings);
  const [busy, setBusy] = useState<string | null>(null);
  const { schedulePublished, showPrep, battlePublished } = data.settings;

  const set = async (key: "schedulePublished" | "showPrep" | "battlePublished", on: boolean, done: string) => {
    setBusy(key);
    try {
      await update({ password, [key]: on });
      toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const rows = [
    {
      key: "schedulePublished" as const,
      icon: CalendarCheck,
      title: "Prep schedule",
      on: schedulePublished,
      onText: "The Schedule page shows every turn.",
      offText: "No turns are shown yet.",
      done: (on: boolean) => (on ? "Schedule published." : "Schedule hidden."),
    },
    {
      key: "showPrep" as const,
      icon: ClipboardList,
      title: "Their prep entry and turns",
      on: showPrep,
      onText: "Players see what they entered and their own turns.",
      offText: "Hidden: prep is over.",
      done: (on: boolean) => (on ? "Players see their prep entry again." : "Prep entries and turns hidden."),
    },
    {
      key: "battlePublished" as const,
      icon: Castle,
      title: "Castle battle team",
      on: battlePublished,
      onText: "Team, host alliance, troop ratios and heroes.",
      offText: "Teams are hidden while you work on them.",
      done: (on: boolean) => (on ? "Players can now see their team." : "Teams hidden from players."),
    },
  ];

  return (
    <Card size="sm" className="h-full">
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Eye className="size-4 text-primary" />
          <p className="font-semibold">What players see</p>
          <Link href="/" className="ml-auto text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
            Open player page
          </Link>
        </div>
        <div className="flex flex-col divide-y rounded-lg border">
          {rows.map(({ key, icon: Icon, title, on, onText, offText, done }) => (
            <label key={key} className="flex cursor-pointer items-center gap-3 px-3 py-2.5">
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-lg",
                  on ? "bg-success/15 text-success" : "bg-muted text-muted-foreground",
                )}
              >
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{title}</span>
                <span className="block text-xs text-muted-foreground">{on ? onText : offText}</span>
              </span>
              <Switch
                checked={on}
                disabled={!(key === "battlePublished" ? data.access.battle : data.access.appointments) || busy !== null}
                onCheckedChange={(next) => void set(key, next, done(next))}
                aria-label={title}
              />
            </label>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

// Opens or closes a prep day, saying what happened.
function useSetDayOpen(password: string) {
  const setDayOpen = useMutation(api.kvk.admin.setDayOpen);
  const [busy, setBusy] = useState(false);
  const setOpen = async (day: DayKey, open: boolean) => {
    setBusy(true);
    try {
      await setDayOpen({ password, day, open });
      toast.success(`${DAYS[day].label} · ${DAYS[day].title} is ${open ? "open" : "closed"}.`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return { busy, setOpen };
}

// Which prep days have appointments, and the date of Day 1, shown to players next to each day so they know when to be online. The other days follow from it.
function EventDates({ password, data }: { password: string; data: Dashboard }) {
  const update = useMutation(api.kvk.admin.updateSettings);
  const { startDate, openDays } = data.settings;
  const { busy, setOpen } = useSetDayOpen(password);

  const save = async (value: string) => {
    // Typing a year digit by digit passes through dates like 0002-11-30; wait for a real one.
    if (!value || value === startDate || Number(value.slice(0, 4)) < 2024) return;
    try {
      await update({ password, startDate: value });
      toast.success(`Day 1 set to ${dayDate(value, "d1", "en", true)}.`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <Card size="sm" className="flex-1">
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
            <CalendarDays className="size-5" />
          </span>
          <div className="min-w-48 flex-1">
            <p className="font-semibold">KvK prep days</p>
            <p className="text-sm text-muted-foreground">
              {startDate ? "Switch off a day you don\u2019t need." : "No date set. Players won\u2019t see dates yet."}
            </p>
          </div>
          <Label className="flex items-center gap-2 text-sm whitespace-nowrap text-muted-foreground">
            Day 1
            <Input
              type="date"
              className="h-10 w-44 [color-scheme:dark]"
              defaultValue={startDate ?? ""}
              key={startDate ?? ""}
              onChange={(e) => void save(e.target.value)}
            />
          </Label>
        </div>
        <div className="flex flex-col divide-y rounded-lg border">
          {DAY_KEYS.map((day) => {
            const open = openDays.includes(day);
            return (
              <label key={day} className="flex cursor-pointer items-center gap-3 px-3 py-2.5">
                <span className={cn("min-w-0 flex-1", !open && "text-muted-foreground")}>
                  <span className="block text-sm font-medium">
                    {DAYS[day].label} · {DAYS[day].title}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {open ? (dayDate(startDate, day, "en", true) ?? "No date yet") : "Closed. Players don\u2019t see this day."}
                  </span>
                </span>
                <Switch
                  checked={open}
                  disabled={!data.access.appointments || busy || (open && openDays.length === 1)}
                  onCheckedChange={(next) => void setOpen(day, next)}
                  aria-label={`Appointments on ${DAYS[day].label}`}
                />
              </label>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
