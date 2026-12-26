import type { Metadata } from "next";
import { Suspense } from "react";
import { TransferSharePage } from "@/components/kvk/transfer-share";

// A share link from the Transfer admin page, opened by someone in another kingdom. It has its own
// plain layout: our site menu and sign-up are for our kingdom.
const title = "Transfer to Kingdom 2323";
const description = "Add the players from your kingdom who want to transfer to Kingshot Kingdom 2323.";
export const metadata: Metadata = {
  title: { absolute: title },
  description,
  robots: { index: false },
  openGraph: { type: "website", siteName: "Kingdom 2323", title, description },
  twitter: { card: "summary_large_image", title, description },
};

async function Share({ params }: { params: PageProps<"/transfer/[token]">["params"] }) {
  const { token } = await params;
  return <TransferSharePage token={token} />;
}

export default function TransferSharePageRoute({ params }: PageProps<"/transfer/[token]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Share params={params} />
      </Suspense>
    </main>
  );
}
