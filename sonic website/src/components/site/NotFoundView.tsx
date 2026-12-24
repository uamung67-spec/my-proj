import Link from "next/link";
import { CoreFallback } from "@/components/site/visuals";

export function NotFoundView() {
  return (
    <section className="container-x grid min-h-[80vh] items-center gap-8 pt-28 text-center md:grid-cols-2 md:text-start">
      <div>
        <p className="text-gradient text-8xl font-black leading-tight sm:text-9xl">۴۰۴</p>
        <h1 className="mt-4 text-2xl font-extrabold sm:text-3xl">این صفحه از مدار خارج شده است</h1>
        <p className="mt-4 text-muted">نشانی را بررسی کنید یا از یکی از مسیرهای زیر ادامه دهید.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3 md:justify-start">
          <Link href="/" className="btn btn-primary">بازگشت به خانه</Link>
          <Link href="/projects" className="btn btn-ghost">دیدن پروژه‌ها</Link>
        </div>
      </div>
      <CoreFallback className="mx-auto max-w-sm" />
    </section>
  );
}
