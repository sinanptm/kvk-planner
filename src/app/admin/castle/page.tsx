import type { Metadata } from "next";
import { AdminCastlePage } from "@/components/kvk/admin";

export const metadata: Metadata = { title: "Castle battle" };

export default function CastlePage() {
  return <AdminCastlePage />;
}
