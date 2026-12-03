import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminTurnsPage } from "@/components/kvk/admin";
import { DAY_KEYS, type DayKey } from "@convex/lib/kvk";

const isDay = (day: string): day is DayKey => (DAY_KEYS as readonly string[]).includes(day);

// Admin pages show nothing until the browser has the saved password, so the server can't render them
// and Next.js can't check them for instant navigation. This turns that check off for this page.
export const instant = false;

export const generateStaticParams = () => DAY_KEYS.map((day) => ({ day }));

export const metadata: Metadata = { title: "Turns" };

export default async function TurnsPage({ params }: PageProps<"/admin/turns/[day]">) {
  const { day } = await params;
  if (!isDay(day)) notFound();
  return <AdminTurnsPage day={day} />;
}
