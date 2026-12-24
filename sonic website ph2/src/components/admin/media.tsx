"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { cn } from "@/lib/utils";
import { api, Modal, useUI } from "./ui";

export type Asset = {
  id: number;
  filename: string;
  originalName: string;
  kind: "image" | "video" | "model";
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  alt: string;
  variants: number[];
};

export const assetUrl = (a: Asset, thumb = false) => `/media/${a.id}/${a.filename}${thumb && a.variants.includes(640) ? "?w=640" : ""}`;

export const ACCEPT: Record<string, string> = {
  image: "image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml,.ico",
  video: "video/mp4,video/webm",
  model: ".glb",
};

type MediaState = { assets: Asset[]; loading: boolean; reload: () => Promise<void> };
const MediaContext = createContext<MediaState>({ assets: [], loading: true, reload: async () => undefined });
export const useMedia = () => useContext(MediaContext);

export function MediaProvider({ children }: { children: ReactNode }) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    const data = await api<{ items: Asset[] }>("/api/admin/media").catch(() => ({ items: [] as Asset[] }));
    setAssets(data.items);
    setLoading(false);
  }, []);
  useEffect(() => {
    let active = true;
    api<{ items: Asset[] }>("/api/admin/media")
      .then((data) => active && setAssets(data.items))
      .catch(() => undefined)
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);
  return <MediaContext.Provider value={{ assets, loading, reload }}>{children}</MediaContext.Provider>;
}

export function MediaThumb({ asset, className }: { asset: Asset; className?: string }) {
  if (asset.kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={assetUrl(asset, true)} alt={asset.alt || asset.originalName} loading="lazy" className={cn("h-full w-full object-contain", className)} />;
  }
  return (
    <span className={cn("grid h-full w-full place-items-center gap-1 text-slate-400", className)}>
      <Icon name={asset.kind === "video" ? "play" : "layers"} size={28} />
      <span className="max-w-full truncate px-2 text-[10px]" dir="ltr">{asset.originalName}</span>
    </span>
  );
}

export function useUpload() {
  const { reload } = useMedia();
  const { toast } = useUI();
  const [uploading, setUploading] = useState(false);
  const upload = async (files: FileList | File[] | null) => {
    if (!files?.length) return [] as Asset[];
    const form = new FormData();
    Array.from(files).forEach((f) => form.append("file", f));
    setUploading(true);
    try {
      const { items } = await api<{ items: Asset[] }>("/api/admin/media", { form });
      await reload();
      toast("آپلود انجام شد.");
      return items;
    } catch (e) {
      toast((e as Error).message, "error");
      return [];
    } finally {
      setUploading(false);
    }
  };
  return { upload, uploading };
}

export function MediaPicker({ kind, multiple, onSelect, onClose }: { kind: string; multiple?: boolean; onSelect: (ids: number[]) => void; onClose: () => void }) {
  const { assets, loading } = useMedia();
  const { upload, uploading } = useUpload();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const list = assets.filter((a) => a.kind === kind && `${a.originalName} ${a.alt}`.toLowerCase().includes(query.toLowerCase()));

  const choose = (id: number) => {
    if (!multiple) return onSelect([id]);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  return (
    <Modal title="انتخاب از کتابخانه رسانه" onClose={onClose}>
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="a-input !w-auto flex-1" placeholder="جست‌وجو…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="a-btn a-btn-primary">
          <Icon name="upload" size={16} />
          {uploading ? "در حال آپلود…" : "آپلود فایل"}
          <input
            type="file"
            className="sr-only"
            accept={ACCEPT[kind]}
            multiple={multiple}
            disabled={uploading}
            onChange={async (e) => {
              const items = await upload(e.target.files);
              e.target.value = "";
              if (!items.length) return;
              if (multiple) setPicked((p) => [...p, ...items.map((i) => i.id)]);
              else onSelect([items[0].id]);
            }}
          />
        </label>
        {multiple && (
          <button type="button" className="a-btn" disabled={!picked.length} onClick={() => onSelect(picked)}>
            افزودن {picked.length ? `(${picked.length.toLocaleString("fa-IR")})` : ""}
          </button>
        )}
      </div>
      {loading ? (
        <p className="py-10 text-center text-sm text-slate-400">در حال بارگذاری…</p>
      ) : list.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {list.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => choose(a.id)} aria-pressed={picked.includes(a.id)} className={cn("block aspect-square w-full overflow-hidden rounded-xl border-2 bg-[#070b19] p-1", picked.includes(a.id) ? "border-[#1f6bff]" : "border-[#1c2444] hover:border-[#3d4a85]")}>
                <MediaThumb asset={a} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="py-10 text-center text-sm text-slate-400">فایلی از این نوع وجود ندارد. آپلود کنید.</p>
      )}
    </Modal>
  );
}
