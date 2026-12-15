import type { Metadata } from "next";
import { AdminTransfersPage } from "@/components/kvk/admin-transfers";

// Admin pages show nothing until the browser has the saved password, so the server can't render them
// and Next.js can't check them for instant navigation. This turns that check off for this page.
export const instant = false;

export const metadata: Metadata = { title: "Transfers" };

export default function TransfersPage() {
  return <AdminTransfersPage />;
}
