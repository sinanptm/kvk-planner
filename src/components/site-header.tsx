import { Crown } from "lucide-react";
import Link from "next/link";
import { SiteNav } from "@/components/site-nav";
import { LanguageSwitcher } from "@/components/language-switcher";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-[1800px] flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 min-[360px]:px-4 sm:h-14 sm:flex-nowrap sm:px-6 sm:py-0">
        <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Crown className="size-4.5" />
          </span>
          <span>Kingdom 2323</span>
        </Link>
        {/* On phones the menu gets a row of its own, so every page fits in every language. */}
        <div className="order-last w-full min-w-0 sm:order-none sm:ms-auto sm:w-auto">
          <SiteNav />
        </div>
        <div className="ms-auto sm:ms-0">
          <LanguageSwitcher />
        </div>
      </div>
    </header>
  );
}
