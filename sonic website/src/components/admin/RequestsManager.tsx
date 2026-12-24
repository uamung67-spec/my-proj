"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { cn, faDateTime, faNumber, formatBytes, textDir } from "@/lib/utils";
import { api, PageHeader, STATUS_LABELS, StatusBadge, useUI } from "./ui";

export type RequestRow = {
  id: number;
  name: string;
  contact: string;
  projectType: string;
  message: string;
  attachmentName: string | null;
  attachmentSize: number | null;
  status: string;
  notes: string;
  createdAt: Date;
};

const STATUSES = ["new", "in_review", "replied", "archived"];

function contactHref(value: string) {
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return `mailto:${value}`;
  if (/^@[\w]{3,}$/.test(value)) return `https://t.me/${value.slice(1)}`;
  if (/^\+?[\d\s-]{7,}$/.test(value)) return `tel:${value.replace(/[\s-]/g, "")}`;
  return null;
}

export function RequestsManager({ items }: { items: RequestRow[] }) {
  const [rows, setRows] = useState(items);
  const [source, setSource] = useState(items);
  const [filter, setFilter] = useState("active");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  if (source !== items) {
    setSource(items);
    setRows(items);
  }
  const selected = rows.find((r) => r.id === selectedId) ?? null;
  const count = (s: string) => rows.filter((r) => (s === "active" ? r.status !== "archived" : r.status === s)).length;
  const visible = rows.filter(
    (r) =>
      (filter === "active" ? r.status !== "archived" : r.status === filter) &&
      `${r.name} ${r.contact} ${r.message}`.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <>
      <PageHeader title="درخواست‌های تماس" description="درخواست‌های ثبت‌شده از فرم سایت. فقط مدیران به این اطلاعات دسترسی دارند." />
      <div className="mb-4 flex flex-wrap gap-2">
        {["active", ...STATUSES].map((s) => (
          <button key={s} type="button" className={cn("a-btn", filter === s && "a-btn-primary")} onClick={() => setFilter(s)} aria-pressed={filter === s}>
            {s === "active" ? "همه فعال" : STATUS_LABELS[s].label} ({faNumber(count(s))})
          </button>
        ))}
        <input className="a-input !w-auto flex-1" placeholder="جست‌وجو…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="جست‌وجو" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
        <ul className="space-y-2">
          {visible.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => setSelectedId(r.id)} className={cn("a-card w-full p-4 text-start", selectedId === r.id && "!border-[#1f6bff]")}>
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate font-bold">{r.name}</span>
                  <StatusBadge status={r.status} />
                </span>
                <span className="mt-1 block truncate text-xs text-slate-400">{r.message}</span>
                <span className="mt-2 flex justify-between text-[11px] text-slate-500">
                  <span>{r.projectType || "—"}</span>
                  <span>{faDateTime(r.createdAt)}</span>
                </span>
              </button>
            </li>
          ))}
          {!visible.length && <li className="a-card p-10 text-center text-sm text-slate-500">درخواستی نیست.</li>}
        </ul>
        {selected ? (
          <RequestDetail key={selected.id} row={selected} onChange={(r) => setRows((all) => all.map((x) => (x.id === r.id ? { ...x, ...r } : x)))} onRemove={() => { setRows((all) => all.filter((x) => x.id !== selected.id)); setSelectedId(null); }} />
        ) : (
          <div className="a-card hidden place-items-center p-10 text-sm text-slate-500 lg:grid">یک درخواست را انتخاب کنید.</div>
        )}
      </div>
    </>
  );
}

function RequestDetail({ row, onChange, onRemove }: { row: RequestRow; onChange: (r: Partial<RequestRow> & { id: number }) => void; onRemove: () => void }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [notes, setNotes] = useState(row.notes);
  const href = contactHref(row.contact.trim());

  const update = async (patch: { status?: string; notes?: string }, message: string) => {
    try {
      await api(`/api/admin/requests/${row.id}`, { method: "PATCH", body: patch });
      onChange({ id: row.id, ...patch });
      toast(message);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <article className="a-card h-fit space-y-4 p-5 lg:sticky lg:top-20">
      <header>
        <h2 className="text-xl font-black">{row.name}</h2>
        <p className="mt-1 text-xs text-slate-500">{faDateTime(row.createdAt)}</p>
      </header>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="a-label">راه ارتباطی</dt>
          <dd dir="auto">
            {href ? (
              <a href={href} className="text-[#17e0d6] underline" target={href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer">{row.contact}</a>
            ) : (
              row.contact
            )}
          </dd>
        </div>
        <div>
          <dt className="a-label">نوع پروژه</dt>
          <dd>{row.projectType || "مشخص نشده"}</dd>
        </div>
      </dl>
      <div>
        <p className="a-label">متن درخواست</p>
        <p className="whitespace-pre-wrap rounded-xl bg-[#070b19] p-4 text-sm leading-8" dir={textDir(row.message)}>{row.message}</p>
      </div>
      {row.attachmentName && (
        <a className="a-btn" href={`/api/admin/requests/${row.id}/attachment`}>
          <Icon name="download" size={15} />
          <span dir="ltr">{row.attachmentName}</span>
          {row.attachmentSize ? <span className="text-slate-500">({formatBytes(row.attachmentSize)})</span> : null}
        </a>
      )}
      <label className="block">
        <span className="a-label">وضعیت</span>
        <select className="a-input" value={row.status} onChange={(e) => update({ status: e.target.value }, "وضعیت تغییر کرد.")}>
          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s].label}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="a-label">یادداشت مدیریتی</span>
        <textarea className="a-input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="a-btn a-btn-primary" onClick={() => update({ notes }, "یادداشت ذخیره شد.")}>ذخیره یادداشت</button>
        {row.status === "new" && <button type="button" className="a-btn" onClick={() => update({ status: "in_review" }, "بررسی‌شده علامت خورد.")}>علامت‌گذاری: بررسی شد</button>}
        {row.status !== "archived" && <button type="button" className="a-btn" onClick={() => update({ status: "archived" }, "آرشیو شد.")}>آرشیو</button>}
        <button
          type="button"
          className="a-btn a-btn-danger ms-auto"
          onClick={async () => {
            if (!(await confirm({ title: "حذف درخواست", message: "درخواست و پیوست آن برای همیشه حذف می‌شود.", danger: true, confirmLabel: "حذف" }))) return;
            try {
              await api(`/api/admin/requests/${row.id}`, { method: "DELETE" });
              onRemove();
              toast("حذف شد.");
              router.refresh();
            } catch (e) {
              toast((e as Error).message, "error");
            }
          }}
        >
          حذف
        </button>
      </div>
    </article>
  );
}
