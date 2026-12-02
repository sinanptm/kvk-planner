import type { Metadata } from "next";
import { Suspense } from "react";
import { CastleAdmin } from "@/components/kvk/admin";

export const metadata: Metadata = { title: "Castle battle", robots: { index: false } };

export default function CastlePage() {
  // Admin is English only, so it stays left to right even in Arabic.
  return (
    <div dir="ltr" className="contents">
      <Suspense>
        <CastleAdmin />
      </Suspense>
    </div>
  );
}
