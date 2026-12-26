import { Suspense } from "react";
import { PublicSchedule, ScheduleHeader } from "@/components/kvk/public-schedule";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "KvK appointment schedule",
  description: "See who has each KvK appointment in Kingshot Kingdom 2323. Search your name and find your turn in UTC and your own time.",
  path: "/schedule",
});

export default function SchedulePage() {
  return (
    <Suspense fallback={<ScheduleHeader />}>
      <PublicSchedule />
    </Suspense>
  );
}
