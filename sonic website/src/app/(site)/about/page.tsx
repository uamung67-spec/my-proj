import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { Markdown } from "@/components/Markdown";
import { PageHero } from "@/components/site/PageHero";
import { Reveal } from "@/components/site/Reveal";
import { CountUp } from "@/components/site/sections/Interactive";
import { ProcessTimeline } from "@/components/site/sections/ProcessTimeline";
import { CoreFallback } from "@/components/site/visuals";
import type { AboutSectionKey } from "@/lib/cms/documents";
import { getDoc, getMedia, getProcessSteps, getStats, getTeam } from "@/lib/content";
import { buildMetadata } from "@/lib/seo";
import { faDigits } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const about = await getDoc("about");
  return buildMetadata({ path: "/about", page: "about", title: about.title, description: about.intro });
}

function Title({ children }: { children: ReactNode }) {
  return <h2 className="mb-8 text-3xl font-black sm:text-4xl">{children}</h2>;
}

export default async function AboutPage() {
  const [about, steps, team, stats] = await Promise.all([getDoc("about"), getProcessSteps(), getTeam(), getStats()]);
  const image = await getMedia(about.imageId);

  const sections: Record<AboutSectionKey, ReactNode> = {
    intro: (
      <section className="container-x grid items-center gap-10 py-10 lg:grid-cols-[1.2fr_0.8fr]">
        <ul className="grid gap-4 sm:grid-cols-2">
          {about.highlights.map((h) => (
            <li key={h.title} className="card spotlight p-6">
              <h3 className="font-extrabold">{h.title}</h3>
              <p className="mt-2 text-sm leading-7 text-muted">{h.description}</p>
            </li>
          ))}
        </ul>
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image.url} srcSet={image.srcSet} sizes="500px" alt={image.alt || about.title} className="card w-full object-cover" />
        ) : (
          <CoreFallback className="mx-auto max-w-sm" />
        )}
      </section>
    ),
    story: about.story ? (
      <section className="container-x py-14">
        <Title>داستان SONIC</Title>
        <Markdown text={about.story} className="max-w-3xl text-lg" />
      </section>
    ) : null,
    mission:
      about.mission || about.vision ? (
        <section className="container-x grid gap-5 py-14 md:grid-cols-2">
          {[
            { title: "مأموریت", text: about.mission, icon: "rocket" },
            { title: "چشم‌انداز", text: about.vision, icon: "eye" },
          ]
            .filter((x) => x.text)
            .map((x) => (
              <Reveal key={x.title} className="h-full">
                <div className="card h-full p-8 sm:p-10">
                  <Icon name={x.icon} size={36} className="text-secondary" />
                  <h2 className="mt-5 text-2xl font-black">{x.title}</h2>
                  <p className="mt-3 text-lg leading-9 text-muted">{x.text}</p>
                </div>
              </Reveal>
            ))}
        </section>
      ) : null,
    values: about.values.length ? (
      <section className="container-x py-14">
        <Title>ارزش‌های کاری ما</Title>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {about.values.map((v, i) => (
            <li key={v.title}>
              <Reveal delay={i * 80} className="h-full">
                <div className="card spotlight h-full p-6">
                  <span className="text-gradient text-4xl font-black">{faDigits(String(i + 1))}</span>
                  <h3 className="mt-4 font-extrabold">{v.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-muted">{v.description}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
      </section>
    ) : null,
    philosophy:
      about.philosophy || about.goals ? (
        <section className="container-x py-14">
          <div className="grid gap-10 border-y border-ink/10 py-12 md:grid-cols-2">
            {about.philosophy && (
              <div>
                <p className="eyebrow">فلسفه برند</p>
                <p className="mt-5 text-2xl font-extrabold leading-[2.8rem]">{about.philosophy}</p>
              </div>
            )}
            {about.goals && (
              <div>
                <p className="eyebrow">اهداف</p>
                <p className="mt-5 text-lg leading-10 text-muted">{about.goals}</p>
              </div>
            )}
          </div>
        </section>
      ) : null,
    approach:
      about.approach || steps.length ? (
        <section className="container-x grid gap-10 py-14 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <Title>روش کار</Title>
            <p className="leading-9 text-muted">{about.approach}</p>
          </div>
          <ProcessTimeline steps={steps} />
        </section>
      ) : null,
    team: team.length ? (
      <section className="container-x py-14">
        <Title>تیم SONIC</Title>
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {team.map((m) => (
            <li key={m.id} className="card p-6 text-center">
              {m.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.image.url} alt={m.name} className="mx-auto size-28 rounded-full object-cover" />
              ) : (
                <span className="mx-auto grid size-28 place-items-center rounded-full bg-primary/15 text-3xl font-black">{m.name.slice(0, 1)}</span>
              )}
              <h3 className="mt-4 font-extrabold">{m.name}</h3>
              <p className="text-sm text-secondary">{m.role}</p>
              {m.bio && <p className="mt-2 text-xs leading-6 text-muted">{m.bio}</p>}
              {m.links.length > 0 && (
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {m.links.map((l) => (
                    <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="chip hover:text-secondary">{l.label}</a>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    ) : null,
    stats: stats.length ? (
      <section className="container-x py-14">
        <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.id} className="card p-6 text-center">
              <dt className="text-sm text-muted">{s.title}</dt>
              <dd className="mt-2 text-5xl font-black">
                <span className="text-gradient"><CountUp value={s.value} /></span>
                {s.unit && <span className="text-xl text-secondary"> {s.unit}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    ) : null,
  };

  return (
    <>
      <PageHero eyebrow="هویت برند" title={about.title} description={about.intro} />
      {about.sections.filter((s) => s.enabled).map((s) => (
        <Fragment key={s.key}>{sections[s.key]}</Fragment>
      ))}
      <section className="container-x py-14 text-center">
        <h2 className="text-3xl font-black">ایده‌ای در ذهن دارید؟</h2>
        <Link href="/contact" className="btn btn-primary mt-6">
          با ما در میان بگذارید
          <Icon name="arrow" size={18} />
        </Link>
      </section>
    </>
  );
}
