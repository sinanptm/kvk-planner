"use client";

import { api } from "@convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowRightLeft, CalendarClock, Castle, Copy, Crown, Eye, EyeOff, KeyRound, Pencil, Plus, Shuffle, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { errorMessage } from "@/lib/client";
import { cn } from "@/lib/utils";
import { accessLabel, useAdmin } from "./admin-frame";
import { ConfirmButton } from "./confirm-button";

export type AccessKey = NonNullable<FunctionReturnType<typeof api.kvk.access.list>>[number];
type Area = "appointments" | "battle" | "transfer" | "nap";

const AREAS: { key: Area; icon: LucideIcon; title: string; text: string }[] = [
  { key: "appointments", icon: CalendarClock, title: "Appointments", text: "Sign-ups, prep turns, players and what players see." },
  { key: "battle", icon: Castle, title: "Castle battle", text: "Teams, troop ratios and heroes." },
  { key: "transfer", icon: ArrowRightLeft, title: "Transfers", text: "Players moving into our kingdom." },
  { key: "nap", icon: TriangleAlert, title: "Warnings", text: "Players warned for event spending." },
];

export type AccessActions = {
  add: (key: { name: string; newPassword: string } & Record<Area, boolean>) => Promise<unknown>;
  update: (key: AccessKey, change: { name?: string; newPassword?: string } & Partial<Record<Area, boolean>>) => Promise<unknown>;
  remove: (key: AccessKey) => Promise<unknown>;
};

export function AdminAccessPage() {
  const { password, data, setPassword } = useAdmin();
  const keys = useQuery(api.kvk.access.list, data.access.owner ? { password } : "skip");
  const add = useMutation(api.kvk.access.add);
  const update = useMutation(api.kvk.access.update);
  const remove = useMutation(api.kvk.access.remove);

  if (!data.access.owner) return <p className="text-sm text-muted-foreground">Only the main admin can manage access.</p>;
  if (keys === undefined) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (keys === null) return <p className="text-sm text-muted-foreground">Only the main admin can manage access.</p>;

  const actions: AccessActions = {
    add: (key) => add({ password, ...key }),
    update: async (key, change) => {
      await update({ password, id: key.id, envName: key.name, ...change });
      // Changing your own password: stay logged in with the new one.
      if (change.newPassword && key.password === password) setPassword(change.newPassword.trim());
    },
    remove: (key) => remove({ password, id: key.id, envName: key.name }),
  };
  return <AccessView keys={keys} actions={actions} />;
}

export function AccessView({ keys, actions }: { keys: AccessKey[]; actions: AccessActions }) {
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Every password can open the admin pages and look at everything. Turn on what each one may also change. Only you, the
        main admin, can see this page.
      </p>
      {keys.map((key) => (
        <KeyCard key={key.id ?? key.name} item={key} actions={actions} />
      ))}
      <AddKey onAdd={actions.add} />
    </div>
  );
}

function KeyCard({ item, actions }: { item: AccessKey; actions: AccessActions }) {
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState<Area | null>(null);
  const [editing, setEditing] = useState(false);

  const toggle = async (area: Area, on: boolean) => {
    setBusy(area);
    try {
      await actions.update(item, { [area]: on });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(item.password);
      toast.success("Password copied.");
    } catch {
      toast.error("Couldn't copy. Show it and copy it by hand.");
    }
  };

  const Icon = item.owner ? Crown : KeyRound;
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-lg",
              item.owner ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground",
            )}
          >
            <Icon className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{item.name}</p>
            <p className="text-xs text-muted-foreground">{accessLabel(item)}</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <Pencil />
            Edit
          </Button>
          {!item.owner && (
            <ConfirmButton
              size="icon-sm"
              variant="ghost"
              className="text-destructive"
              title={`Remove "${item.name}"?`}
              description="Anyone using this password is logged out and can't open the admin pages again."
              actionLabel="Remove"
              onConfirm={async () => {
                try {
                  await actions.remove(item);
                  toast.success(`"${item.name}" removed.`);
                } catch (err) {
                  toast.error(errorMessage(err));
                }
              }}
            >
              <Trash2 />
            </ConfirmButton>
          )}
        </div>

        <div className="flex items-center gap-2 rounded-lg border bg-muted/30 px-3 py-1.5">
          <code className="min-w-0 flex-1 truncate font-mono text-sm">{shown ? item.password : "•".repeat(10)}</code>
          <Button variant="ghost" size="icon-sm" aria-label={shown ? "Hide password" : "Show password"} onClick={() => setShown(!shown)}>
            {shown ? <EyeOff /> : <Eye />}
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Copy password" onClick={() => void copy()}>
            <Copy />
          </Button>
        </div>

        {item.owner ? (
          <p className="text-xs text-muted-foreground">Can change everything and manage passwords.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {AREAS.map(({ key, icon: AreaIcon, title, text }) => (
              <label key={key} className="flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5">
                <AreaIcon className={cn("size-4 shrink-0", item[key] ? "text-success" : "text-muted-foreground")} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{title}</span>
                  <span className="block text-xs text-muted-foreground">{text}</span>
                </span>
                <Switch
                  checked={item[key]}
                  disabled={busy !== null}
                  onCheckedChange={(on) => void toggle(key, on)}
                  aria-label={`${item.name} can change ${title}`}
                />
              </label>
            ))}
          </div>
        )}
      </CardContent>
      <EditKey item={item} open={editing} onOpenChange={setEditing} onSave={(change) => actions.update(item, change)} />
    </Card>
  );
}

