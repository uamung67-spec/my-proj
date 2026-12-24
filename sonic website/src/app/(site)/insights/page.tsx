import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/site/PageHero";
import { ConceptArt } from "@/components/site/visuals";
import { getDoc, getPosts } from "@/lib/content";
import { buildMetadata } from "@/lib/seo";
import { faDate } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ path: "/insights", page: "insights", title: "مقالات", description: "مقالات و محتوای آموزشی SONIC." });
}

export default async function InsightsPage() {
  if (!(await getDoc("general")).blogEnabled) notFound();
  const posts = await getPosts();
  return (
    <>
      <PageHero eyebrow="Insights" title="مقالات و یادداشت‌ها" />
      <div className="container-x pb-10">
        {posts.length ? (
          <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {posts.map((p) => (
              <li key={p.id}>
                <Link href={`/insights/${p.slug}`} className="card spotlight block h-full overflow-hidden">
                  {p.cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.cover.url} srcSet={p.cover.srcSet} sizes="400px" alt={p.cover.alt} loading="lazy" className="aspect-[16/9] w-full object-cover" />
                  ) : (
                    <ConceptArt title="SONIC" label={null} className="aspect-[16/9]" />
                  )}
                  <div className="p-6">
                    <p className="text-xs text-muted">{[p.category, faDate(p.publishedAt)].filter(Boolean).join(" · ")}</p>
                    <h2 className="mt-2 text-xl font-extrabold leading-8">{p.title}</h2>
                    <p className="mt-2 line-clamp-3 text-sm leading-7 text-muted">{p.excerpt}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="card p-12 text-center text-muted">هنوز مقاله‌ای منتشر نشده است.</p>
        )}
      </div>
    </>
  );
}
