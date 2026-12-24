"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { RESOURCES, isResourceKey } from "@/lib/cms/resources";
import { cn, faDateTime, textDir } from "@/lib/utils";
import { api, PageHeader, useUI } from "./ui";

type Revision = { id: number; entity: string; title: string; action: string; userName: string; createdAt: Date; snapshot: Record<string, unknown> };
type Log = { id: number; userName: string; action: string; entity: string; summary: string; ip: string; createdAt: Date };

const ACTIONS: Record<string, string> = { publish: "پیش از انتشار", save: "پیش از ویرایش", draft: "پیش از ذخیره", unpublish: "پیش از عدم انتشار", archive: "پیش از آرشیو", delete: "پیش از حذف", restore: "پیش از بازگردانی" };

export function HistoryView({ revisions, logs }: { revisions: Revision[]; logs: Log[] }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [tab, setTab] = useState<"versions" | "log">("versions");

  const restore = async (revision: Revision) => {
    if (!(await confirm({ title: "بازگردانی نسخه", message: `نسخه «${revision.title}» (${ACTIONS[revision.action] ?? revision.action}) جایگزین وضعیت فعلی و منتشر شود؟`, confirmLabel: "بازگردانی" }))) return;
    try {
      await api("/api/admin/history", { body: { revisionId: revision.id } });
      toast("نسخه بازگردانی شد.");
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <>
      <PageHeader title="تاریخچه و بازگردانی" description="پیش از هر تغییر، نسخه قبلی نگه‌داری می‌شود. عملیات حساس مدیران هم ثبت می‌شود." />
      <div className="mb-4 flex gap-2">
        <button type="button" className={cn("a-btn", tab === "versions" && "a-btn-primary")} onClick={() => setTab("versions")}>نسخه‌ها</button>
        <button type="button" className={cn("a-btn", tab === "log" && "a-btn-primary")} onClick={() => setTab("log")}>گزارش عملیات</button>
      </div>
      {tab === "versions" ? (
        <ul className="space-y-2">
          {revisions.map((r) => (
            <li key={r.id} className="a-card p-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-bold">
                    <bdi dir={textDir(r.title)}>{r.title}</bdi>
                    <span className="ms-2 text-xs font-normal text-slate-500">
                      {r.entity === "document" ? "تنظیمات" : isResourceKey(r.entity) ? RESOURCES[r.entity].singular : r.entity}
                    </span>
                  </p>
                  <p className="text-xs text-slate-500">{ACTIONS[r.action] ?? r.action} · {r.userName} · {faDateTime(r.createdAt)}</p>
                </div>
                <button type="button" className="a-btn" onClick={() => restore(r)}>
                  <Icon name="history" size={15} />
                  بازگردانی
                </button>
              </div>
              <details className="mt-2 text-xs text-slate-500">
                <summary className="cursor-pointer">مشاهده داده نسخه</summary>
                <pre dir="ltr" className="mt-2 max-h-60 overflow-auto rounded-xl bg-[#070b19] p-3 text-[11px]">{JSON.stringify(r.snapshot, null, 2)}</pre>
              </details>
            </li>
          ))}
          {!revisions.length && <li className="a-card p-10 text-center text-sm text-slate-500">هنوز نسخه‌ای ثبت نشده است.</li>}
        </ul>
      ) : (
        <div className="a-card overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-start text-xs text-slate-500">
              <tr className="border-b border-[#1c2444]">
                {["زمان", "کاربر", "عملیات", "بخش", "توضیح", "IP"].map((h) => <th key={h} className="px-4 py-3 text-start font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} className="border-b border-[#141b35]">
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs">{faDateTime(l.createdAt)}</td>
                  <td className="px-4 py-2.5">{l.userName}</td>
                  <td className="px-4 py-2.5">{l.action}</td>
                  <td className="px-4 py-2.5">{l.entity}</td>
                  <td className="max-w-60 truncate px-4 py-2.5 text-slate-400" dir="auto">{l.summary}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-500" dir="ltr">{l.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
