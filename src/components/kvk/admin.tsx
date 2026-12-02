"use client";

import { api } from "@convex/_generated/api";
import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { CalendarCheck, CalendarDays, Castle, CircleCheck, Clock, Eye, EyeOff, KeyRound, Lock, LockOpen, Send, LogOut, X, Users, type LucideIcon } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { errorMessage, useStoredString } from "@/lib/client";
import { DAYS, DAY_KEYS, SLOTS, dayDate } from "@/lib/kvk";
import { cn } from "@/lib/utils";
import { AdminBattle } from "./admin-battle";
import { AdminDay } from "./admin-day";
import { ConfirmButton } from "./confirm-button";
import { PasswordExpired } from "./password-expired";
import { AdminMissing } from "./admin-missing";
import { AdminPlayers } from "./admin-players";

export type Dashboard = NonNullable<FunctionReturnType<typeof api.kvk.admin.dashboard>>;

export function KvkAdmin() {
  return (
    <AdminShell title="KvK control room" description="Run sign-ups, assign turns and publish the schedule.">
      {(password, onLogout) => <AdminDashboard password={password} onLogout={onLogout} />}
    </AdminShell>
  );
}

export function CastleAdmin() {
  return (
    <AdminShell title="Castle battle" description="Saturday, 12:00 to 17:00 UTC. Build the teams for the castle and turrets.">
      {(password, onLogout) => <AdminBattle password={password} onLogout={onLogout} />}
    </AdminShell>
  );
}

const SECTIONS = [
  { href: "/admin", label: "Appointments", icon: CalendarDays },
  { href: "/admin/castle", label: "Castle battle", icon: Castle },
] as const;

// Page title, login and the switch between the admin's separate areas.
function AdminShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: (password: string, onLogout: () => void) => ReactNode;
}) {
  const pathname = usePathname();
  const [password, setPassword] = useStoredString("kvk:adminPassword");

  return (
    <>
      <PageHeader eyebrow="Admin" title={title} description={description}>
        {password && (
          <Button
            variant="outline"
            className="h-10 border-destructive/50 px-4 font-medium text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => setPassword(null)}
          >
            <LogOut data-icon="inline-start" />
            Log out
          </Button>
        )}
      </PageHeader>
      {password && (
        <nav aria-label="Admin sections" className="grid grid-cols-2 gap-2 sm:flex">
          {SECTIONS.map(({ href, label, icon: Icon }) => {
            const on = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex h-12 items-center justify-center gap-2 rounded-xl border px-5 text-sm font-semibold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  on ? "border-primary/60 bg-primary/15" : "bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className={cn("size-4.5", on && "text-primary")} />
                {label}
              </Link>
            );
          })}
        </nav>
      )}
      {password === undefined ? null : password ? (
        children(password, () => setPassword(null))
      ) : (
        <AdminLogin onLogin={setPassword} />
      )}
    </>
  );
}

