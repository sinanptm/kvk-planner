"use client";

import { api } from "@convex/_generated/api";
import { useConvex, useQuery } from "convex/react";
import {
  Castle,
  Crown,
  ArrowRightLeft,
  ExternalLink,
  Eye,
  FlaskConical,
  Hammer,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  RotateCcw,
  ShieldCheck,
  Swords,
  TriangleAlert,
  Trophy,
  UserRoundCog,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage, useStoredString } from "@/lib/client";
import { DAYS, SLOTS, type DayKey } from "@/lib/kvk";
import { cn } from "@/lib/utils";
import type { Dashboard } from "./admin";
import { PasswordExpired } from "./password-expired";

type Admin = {
  password: string;
  data: Dashboard;
  logout: () => void;
  // Keeps the main admin logged in after they change their own password.
  setPassword: (password: string) => void;
};
const AdminContext = createContext<Admin | null>(null);

// The logged-in admin and the dashboard data every admin page shares.
export function useAdmin() {
  const admin = useContext(AdminContext);
  if (!admin) throw new Error("useAdmin is used outside the admin pages.");
  return admin;
}

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  // Shown in the top bar.
  title: string;
  description: string;
  // A small number on the right of the link.
  count?: (data: Dashboard) => string | number;
  // Only the main admin sees it.
  ownerOnly?: boolean;
};

const dayItem = (day: DayKey, icon: LucideIcon): NavItem => ({
  href: `/admin/turns/${day}`,
  label: `${DAYS[day].label} · ${DAYS[day].title}`,
  icon,
  title: `${DAYS[day].label} turns`,
  description: `${DAYS[day].title}: assign the ${DAYS[day].position} turns.`,
  count: (data) =>
    data.settings.openDays.includes(day) ? `${data.turns.filter((t) => t.day === day).length}/${SLOTS.length}` : "Closed",
});

// Every admin page. A new page only needs a line here and a route under src/app/admin.
const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "KvK prep",
    items: [
      {
        href: "/admin",
        label: "Overview",
        icon: LayoutDashboard,
        title: "Overview",
        description: "Sign-ups, the schedule, players and who hasn't signed up.",
        count: (data) => data.players.length,
      },
      dayItem("d1", Hammer),
      dayItem("d2", FlaskConical),
      dayItem("d4", Swords),
    ],
  },
  {
    group: "Battle",
    items: [
      {
        href: "/admin/castle",
        label: "Castle battle",
        icon: Castle,
        title: "Castle battle",
        description: "Saturday, 12:00 to 17:00 UTC. Teams for the castle and turrets.",
      },
      {
        href: "/admin/heroes",
        label: "Heroes",
        icon: UserRoundCog,
        title: "Heroes",
        description: "Heroes for rally and garrison joiners.",
      },
    ],
  },
  {
    group: "Kingdom",
    items: [
      {
        href: "/admin/transfers",
        label: "Transfers",
        icon: ArrowRightLeft,
        title: "Kingdom transfer",
        description: "Players moving into our kingdom: power, server, invite and status.",
      },
      {
        href: "/admin/kingdoms",
        label: "Kingdom ranking",
        icon: Trophy,
        title: "Kingdom ranking",
        description: "How every kingdom in our transfer group ranks, and how it changes.",
      },
      {
        href: "/admin/warnings",
        label: "Warnings",
        icon: TriangleAlert,
        title: "Warnings",
        description: "Players who spent more than allowed on events.",
      },
    ],
  },
  {
    group: "Settings",
    items: [
      {
        href: "/admin/access",
        label: "Access",
        icon: ShieldCheck,
        title: "Access",
        description: "Admin passwords and what each one can change.",
        ownerOnly: true,
      },
      {
        href: "/admin/reset",
        label: "Reset KvK",
        icon: RotateCcw,
        title: "Reset KvK",
        description: "Clear the last KvK's sign-ups, turns and teams before a new one.",
        ownerOnly: true,
      },
    ],
  },
];

// What a password may change, in a few words.
export function accessLabel(access: Dashboard["access"]) {
  if (access.owner) return "Main admin";
  const areas = [
    access.appointments && "Appointments",
    access.battle && "Castle battle",
    access.transfer && "Transfers",
    access.nap && "Warnings",
  ].filter(Boolean);
  if (areas.length === 4) return "Can edit all";
  return areas.length ? areas.join(", ") : "View only";
}

const ALL_ITEMS = NAV.flatMap((g) => g.items);

// Admin pages: login first, then a sidebar on the left and the page on the right.
// Admin is English only, so it stays left to right even in Arabic.
export function AdminFrame({ children }: { children: ReactNode }) {
  const [password, setPassword] = useStoredString("kvk:adminPassword");
  if (password === undefined) return null;
  if (!password)
    return (
      <div dir="ltr" className="flex min-h-dvh flex-col items-center justify-center gap-6 p-4">
        <Brand />
        <AdminLogin onLogin={setPassword} />
        <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
          Back to the sign-up page
        </Link>
      </div>
    );
  return (
    <LoggedIn password={password} logout={() => setPassword(null)} setPassword={setPassword}>
      {children}
    </LoggedIn>
  );
}

