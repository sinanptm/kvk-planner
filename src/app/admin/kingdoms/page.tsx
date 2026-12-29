import type { Metadata } from "next";
import { AdminKingdomsPage } from "@/components/kvk/admin-kingdoms";

// See admin/transfers/page.tsx: the server can't render admin pages, so this check is off.
export const instant = false;

export const metadata: Metadata = { title: "Kingdom ranking" };

export default function KingdomsPage() {
  return <AdminKingdomsPage />;
}
