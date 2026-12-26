import { KvkSignup } from "@/components/kvk/signup";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Kingshot Kingdom 2323 · KvK appointment sign-up",
  fullTitle: true,
  description: "Apply for your KvK appointment in Kingshot Kingdom 2323. Add your speedups and pick the times you can play. It only takes a few minutes.",
  path: "/",
});

export default function HomePage() {
  return <KvkSignup />;
}
