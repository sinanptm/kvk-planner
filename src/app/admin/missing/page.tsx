import type { Metadata } from "next";
import { AdminMissingPage } from "@/components/kvk/admin";

export const metadata: Metadata = { title: "Not signed up" };

export default function MissingPage() {
  return <AdminMissingPage />;
}
