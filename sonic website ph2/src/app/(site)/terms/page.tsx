import type { Metadata } from "next";
import { Markdown } from "@/components/Markdown";
import { PageHero } from "@/components/site/PageHero";
import { getDoc } from "@/lib/content";
import { buildMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ path: "/terms", page: "terms", title: (await getDoc("terms")).title });
}

export default async function TermsPage() {
  const page = await getDoc("terms");
  return (
    <>
      <PageHero eyebrow="قوانین" title={page.title} />
      <div className="container-x pb-10">
        <Markdown text={page.content} className="max-w-3xl" />
      </div>
    </>
  );
}
