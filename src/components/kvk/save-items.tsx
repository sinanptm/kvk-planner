"use client";

import { ArrowRight, Ban, CalendarDays, CircleCheck, Gift, Hourglass, Info, PartyPopper, Trophy, UserPlus } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// Items that raise a player's migrant (transfer) score, the ones that raise it most first.
// Based on MightPulse's estimate (mightpulse.com/blog/kingdom-transfer), checked against our own players.
const SAVE: { image: string; label: TranslationKey }[] = [
  { image: "charms", label: "save.charms" },
  { image: "governor-gear", label: "save.gear" },
  { image: "pets", label: "save.pets" },
  { image: "hero-gear", label: "save.heroGear" },
  { image: "research", label: "save.research" },
  { image: "masters", label: "save.masters" },
];

// What each kind of kingdom may do in a transfer (Century Games, MightPulse and Kingshot Optimizer guides).
// The power caps are MightPulse's for kingdoms about 176 days old; ours opened on 12 July 2026.
const RANKS: { label: TranslationKey; ordinary: number; leading: number }[] = [
  { label: "save.rank.special", ordinary: 3, leading: 0 },
  { label: "save.rank.normal", ordinary: 35, leading: 20 },
  { label: "save.rank.places", ordinary: 55, leading: 30 },
  { label: "save.rank.cap", ordinary: 195_000_000, leading: 97_500_000 },
];

const WHY = [
  { icon: PartyPopper, label: "save.why.spend" },
  { icon: UserPlus, label: "save.why.players" },
  { icon: Trophy, label: "save.why.win" },
] as const;

function ItemImage({ name, className }: { name: string; className?: string }) {
  // The name is always written next to the picture, or in the text beside it.
  return <Image src={`/items/${name}.webp`} alt="" width={160} height={160} className={cn("shrink-0 object-contain", className)} />;
}

function TransferDate() {
  const { t } = useLanguage();
  return (
    <span className="flex w-fit items-center gap-2 rounded-full bg-primary px-3 py-1 text-sm font-semibold text-primary-foreground">
      <CalendarDays className="size-4 shrink-0" />
      {t("save.date")}
    </span>
  );
}

