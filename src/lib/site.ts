import type { Metadata } from "next";

export const SITE_URL = "https://kingdom2323.vercel.app";
export const SITE_NAME = "Kingdom 2323";

// Search result and link preview texts for a public page. The preview picture comes from the
// opengraph-image file next to the page. Pass a full title only when it already names the kingdom.
export function pageMetadata({ title, description, path, fullTitle = false }: { title: string; description: string; path: string; fullTitle?: boolean }): Metadata {
  return {
    title: fullTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: SITE_NAME, title, description, url: path },
    twitter: { card: "summary_large_image", title, description },
  };
}
