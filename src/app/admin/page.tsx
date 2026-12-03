import type { Metadata } from "next";
import { AdminOverview } from "@/components/kvk/admin";

export const metadata: Metadata = { title: "Overview" };

export default function AdminPage() {
  return <AdminOverview />;
}
