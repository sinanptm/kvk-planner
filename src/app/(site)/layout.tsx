import { SiteHeader } from "@/components/site-header";

// The public pages: sign-up and schedule, under the site header.
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-[1800px] flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10">{children}</main>
    </>
  );
}
