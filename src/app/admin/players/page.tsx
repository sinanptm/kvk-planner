import type { Metadata } from "next";
import { AdminPlayersPage } from "@/components/kvk/admin";

export const metadata: Metadata = { title: "Players" };

export default function PlayersPage() {
  return <AdminPlayersPage />;
}
