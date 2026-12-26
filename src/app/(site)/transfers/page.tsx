import { Suspense } from "react";
import { SaveItems } from "@/components/kvk/save-items";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Save your items until transfers",
  description: "Kingshot Kingdom 2323 transfer guide: which items to save before the kingdom transfer, what you can still use, and why it helps us.",
  path: "/transfers",
});

export default function TransfersPage() {
  return (
    <Suspense>
      <SaveItems />
    </Suspense>
  );
}
