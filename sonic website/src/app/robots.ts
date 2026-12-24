import type { MetadataRoute } from "next";
import { getDoc } from "@/lib/content";
import { getSiteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const [seo, siteUrl] = await Promise.all([getDoc("seo"), getSiteUrl()]);
  return {
    rules: seo.indexable
      ? { userAgent: "*", allow: "/", disallow: ["/admin", "/api", ...seo.robotsDisallow.filter((p) => p.startsWith("/"))] }
      : { userAgent: "*", disallow: "/" },
    sitemap: siteUrl ? `${siteUrl}/sitemap.xml` : undefined,
  };
}
