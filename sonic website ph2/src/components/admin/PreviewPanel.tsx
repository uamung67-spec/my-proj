"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PreviewFrame } from "./PreviewFrame";
import { api, PageHeader, useUI } from "./ui";

type Draft = { label: string; editHref: string; publishUrl: string; method: "POST" | "PUT" };

export function PreviewPanel({ pages, drafts }: { pages: { label: string; path: string }[]; drafts: Draft[] }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [path, setPath] = useState("/");
  const [version, setVersion] = useState(0);

  const publish = async (draft: Draft) => {
    if (!(await confirm({ title: "انتشار تغییرات", message: `پیش‌نویس «${draft.label}» منتشر شود؟`, confirmLabel: "انتشار" }))) return;
    try {
      await api(draft.publishUrl, { method: draft.method, body: { action: "publish" } });
      toast("منتشر شد.");
      setVersion((v) => v + 1);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <>
      <PageHeader title="پیش‌نمایش و انتشار" description="سایت را با پیش‌نویس‌های ذخیره‌شده در دسکتاپ، تبلت و موبایل ببینید و تغییرات را منتشر کنید." />
      {drafts.length > 0 && (
        <section className="a-card mb-4 p-4">
          <h2 className="mb-3 text-sm font-bold text-sky-300">تغییرات منتشرنشده</h2>
          <ul className="space-y-2">
            {drafts.map((d) => (
              <li key={d.publishUrl} className="flex flex-wrap items-center gap-2 rounded-xl bg-[#070b19] px-3 py-2">
                <span className="flex-1 text-sm">{d.label}</span>
                <Link href={d.editHref} className="a-btn !min-h-8">ویرایش</Link>
                <button type="button" className="a-btn a-btn-primary !min-h-8" onClick={() => publish(d)}>انتشار</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <label className="mb-3 flex items-center gap-2 text-sm">
        <span className="shrink-0 text-slate-400">صفحه:</span>
        <select className="a-input !w-auto" value={path} onChange={(e) => setPath(e.target.value)}>
          {pages.map((p) => <option key={p.path} value={p.path}>{p.label}</option>)}
        </select>
      </label>
      <PreviewFrame path={path} refreshKey={version} />
    </>
  );
}