// Tells players what to save until the kingdom transfer, so our kingdom doesn't become a Leading one.
export function SaveItems() {
  const { t } = useLanguage();
  return (
    <div className="flex w-full max-w-4xl flex-col gap-5 self-center">
      <PageHeader eyebrow={t("save.eyebrow")} title={t("save.title")} />
      <TransferDate />
      <section className="flex flex-col gap-3 rounded-xl border border-destructive/50 bg-destructive/10 p-3 sm:p-4">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Ban className="size-5 shrink-0 text-destructive" />
          {t("save.dont")}
        </h2>
        <ul className="grid grid-cols-3 gap-2 sm:gap-3">
          {SAVE.map(({ image, label }) => (
            <li key={image} className="flex flex-col items-center gap-2 rounded-lg bg-card px-1 py-3 text-center">
              <ItemImage name={image} className="size-14 sm:size-20" />
              <p className="w-full text-xs leading-tight font-semibold break-words sm:text-base">{t(label)}</p>
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-3 rounded-xl border border-warning/50 bg-warning/10 p-3 sm:p-4">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Hourglass className="size-5 shrink-0 text-warning" />
          {t("save.tc.title")}
        </h2>
        <div className="flex items-center gap-3 sm:gap-4">
          <span className="flex shrink-0 flex-col sm:flex-row">
            <ItemImage name="town-center" className="size-14 sm:size-20" />
            <ItemImage name="truegold" className="size-14 sm:size-20" />
          </span>
          <p className="text-sm sm:text-base">{t("save.tc.desc")}</p>
        </div>
      </section>
      <WhyWeSave />
      <section className="flex flex-col gap-3 rounded-xl border border-success/50 bg-success/10 p-3 sm:p-4">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Gift className="size-5 shrink-0 text-success" />
          {t("save.why.title")}
        </h2>
        <ul className="flex flex-col gap-2.5 text-sm sm:text-base">
          {WHY.map(({ icon: Icon, label }) => (
            <li key={label} className="flex items-start gap-3">
              <Icon className="mt-0.5 size-5 shrink-0 text-success" />
              {t(label)}
            </li>
          ))}
        </ul>
      </section>
      <p className="flex items-center gap-3 rounded-xl border bg-card p-3 text-sm font-medium sm:text-base">
        <ItemImage name="troops" className="size-12" />
        {t("save.troops")}
      </p>
    </div>
  );
}

// An Ordinary and a Leading kingdom side by side.
function WhyWeSave() {
  const { t, lang } = useLanguage();
  // Short in each language: 97.5M, 9750万.
  const short = new Intl.NumberFormat(lang === "ar" ? "ar-u-nu-latn" : lang, { notation: "compact", maximumFractionDigits: 1 });
  const number = (n: number) => (lang === "zh" && n > 1e8 ? `${n / 1e8}亿` : short.format(n));
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:p-4">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <Info className="size-5 shrink-0 text-primary" />
        {t("save.rank.title")}
      </h2>
      <p className="text-sm sm:text-base">{t("save.rank.desc")}</p>
      <table className="w-full table-fixed text-sm sm:text-base">
        <thead>
          <tr>
            <td className="w-2/5" />
            <th scope="col" className="rounded-t-lg bg-success/15 px-1 py-2 font-semibold text-success">
              {t("save.rank.ordinary")}
            </th>
            <th scope="col" className="px-1 py-2 font-semibold text-destructive">
              {t("save.rank.leading")}
            </th>
          </tr>
        </thead>
        <tbody>
          {RANKS.map(({ label, ordinary, leading }) => (
            <tr key={label} className="border-t">
              <th scope="row" className="py-2.5 pe-2 text-start font-medium">
                {t(label)}
              </th>
              <td className="bg-success/15 px-1 text-center text-lg font-bold">{number(ordinary)}</td>
              <td className="px-1 text-center text-lg font-bold text-muted-foreground">{number(leading)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">{t("save.rank.note")}</p>
    </section>
  );
}

// Advice on the construction day of the sign-up: only a Town Center that reaches TG5 is worth its migrant score.
export function TownCenterTip() {
  const { t } = useLanguage();
  return (
    <section className="flex items-center gap-3 rounded-xl border border-warning/50 bg-warning/10 p-3 sm:gap-4 sm:p-4">
      <ItemImage name="town-center" className="size-14 sm:size-20" />
      <div className="flex min-w-0 flex-col gap-2">
        <h2 className="font-bold">{t("save.tg5.title")}</h2>
        <p className="flex items-start gap-2 text-sm sm:text-base">
          <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" />
          {t("save.tg5.yes")}
        </p>
        <p className="flex items-start gap-2 text-sm sm:text-base">
          <Hourglass className="mt-0.5 size-5 shrink-0 text-warning" />
          {t("save.tg5.no")}
        </p>
      </div>
    </section>
  );
}

// The short version on the sign-up page, linking to the full one.
export function SaveItemsNotice() {
  const { t } = useLanguage();
  return (
    <Link
      href="/transfers"
      className="flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 outline-none transition-colors hover:bg-destructive/15 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">{t("save.title")}</span>
        <TransferDate />
      </span>
      <span className="flex gap-1 sm:gap-2">
        {SAVE.map(({ image }) => (
          <ItemImage key={image} name={image} className="size-10 min-w-0 shrink sm:size-12" />
        ))}
      </span>
      <span className="flex flex-col gap-0.5 text-sm">
        <span className="font-medium">{t("save.dont")}</span>
        <span className="text-muted-foreground">{t("save.tc.title")}</span>
      </span>
      <span className="flex items-center gap-1.5 text-sm font-medium">
        {t("save.open")}
        <ArrowRight className="size-4 rtl:rotate-180" />
      </span>
    </Link>
  );
}
