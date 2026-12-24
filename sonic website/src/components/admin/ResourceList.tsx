"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import type { ResourceDef } from "@/lib/cms/types";
import { cn, textDir } from "@/lib/utils";
import { OrderButtons } from "./fields";
import { api, PageHeader, StatusBadge, useUI } from "./ui";

export type ListRow = {
  id: number;
  title: string;
  subtitle: string;
  status: string | null;
  hasDraft: boolean;
  featured: boolean;
  image: string | null;
  tag: string | null;
  slug: string | null;
};

export function ResourceList({ def, rows: initial }: { def: ResourceDef; rows: ListRow[] }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [rows, setRows] = useState(initial);
  const [source, setSource] = useState(initial);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  if (source !== initial) {
    setSource(initial);
    setRows(initial);
  }

  const filtering = query.trim() !== "" || status !== "all";
  const visible = rows.filter(
    (r) => (status === "all" || r.status === status) && `${r.title} ${r.subtitle}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const run = async (fn: () => Promise<unknown>, message: string) => {
    try {
      await fn();
      toast(message);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const reorder = (index: number, delta: number) => {
    const next = [...rows];
    const [moved] = next.splice(index, 1);
    next.splice(index + delta, 0, moved);
    setRows(next);
    void run(() => api(`/api/admin/resources/${def.key}`, { body: { action: "reorder", ids: next.map((r) => r.id) } }), "ترتیب ذخیره شد.");
  };

  const toggle = async (row: ListRow) => {
    const action = row.status === "published" ? "unpublish" : "publish";
    if (action === "unpublish" && !(await confirm({ title: "عدم انتشار", message: `«${row.title}» از سایت عمومی پنهان شود؟` }))) return;
    await run(() => api(`/api/admin/resources/${def.key}/${row.id}`, { method: "PUT", body: { action } }), action === "publish" ? "منتشر شد." : "از انتشار خارج شد.");
  };

  const remove = async (row: ListRow) => {
    if (!(await confirm({ title: `حذف ${def.singular}`, message: `«${row.title}» حذف شود؟ از بخش تاریخچه قابل بازگردانی است.`, danger: true, confirmLabel: "حذف" }))) return;
    await run(() => api(`/api/admin/resources/${def.key}/${row.id}`, { method: "DELETE" }), "حذف شد.");
  };

  return (
    <>
      <PageHeader
        title={def.label}
        description={def.description}
        actions={
          <Link href={`/admin/${def.key}/new`} className="a-btn a-btn-primary">
            <Icon name="plus" size={16} />
            {def.singular} جدید
          </Link>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="a-input !w-auto min-w-48 flex-1" placeholder="جست‌وجو…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="جست‌وجو" />
        {def.workflow !== "plain" && (
          <select className="a-input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="فیلتر وضعیت">
            <option value="all">همه وضعیت‌ها</option>
            <option value="published">منتشرشده</option>
            <option value="draft">پیش‌نویس</option>
            {def.workflow === "full" && <option value="archived">آرشیو</option>}
          </select>
        )}
      </div>

      <ul className="space-y-2">
        {visible.map((row) => {
          const index = rows.indexOf(row);
          return (
            <li key={row.id} className="a-card flex flex-wrap items-center gap-3 p-3">
              {!filtering && <OrderButtons index={index} length={rows.length} onMove={(d) => reorder(index, d)} />}
              {def.imageField && (
                <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#070b19]">
                  {row.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={row.image} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Icon name="image" className="text-slate-600" />
                  )}
                </span>
              )}
              <Link href={`/admin/${def.key}/${row.id}`} className="min-w-0 flex-1 basis-48">
                <p className="flex items-center gap-2 font-bold">
                  <bdi dir={textDir(row.title)} className="truncate">{row.title}</bdi>
                  {row.featured && <Icon name="star" size={15} className="shrink-0 text-amber-300" />}
                </p>
                <p className="truncate text-xs text-slate-500">{row.subtitle}</p>
              </Link>
              <div className="flex flex-wrap items-center gap-2">
                {row.tag && <span className="rounded-full border border-[#2a3462] px-2.5 py-0.5 text-[11px] text-slate-400">{row.tag}</span>}
                {row.status && <StatusBadge status={row.status} />}
                {row.hasDraft && <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[11px] text-sky-300">پیش‌نویس ذخیره‌شده</span>}
              </div>
              <div className="ms-auto flex gap-1.5">
                {def.workflow !== "plain" && (
                  <button type="button" className={cn("a-btn !min-h-9", row.status !== "published" && "a-btn-primary")} onClick={() => toggle(row)}>
                    {row.status === "published" ? "پنهان‌کردن" : "انتشار"}
                  </button>
                )}
                <Link href={`/admin/${def.key}/${row.id}`} className="a-btn !min-h-9 !px-2.5" aria-label="ویرایش">
                  <Icon name="edit" size={15} />
                </Link>
                <button type="button" className="a-btn a-btn-danger !min-h-9 !px-2.5" onClick={() => remove(row)} aria-label="حذف">
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {!visible.length && (
        <div className="a-card p-12 text-center text-sm text-slate-400">
          {rows.length ? "موردی با این فیلتر پیدا نشد." : `هنوز ${def.singular}ی ثبت نشده است.`}
        </div>
      )}
    </>
  );
}
