import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Markdown } from "@/components/Markdown";
import { getDoc, getPosts } from "@/lib/content";
import { buildMetadata } from "@/lib/seo";
import { faDate, safeDecode } from "@/lib/utils";

type Props = { params: Promise<{ slug: string }> };

async function findPost(params: Props["params"]) {
  if (!(await getDoc("general")).blogEnabled) return undefined;
  const slug = safeDecode((await params).slug);
  return (await getPosts()).find((p) => p.slug === slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await findPost(params);
  if (!post) return { title: "مقاله یافت نشد" };
  return buildMetadata({
    path: `/insights/${encodeURIComponent(post.slug)}`,
    title: post.title,
    description: post.excerpt,
    seoTitle: post.seoTitle,
    seoDescription: post.seoDescription,
    image: post.ogImage ?? post.cover,
    noindex: post.noindex,
  });
}

export default async function PostPage({ params }: Props) {
  const post = await findPost(params);
  if (!post) notFound();
  return (
    <article className="container-x max-w-3xl pb-10 pt-36">
      <Link href="/insights" className="inline-flex items-center gap-2 text-sm text-muted hover:text-ink">
        <Icon name="arrow" size={16} className="rotate-180" />
        همه مقالات
      </Link>
      <h1 className="mt-6 text-3xl font-black leading-[1.6] sm:text-5xl">{post.title}</h1>
      <p className="mt-4 text-sm text-muted">{[post.author, faDate(post.publishedAt), post.category].filter(Boolean).join(" · ")}</p>
      {post.cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.cover.url} srcSet={post.cover.srcSet} sizes="768px" alt={post.cover.alt || post.title} className="card mt-8 w-full" />
      )}
      <Markdown text={post.content} className="mt-10 text-lg" />
      {post.tags.length > 0 && (
        <ul className="mt-10 flex flex-wrap gap-2">
          {post.tags.map((t) => (
            <li key={t} className="chip">#{t}</li>
          ))}
        </ul>
      )}
    </article>
  );
}