function LoggedIn({
  password,
  logout,
  setPassword,
  children,
}: {
  password: string;
  logout: () => void;
  setPassword: (password: string) => void;
  children: ReactNode;
}) {
  const data = useQuery(api.kvk.admin.dashboard, { password });
  return (
    <FrameView password={password} data={data} logout={logout} setPassword={setPassword}>
      {children}
    </FrameView>
  );
}

// The sidebar, top bar and page, for any dashboard data (undefined while loading, null for a stale password).
export function FrameView({
  password,
  data,
  logout,
  setPassword = () => {},
  children,
}: {
  password: string;
  data: Dashboard | null | undefined;
  logout: () => void;
  setPassword?: (password: string) => void;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const page = ALL_ITEMS.find((item) => item.href === pathname);

  // The phone menu closes when a page opens.
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setMenuOpen(false);
  }

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const sidebar = <Sidebar pathname={pathname} data={data ?? null} logout={logout} />;

  return (
    <div dir="ltr" className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 border-r border-sidebar-border bg-sidebar lg:block">
        {sidebar}
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-black/60"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-sidebar-border bg-sidebar shadow-xl">
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur-md lg:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="-ml-2 lg:hidden"
            aria-label="Open menu"
            onClick={() => setMenuOpen(true)}
          >
            <Menu />
          </Button>
          <div className="flex min-w-0 flex-1 items-baseline gap-3">
            <h1 className="truncate text-base font-semibold">{page?.title ?? "Admin"}</h1>
            {page && <p className="hidden truncate text-sm text-muted-foreground md:block">{page.description}</p>}
          </div>
          {data && !data.access.owner && (
            <span
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300"
              title="You can look at everything. The main admin decides what you can change."
            >
              <Eye className="size-3.5" />
              {accessLabel(data.access)}
            </span>
          )}
        </header>
        <main className="flex min-w-0 flex-1 flex-col gap-4 p-4 lg:p-6">
          {data === undefined ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : data === null ? (
            <PasswordExpired onLogout={logout} />
          ) : (
            <AdminContext.Provider value={{ password, data, logout, setPassword }}>{children}</AdminContext.Provider>
          )}
        </main>
      </div>
    </div>
  );
}

function Brand() {
  return (
    <span className="flex items-center gap-2.5 font-semibold tracking-tight">
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <Crown className="size-4.5" />
      </span>
      2323 Admin
    </span>
  );
}

function Sidebar({ pathname, data, logout }: { pathname: string; data: Dashboard | null; logout: () => void }) {
  return (
    <div className="flex h-full flex-col text-sidebar-foreground">
      <div className="flex h-14 shrink-0 items-center border-b border-sidebar-border px-4">
        <Brand />
      </div>
      <nav aria-label="Admin pages" className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-4">
        {NAV.map(({ group, items }) => {
          const shown = items.filter((item) => !item.ownerOnly || data?.access.owner);
          if (shown.length === 0) return null;
          return (
          <div key={group} className="flex flex-col gap-0.5">
            <p className="px-2 pb-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{group}</p>
            {shown.map((item) => {
              const on = item.href === pathname;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex h-9 items-center gap-2.5 rounded-lg px-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-sidebar-ring/50",
                    on
                      ? "bg-sidebar-accent text-sidebar-accent-foreground"
                      : "text-muted-foreground hover:bg-white/5 hover:text-sidebar-foreground",
                  )}
                >
                  <Icon className={cn("size-4 shrink-0", on && "text-sidebar-primary")} />
                  <span className="truncate">{item.label}</span>
                  {data && item.count && (
                    <span className="ml-auto font-mono text-[11px] text-muted-foreground">{item.count(data)}</span>
                  )}
                </Link>
              );
            })}
          </div>
          );
        })}
      </nav>
      <div className="flex shrink-0 flex-col gap-0.5 border-t border-sidebar-border p-3">
        {data && (
          <p className="flex items-center gap-2 px-2 pb-1 text-xs text-muted-foreground">
            <span
              className={cn("size-2 rounded-full", data.settings.signupsOpen ? "bg-success" : "bg-destructive")}
              aria-hidden
            />
            Sign-ups {data.settings.signupsOpen ? "open" : "closed"}
            <span className="ml-auto">{accessLabel(data.access)}</span>
          </p>
        )}
        <Link
          href="/"
          className="flex h-9 items-center gap-2.5 rounded-lg px-2 text-sm font-medium text-muted-foreground outline-none hover:bg-white/5 hover:text-sidebar-foreground focus-visible:ring-3 focus-visible:ring-sidebar-ring/50"
        >
          <ExternalLink className="size-4" />
          Public site
        </Link>
        <button
          type="button"
          onClick={logout}
          className="flex h-9 items-center gap-2.5 rounded-lg px-2 text-left text-sm font-medium text-destructive outline-none hover:bg-destructive/10 focus-visible:ring-3 focus-visible:ring-sidebar-ring/50"
        >
          <LogOut className="size-4" />
          Log out
        </button>
      </div>
    </div>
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