function AdminLogin({ onLogin }: { onLogin: (password: string) => void }) {
  const convex = useConvex();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (await convex.query(api.kvk.admin.verify, { password: value })) onLogin(value);
      else toast.error("Wrong password.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader className="items-center text-center">
        <span className="mx-auto mb-2 flex size-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
          <KeyRound className="size-6" />
        </span>
        <CardTitle className="text-xl">Admin login</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <Label htmlFor="admin-password" className="sr-only">
            Password
          </Label>
          <Input
            id="admin-password"
            type="password"
            placeholder="Password"
            autoComplete="current-password"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="h-11"
          />
          <Button type="submit" className="h-11 text-base" disabled={!value || busy}>
            Log in
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

const ADMIN_TABS = ["d1", "d2", "d4", "players", "missing"] as const;
// Tabs share the width on phones and sit as a compact bar on wide screens.
const TAB_CLASS = "flex-1 gap-1.5 lg:flex-none lg:px-6";

function AdminDashboard({ password, onLogout }: { password: string; onLogout: () => void }) {
  const data = useQuery(api.kvk.admin.dashboard, { password });
  // The open tab lives in the URL (?tab=players), so reloads, links and the back button keep it.
  const [tab, setTab] = useQueryState(
    "tab",
    parseAsStringLiteral(ADMIN_TABS).withDefault("d1").withOptions({ history: "push" }),
  );

  if (data === undefined) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (data === null) return <PasswordExpired onLogout={onLogout} />;

  return (
    <>
      {!data.canEdit && (
        <div className="flex items-center gap-3 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-3">
          <Eye className="size-5 shrink-0 text-sky-400" />
          <p className="text-sm">
            <span className="font-semibold">View only.</span>{" "}
            <span className="text-muted-foreground">
              You can look at everything, but changes are blocked. Only the main admin can assign turns, edit players
              or publish.
            </span>
          </p>
        </div>
      )}
      {/* Phones stack these; wide screens put the three controls in one row and the numbers below. */}
      <div className="grid gap-3 xl:grid-cols-3">
        <SignupsBanner password={password} data={data} />
        <PublishBanner password={password} data={data} />
        <EventDates password={password} data={data} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 xl:col-span-3">
        <Stat icon={Users} label="Players signed up" shortLabel="Players" value={data.players.length} />
        {DAY_KEYS.map((day) => {
          const filled = data.turns.filter((t) => t.day === day).length;
          return (
            <Stat
              key={day}
              icon={CalendarCheck}
              label={`${DAYS[day].label} · ${DAYS[day].title}`}
              shortLabel={DAYS[day].label}
              value={`${filled}/${SLOTS.length}`}
              progress={filled / SLOTS.length}
            />
          );
        })}
      </div>
      </div>
      <Tabs value={tab} onValueChange={(value) => void setTab(value as (typeof ADMIN_TABS)[number])}>
        <TabsList className="w-full group-data-horizontal/tabs:h-10 lg:w-auto lg:self-start">
          {DAY_KEYS.map((day) => (
            <TabsTrigger key={day} value={day} className={TAB_CLASS}>
              {DAYS[day].label}
            </TabsTrigger>
          ))}
          <TabsTrigger value="players" className={TAB_CLASS}>
            Players
            <span className="hidden font-mono text-xs text-muted-foreground sm:inline">{data.players.length}</span>
          </TabsTrigger>
          <TabsTrigger value="missing" className={TAB_CLASS}>
            Missing
          </TabsTrigger>
        </TabsList>
        {DAY_KEYS.map((day) => (
          <TabsContent key={day} value={day} className="mt-4">
            <AdminDay password={password} day={day} data={data} />
          </TabsContent>
        ))}
        <TabsContent value="players" className="mt-4">
          <AdminPlayers password={password} data={data} />
        </TabsContent>
        <TabsContent value="missing" className="mt-4">
          <AdminMissing password={password} />
        </TabsContent>
      </Tabs>
    </>
  );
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
    <Card size="sm">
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
        "flex h-full flex-col gap-3 rounded-xl border p-4",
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

// Says in words whether players can see the schedule, with the one button that changes it.
function PublishBanner({ password, data }: { password: string; data: Dashboard }) {
  const update = useMutation(api.kvk.admin.updateSettings);
  const [busy, setBusy] = useState(false);
  const published = data.settings.schedulePublished;

  const setPublished = async (schedulePublished: boolean) => {
    setBusy(true);
    try {
      await update({ password, schedulePublished });
      toast.success(schedulePublished ? "Schedule published." : "Schedule hidden.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={cn(
        "flex h-full flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center",
        published ? "border-success/40 bg-success/10" : "border-warning/40 bg-warning/10",
      )}
    >
      <div className="flex flex-1 items-center gap-3">
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-full",
            published ? "bg-success/20 text-success" : "bg-warning/20 text-warning",
          )}
        >
          {published ? <CircleCheck className="size-5" /> : <EyeOff className="size-5" />}
        </span>
        <div>
          <p className="font-semibold">{published ? "Schedule is live" : "Schedule is hidden"}</p>
          <p className="text-sm text-muted-foreground">
            {published ? "Players can see the schedule and their own turns." : "Players can\u2019t see any turns yet."}
          </p>
        </div>
      </div>
      {published ? (
        <Button variant="outline" className="h-11 shrink-0 px-5" disabled={busy} onClick={() => setPublished(false)}>
          <EyeOff data-icon="inline-start" />
          Unpublish
        </Button>
      ) : (
        <Button className="h-11 shrink-0 px-6 text-base" disabled={busy} onClick={() => setPublished(true)}>
          <Send data-icon="inline-start" />
          Publish schedule
        </Button>
      )}
    </div>
  );
}

// The date of Day 1, shown to players next to each day so they know when to be online. Day 4 follows from it.
function EventDates({ password, data }: { password: string; data: Dashboard }) {
  const update = useMutation(api.kvk.admin.updateSettings);
  const startDate = data.settings.startDate;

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
    <Card size="sm" className="h-full justify-center">
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center xl:flex-col xl:items-stretch 2xl:flex-row 2xl:items-center">
        <div className="flex flex-1 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
            <CalendarDays className="size-5" />
          </span>
          <div>
            <p className="font-semibold">KvK prep dates</p>
            <p className="text-sm text-muted-foreground">
              {startDate
                ? DAY_KEYS.map((day) => `${DAYS[day].label}: ${dayDate(startDate, day)}`).join(" · ")
                : "Not set. Players won\u2019t see dates yet."}
            </p>
          </div>
        </div>
        <Label className="flex items-center gap-2 text-sm whitespace-nowrap text-muted-foreground">
          Day 1
          <Input
            type="date"
            className="h-10 flex-1 [color-scheme:dark] sm:w-44 sm:flex-none"
            defaultValue={startDate ?? ""}
            key={startDate ?? ""}
            onChange={(e) => void save(e.target.value)}
          />
        </Label>
      </CardContent>
    </Card>
  );
}
