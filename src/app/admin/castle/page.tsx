import type { Metadata } from "next";
import { AdminCastlePage } from "@/components/kvk/admin";

// Admin pages show nothing until the browser has the saved password, so the server can't render them
// and Next.js can't check them for instant navigation. This turns that check off for this page.
export const instant = false;

export const metadata: Metadata = { title: "Castle battle" };

export default function CastlePage() {
  return <AdminCastlePage />;
}
