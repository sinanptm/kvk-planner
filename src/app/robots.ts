import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Admin pages and share links are kept out of search by their own noindex tag. They must stay
// allowed here, or search engines could not read that tag.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}
