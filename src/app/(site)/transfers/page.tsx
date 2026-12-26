import type { Metadata } from "next";
import { Suspense } from "react";
import { SaveItems } from "@/components/kvk/save-items";

export const metadata: Metadata = { title: "Transfers" };

export default function TransfersPage() {
  return (
    <Suspense>
      <SaveItems />
    </Suspense>
  );
}
