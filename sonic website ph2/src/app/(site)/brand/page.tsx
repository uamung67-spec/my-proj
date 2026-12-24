import type { Metadata } from "next";
import { LogoShowcase } from "@/components/brand/LogoShowcase";
import { PageHero } from "@/components/site/PageHero";
import { buildMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({
    path: "/brand",
    page: "brand",
    title: "هویت بصری و لوگوی SONIC",
    description: "سیستم رسمی لوگو، نماد، نوشته SONIC، نسخه‌های تک‌رنگ، فاوآیکون و پالت رنگ برند SONIC.",
  });
}

export default function BrandIdentityPage() {
  return (
    <>
      <PageHero
        eyebrow="هویت بصری برند"
        title="لوگو و هویت بصری SONIC"
        description="سیستم رسمی Combination Mark برند SONIC؛ شامل نماد، نوشته، نسخه‌های رنگی و تک‌رنگ و پالت رسمی رنگ."
      />
      <div className="container-x pb-16">
        <LogoShowcase />
      </div>
    </>
  );
}
