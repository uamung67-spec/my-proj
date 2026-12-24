/* Server-side loaders for the public site. Preview mode overlays drafts for signed-in admins only. */
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "@/db";
import {
  documents,
  faqs,
  mediaAssets,
  navItems,
  posts,
  processSteps,
  projectCategories,
  projects,
  serviceCategories,
  services,
  statistics,
  teamMembers,
  testimonials,
  type LinkItem,
  type TitleDescription,
} from "@/db/schema";
import { getCurrentAdmin, PREVIEW_COOKIE } from "@/lib/auth/session";
import { DOCUMENTS, type DocumentDataMap, type DocumentKey } from "@/lib/cms/documents";

export const isPreview = cache(async () => {
  if ((await cookies()).get(PREVIEW_COOKIE)?.value !== "1") return false;
  return Boolean(await getCurrentAdmin());
});

const loadDocument = cache(async (key: DocumentKey) => {
  const [row] = await db.select().from(documents).where(eq(documents.key, key)).limit(1);
  const value = (await isPreview()) && row?.draft ? row.draft : row?.published;
  return { ...DOCUMENTS[key].defaults, ...(value ?? {}) };
});

export async function getDoc<K extends DocumentKey>(key: K) {
  return (await loadDocument(key)) as unknown as DocumentDataMap[K];
}

/* ───────────── Media ───────────── */

export type MediaView = {
  id: number;
  url: string;
  srcSet?: string;
  alt: string;
  width: number | null;
  height: number | null;
  kind: string;
  mime: string;
};

export function toMediaView(asset: typeof mediaAssets.$inferSelect): MediaView {
  const url = `/media/${asset.id}/${asset.filename}`;
  const srcSet =
    asset.variants.length && asset.width
      ? [...asset.variants.map((w) => `${url}?w=${w} ${w}w`), `${url} ${asset.width}w`].join(", ")
      : undefined;
  return { id: asset.id, url, srcSet, alt: asset.alt, width: asset.width, height: asset.height, kind: asset.kind, mime: asset.mime };
}

export async function getMediaMap(ids: (number | null | undefined)[]) {
  const wanted = [...new Set(ids.filter((id): id is number => typeof id === "number"))];
  if (!wanted.length) return new Map<number, MediaView>();
  const rows = await db.select().from(mediaAssets).where(inArray(mediaAssets.id, wanted));
  return new Map(rows.map((row) => [row.id, toMediaView(row)]));
}

export async function getMedia(id: number | null | undefined) {
  return id ? ((await getMediaMap([id])).get(id) ?? null) : null;
}

/* ───────────── Collections ───────────── */

const statuses = async () => ((await isPreview()) ? ["published", "draft"] : ["published"]) as ("published" | "draft")[];

async function overlay<T extends { draft?: Record<string, unknown> | null; publishedAt?: Date | null }>(rows: T[]) {
  if (!(await isPreview())) return rows;
  return rows.map((row) => {
    if (!row.draft) return row;
    const merged = { ...row, ...row.draft } as T;
    merged.publishedAt = merged.publishedAt ? new Date(merged.publishedAt) : row.publishedAt;
    return merged;
  });
}

export type ProjectView = {
  id: number;
  title: string;
  slug: string;
  summary: string;
  description: string;
  platform: string;
  accent: string;
  category: { title: string; slug: string } | null;
  cover: MediaView | null;
  logo: MediaView | null;
  gallery: MediaView[];
  video: MediaView | null;
  videoUrl: string;
  problem: string;
  solution: string;
  features: TitleDescription[];
  steps: TitleDescription[];
  technologies: string[];
  results: string;
  demoUrl: string;
  links: LinkItem[];
  relatedIds: number[];
  serviceIds: number[];
  featured: boolean;
  status: string;
  publishedAt: Date | null;
  sortOrder: number;
  seoTitle: string;
  seoDescription: string;
  ogImage: MediaView | null;
  noindex: boolean;
};

export const getProjects = cache(async (): Promise<ProjectView[]> => {
  const [raw, categories] = await Promise.all([
    db.select().from(projects).where(inArray(projects.status, await statuses())).orderBy(asc(projects.sortOrder), desc(projects.publishedAt)),
    db.select().from(projectCategories),
  ]);
  const rows = await overlay(raw);
  const media = await getMediaMap(rows.flatMap((r) => [r.coverId, r.logoId, r.videoId, r.ogImageId, ...(r.gallery ?? [])]));
  const pick = (id: number | null) => (id ? (media.get(id) ?? null) : null);
  return rows.map(({ coverId, logoId, videoId, ogImageId, gallery, categoryId, draft: _draft, createdAt: _c, updatedAt: _u, ...row }) => {
    const category = categories.find((c) => c.id === categoryId);
    return {
      ...row,
      category: category ? { title: category.title, slug: category.slug } : null,
      cover: pick(coverId),
      logo: pick(logoId),
      video: pick(videoId),
      ogImage: pick(ogImageId),
      gallery: (gallery ?? []).map((id) => media.get(id)).filter((m): m is MediaView => Boolean(m)),
    };
  });
});

