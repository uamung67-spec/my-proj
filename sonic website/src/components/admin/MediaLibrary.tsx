"use client";

import { useState } from "react";
import { Icon } from "@/components/Icon";
import { cn, formatBytes } from "@/lib/utils";
import { ACCEPT, assetUrl, MediaThumb, useMedia, useUpload, type Asset } from "./media";
import { api, PageHeader, useUI } from "./ui";

const ALL_ACCEPT = Object.values(ACCEPT).join(",");

export function MediaLibrary() {
  const { assets, loading } = useMedia();
  const { upload, uploading } = useUpload();
  const [kind, setKind] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const selected = assets.find((a) => a.id === selectedId) ?? null;
  const list = assets.filter((a) => (kind === "all" || a.kind === kind) && `${a.originalName} ${a.alt}`.toLowerCase().includes(query.toLowerCase()));

  return (
    <>
      <PageHeader title="کتابخانه رسانه" description="تصاویر هنگام آپلود بهینه و به WebP تبدیل می‌شوند. حداکثر: تصویر ۱۰، ویدئو ۶۰ و مدل GLB ۲۵ مگابایت." />
      <label
        className={cn("mb-4 flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-8 text-sm text-slate-400 transition-colors", dragging ? "border-[#1f6bff] bg-[#1f6bff]/10" : "border-[#2a3462]")}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void upload(e.dataTransfer.files);
        }}
      >
        <Icon name="upload" size={28} />
        {uploading ? "در حال آپلود و بهینه‌سازی…" : "فایل‌ها را اینجا رها کنید یا کلیک کنید"}
        <input
          type="file"
          multiple
          accept={ALL_ACCEPT}
          className="sr-only"
          disabled={uploading}
          onChange={(e) => {
            void upload(e.target.files);
            e.target.value = "";
          }}
        />
      </label>

      <div className="mb-4 flex flex-wrap gap-2">
        <input className="a-input !w-auto flex-1" placeholder="جست‌وجو در نام یا متن جایگزین…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="جست‌وجو" />
        {[["all", "همه"], ["image", "تصویر"], ["video", "ویدئو"], ["model", "سه‌بعدی"]].map(([value, label]) => (
          <button key={value} type="button" className={cn("a-btn", kind === value && "a-btn-primary")} onClick={() => setKind(value)} aria-pressed={kind === value}>
            {label}
          </button>
        ))}
      </div>

      <div className={cn("grid gap-4", selected && "lg:grid-cols-[1fr_320px]")}>
        <div>
          {loading ? (
            <p className="py-10 text-center text-sm text-slate-500">در حال بارگذاری…</p>
          ) : list.length ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {list.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => setSelectedId(a.id)} className={cn("a-card block w-full overflow-hidden p-2 text-start", selectedId === a.id && "!border-[#1f6bff]")}>
                    <div className="aspect-square overflow-hidden rounded-lg bg-[#070b19]">
                      <MediaThumb asset={a} />
                    </div>
                    <p className="mt-2 truncate text-xs" dir="ltr">{a.originalName}</p>
                    <p className="text-[11px] text-slate-500">{formatBytes(a.size)}</p>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="a-card p-10 text-center text-sm text-slate-400">فایلی وجود ندارد.</p>
          )}
        </div>
        {selected && <AssetDetails key={`${selected.id}-${selected.filename}`} asset={selected} onClose={() => setSelectedId(null)} />}
      </div>
    </>
  );
}

function AssetDetails({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const { reload } = useMedia();
  const { toast, confirm } = useUI();
  const [alt, setAlt] = useState(asset.alt);
  const url = assetUrl(asset);

  const run = async (fn: () => Promise<unknown>, message: string) => {
    try {
      await fn();
      await reload();
      toast(message);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  return (
    <aside className="a-card h-fit space-y-4 p-4 lg:sticky lg:top-20">
      <div className="flex justify-between">
        <h2 className="font-bold">جزئیات فایل</h2>
        <button type="button" className="a-btn !px-2" onClick={onClose} aria-label="بستن">
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="grid max-h-64 place-items-center overflow-hidden rounded-xl bg-[#070b19]">
        {asset.kind === "video" ? <video src={url} controls className="max-h-64 w-full" /> : <div className="h-52 w-full"><MediaThumb asset={asset} /></div>}
      </div>
      <dl className="space-y-1 text-xs text-slate-400">
        <div>نوع: <span dir="ltr">{asset.mime}</span></div>
        <div>حجم: {formatBytes(asset.size)}</div>
        {asset.width && <div dir="rtl">ابعاد: <span dir="ltr">{asset.width}×{asset.height}</span></div>}
      </dl>
      <label className="block">
        <span className="a-label">متن جایگزین (Alt)</span>
        <input className="a-input" value={alt} onChange={(e) => setAlt(e.target.value)} />
      </label>
      <button type="button" className="a-btn a-btn-primary w-full" onClick={() => run(() => api(`/api/admin/media/${asset.id}`, { method: "PATCH", body: { alt } }), "ذخیره شد.")}>
        ذخیره متن جایگزین
      </button>
      <div className="grid grid-cols-2 gap-2">
        <label className="a-btn">
          جایگزینی فایل
          <input
            type="file"
            accept={ACCEPT[asset.kind]}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const form = new FormData();
              form.append("file", file);
              void run(() => api(`/api/admin/media/${asset.id}`, { form }), "فایل جایگزین شد.");
            }}
          />
        </label>
        <button type="button" className="a-btn" onClick={() => navigator.clipboard.writeText(new URL(url, window.location.href).href).then(() => toast("نشانی کپی شد."))}>
          کپی نشانی
        </button>
      </div>
      <button
        type="button"
        className="a-btn a-btn-danger w-full"
        onClick={async () => {
          if (!(await confirm({ title: "حذف فایل", message: "اگر این فایل در جایی استفاده شده باشد دیگر نمایش داده نمی‌شود.", danger: true, confirmLabel: "حذف" }))) return;
          onClose();
          await run(() => api(`/api/admin/media/${asset.id}`, { method: "DELETE" }), "حذف شد.");
        }}
      >
        حذف فایل
      </button>
    </aside>
  );
}
