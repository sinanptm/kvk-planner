import type { Metadata } from "next";
import { Suspense } from "react";
import { TransferSharePage } from "@/components/kvk/transfer-share";

// A share link from the Transfer admin page, opened by someone in another kingdom. It has its own
// plain layout: our site menu and sign-up are for our kingdom.
export const metadata: Metadata = { title: "Transfer to Kingdom 2323", robots: { index: false } };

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