export type ServiceView = {
  id: number;
  title: string;
  slug: string;
  icon: string;
  category: string | null;
  image: MediaView | null;
  summary: string;
  description: string;
  useCases: string[];
  features: string[];
  steps: TitleDescription[];
  relatedProjectIds: number[];
  seoTitle: string;
  seoDescription: string;
  ogImage: MediaView | null;
  noindex: boolean;
  updatedAt: Date;
};

export const getServices = cache(async (): Promise<ServiceView[]> => {
  const [raw, categories] = await Promise.all([
    db.select().from(services).where(inArray(services.status, await statuses())).orderBy(asc(services.sortOrder), asc(services.id)),
    db.select().from(serviceCategories),
  ]);
  const rows = await overlay(raw);
  const media = await getMediaMap(rows.flatMap((r) => [r.imageId, r.ogImageId]));
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    slug: row.slug,
    icon: row.icon,
    category: categories.find((c) => c.id === row.categoryId)?.title ?? null,
    image: row.imageId ? (media.get(row.imageId) ?? null) : null,
    summary: row.summary,
    description: row.description,
    useCases: row.useCases,
    features: row.features,
    steps: row.steps,
    relatedProjectIds: row.relatedProjectIds,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    ogImage: row.ogImageId ? (media.get(row.ogImageId) ?? null) : null,
    noindex: row.noindex,
    updatedAt: row.updatedAt,
  }));
});

export const getProcessSteps = cache(async () =>
  db.select().from(processSteps).where(inArray(processSteps.status, await statuses())).orderBy(asc(processSteps.sortOrder)),
);

export const getFaqs = cache(async () =>
  db.select().from(faqs).where(inArray(faqs.status, await statuses())).orderBy(asc(faqs.sortOrder)),
);

export const getTestimonials = cache(async () => {
  const rows = await db.select().from(testimonials).where(inArray(testimonials.status, await statuses())).orderBy(asc(testimonials.sortOrder));
  const media = await getMediaMap(rows.map((r) => (r.imageConsent ? r.imageId : null)));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    role: r.role,
    quote: r.quote,
    image: r.imageConsent && r.imageId ? (media.get(r.imageId) ?? null) : null,
  }));
});

export const getTeam = cache(async () => {
  const rows = await db.select().from(teamMembers).where(inArray(teamMembers.status, await statuses())).orderBy(asc(teamMembers.sortOrder));
  const media = await getMediaMap(rows.map((r) => r.imageId));
  return rows.map((r) => ({ ...r, image: r.imageId ? (media.get(r.imageId) ?? null) : null }));
});

export type StatView = { id: number; title: string; value: string; unit: string; description: string };

/** Only real numbers: manual values entered by the owner, or live counts of published content. */
export const getStats = cache(async (): Promise<StatView[]> => {
  const rows = await db.select().from(statistics).where(inArray(statistics.status, await statuses())).orderBy(asc(statistics.sortOrder));
  const [projectList, serviceList] = await Promise.all([getProjects(), getServices()]);
  return rows
    .map((r) => {
      const count = r.source === "projects" ? projectList.length : r.source === "services" ? serviceList.length : null;
      const value = count === null ? r.value.trim() : count > 0 ? String(count) : "";
      return { id: r.id, title: r.title, value, unit: r.unit, description: r.description };
    })
    .filter((r) => r.value);
});

export const getPosts = cache(async () => {
  const raw = await db.select().from(posts).where(inArray(posts.status, await statuses())).orderBy(desc(posts.publishedAt), desc(posts.id));
  const rows = await overlay(raw);
  const media = await getMediaMap(rows.flatMap((r) => [r.coverId, r.ogImageId]));
  return rows.map((r) => ({
    ...r,
    cover: r.coverId ? (media.get(r.coverId) ?? null) : null,
    ogImage: r.ogImageId ? (media.get(r.ogImageId) ?? null) : null,
  }));
});

export const getNav = cache(async (location: "header" | "footer") =>
  db
    .select({ id: navItems.id, label: navItems.label, href: navItems.href })
    .from(navItems)
    .where(and(eq(navItems.location, location), inArray(navItems.status, await statuses())))
    .orderBy(asc(navItems.sortOrder)),
);
