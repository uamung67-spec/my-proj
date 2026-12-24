"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="grid min-h-screen place-items-center px-6 text-center">
      <div>
        <p className="text-gradient text-6xl font-black">خطا</p>
        <h1 className="mt-4 text-xl font-bold">مشکلی پیش آمد</h1>
        <p className="mt-3 text-sm text-muted">لطفاً دوباره تلاش کنید. اگر مشکل ادامه داشت، کمی بعد برگردید.</p>
        <div className="mt-8 flex justify-center gap-3">
          <button type="button" className="btn btn-primary" onClick={() => retry()}>
            تلاش دوباره
          </button>
          <Link href="/" className="btn btn-ghost">
            صفحه اصلی
          </Link>
        </div>
      </div>
    </main>
  );
}