// A random password that is easy to read out: no 0/O or 1/l.
function randomPassword() {
  const chars = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function PasswordInput({ id, value, onChange, placeholder }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="flex gap-2">
      <Input
        id={id}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        className="font-mono"
        onChange={(e) => onChange(e.target.value)}
      />
      <Button type="button" variant="outline" onClick={() => onChange(randomPassword())}>
        <Shuffle />
        Random
      </Button>
    </div>
  );
}

function EditKey({
  item,
  open,
  onOpenChange,
  onSave,
}: {
  item: AccessKey;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (change: { name?: string; newPassword?: string }) => Promise<unknown>;
}) {
  const [name, setName] = useState(item.name);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [openedFor, setOpenedFor] = useState(false);
  if (open !== openedFor) {
    setOpenedFor(open);
    if (open) {
      setName(item.name);
      setPw("");
    }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave({
        ...(name.trim() !== item.name && { name }),
        ...(pw.trim() && { newPassword: pw }),
      });
      toast.success(pw.trim() ? "Password changed." : "Saved.");
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-4 p-5">
        <div className="flex flex-col gap-1">
        <DialogTitle>Edit {item.name}</DialogTitle>
        <DialogDescription>
          {item.owner
            ? "This is your password. After a change, use the new one to log in on other devices."
            : "Whoever uses this password must log in again with the new one."}
        </DialogDescription>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="key-name">Name</Label>
            <Input id="key-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="key-password">New password</Label>
            <PasswordInput id="key-password" value={pw} onChange={setPw} placeholder="Leave empty to keep it" />
          </div>
          <div className="flex justify-end gap-2">
            <DialogClose render={<Button type="button" variant="ghost" />}>Cancel</DialogClose>
            <Button type="submit" disabled={busy || !name.trim()}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AddKey({ onAdd }: { onAdd: AccessActions["add"] }) {
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [areas, setAreas] = useState<Record<Area, boolean>>({ appointments: false, battle: false, transfer: false, nap: false });
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onAdd({ name, newPassword: pw, ...areas });
      toast.success(`"${name.trim()}" added.`);
      setName("");
      setPw("");
      setAreas({ appointments: false, battle: false, transfer: false, nap: false });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card size="sm" className="border-dashed">
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <p className="flex items-center gap-2 font-semibold">
            <Plus className="size-4 text-primary" />
            Add a password
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-key-name">Name</Label>
              <Input
                id="new-key-name"
                value={name}
                maxLength={40}
                placeholder="e.g. R4 team, Battle lead"
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-key-password">Password</Label>
              <PasswordInput id="new-key-password" value={pw} onChange={setPw} placeholder="At least 6 characters" />
            </div>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {AREAS.map(({ key, title }) => (
              <label key={key} className="flex cursor-pointer items-center gap-2 text-sm">
                <Switch checked={areas[key]} onCheckedChange={(on) => setAreas({ ...areas, [key]: on })} />
                Can change {title.toLowerCase()}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">With all off, this password can only look.</p>
          <Button type="submit" className="self-start" disabled={busy || !name.trim() || pw.trim().length < 6}>
            Add password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
