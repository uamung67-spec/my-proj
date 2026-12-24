import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getDoc, getPosts, getProjects, getServices } from "@/lib/content";
import { getSiteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [seo, general, projects, services, posts] = await Promise.all([
    getDoc("seo"),
    getDoc("general"),
    getProjects(),
    getServices(),
    getPosts(),
  ]);
  if (!seo.indexable) return [];
  let base = await getSiteUrl();
  if (!base) {
    const h = await headers();
    base = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  }
  const blocked = new Set(seo.pages.filter((p) => p.noindex).map((p) => p.key));
  const staticPages = (["home", "projects", "services", "about", "brand", "contact", "privacy", "terms", "insights"] as const)
    .filter((key) => !blocked.has(key) && (key !== "insights" || general.blogEnabled))
    .map((key) => ({ url: key === "home" ? `${base}/` : `${base}/${key}` }));
  const item = (prefix: string) => (row: { slug: string; noindex: boolean; publishedAt?: Date | null; updatedAt?: Date; status?: string }) =>
    row.noindex || row.status === "draft"
      ? []
      : [{ url: `${base}${prefix}/${encodeURIComponent(row.slug)}`, lastModified: row.updatedAt ?? row.publishedAt ?? undefined }];
  return [
    ...staticPages,
    ...projects.flatMap(item("/projects")),
    ...services.flatMap(item("/services")),
    ...(general.blogEnabled ? posts.flatMap(item("/insights")) : []),
  ];
}
