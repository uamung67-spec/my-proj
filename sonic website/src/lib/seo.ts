import type { Metadata } from "next";
import type { SeoPageKey } from "./cms/documents";
import { getDoc, getMedia, type MediaView } from "./content";

export async function getSiteUrl() {
  const seo = await getDoc("seo");
  return (seo.siteUrl || process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
}

export async function buildMetadata(input: {
  path: string;
  page?: SeoPageKey;
  title?: string;
  description?: string;
  seoTitle?: string;
  seoDescription?: string;
  image?: MediaView | null;
  noindex?: boolean;
}): Promise<Metadata> {
  const seo = await getDoc("seo");
  const override = input.page ? seo.pages.find((p) => p.key === input.page) : undefined;
  const title = input.seoTitle || override?.title || input.title || seo.defaultTitle;
  const description = input.seoDescription || override?.description || input.description || seo.defaultDescription;
  const image = input.image ?? (await getMedia(override?.ogImageId ?? seo.ogImageId));
  const canonical = override?.canonical || `${await getSiteUrl()}${input.path}`;
  const noindex = !seo.indexable || input.noindex || override?.noindex;
  return {
    title: input.page === "home" ? { absolute: title } : title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: "SONIC",
      locale: "fa_IR",
      type: "website",
      images: image ? [{ url: image.url }] : undefined,
    },
    twitter: { card: image ? "summary_large_image" : "summary" },
    robots: noindex ? { index: false, follow: false } : { index: true, follow: true },
  };
}
