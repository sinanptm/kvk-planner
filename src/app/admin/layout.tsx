import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminFrame } from "@/components/kvk/admin-frame";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" }, robots: { index: false } };

// Every admin page sits in the dashboard frame: login, sidebar and top bar.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense>
      <AdminFrame>{children}</AdminFrame>
    </Suspense>
  );
}
