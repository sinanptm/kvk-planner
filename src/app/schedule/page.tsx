import type { Metadata } from "next";
import { Suspense } from "react";
import { PublicSchedule } from "@/components/kvk/public-schedule";

export const metadata: Metadata = { title: "Schedule" };

export default function SchedulePage() {
  return (
    <Suspense>
      <PublicSchedule />
    </Suspense>
  );
}
