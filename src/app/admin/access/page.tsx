import type { Metadata } from "next";
import { AdminAccessPage } from "@/components/kvk/admin-access";

// Admin pages show nothing until the browser has the saved password, so the server can't render them
// and Next.js can't check them for instant navigation. This turns that check off for this page.
export const instant = false;

export const metadata: Metadata = { title: "Access" };

export default function AccessPage() {
  return <AdminAccessPage />;
}
