"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Icon } from "@/components/Icon";
import { cn } from "@/lib/utils";

export class ApiError extends Error {
  status: number;
  fields?: Record<string, string>;
  constructor(message: string, status: number, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export async function api<T = unknown>(url: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const res = await fetch(url, {
    method: init.method ?? (init.body || init.form ? "POST" : "GET"),
    headers: init.body ? { "content-type": "application/json" } : undefined,
    body: init.form ?? (init.body ? JSON.stringify(init.body) : undefined),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string> };
  if (!res.ok) {
    if (res.status === 401 && !url.includes("/auth/")) window.location.assign("/admin/login");
    throw new ApiError(data.error ?? "خطا در ارتباط با سرور", res.status, data.fields);
  }
  return data as T;
}

type ConfirmOptions = { title: string; message?: string; danger?: boolean; confirmLabel?: string };
type UI = { toast: (message: string, tone?: "ok" | "error") => void; confirm: (options: ConfirmOptions) => Promise<boolean> };

const UIContext = createContext<UI>({ toast: () => undefined, confirm: async () => false });
export const useUI = () => useContext(UIContext);

export function UIProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string; tone: "ok" | "error" }[]>([]);
  const [dialog, setDialog] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);

  const toast = useCallback((message: string, tone: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 6000 : 3500);
  }, []);
  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => setDialog({ ...options, resolve })), []);
  const close = (value: boolean) => {
    dialog?.resolve(value);
    setDialog(null);
  };

  return (
    <UIContext.Provider value={{ toast, confirm }}>
      {children}
      {/* Top-centre so toasts never cover the sticky save/publish bar. */}
      <div className="pointer-events-none fixed inset-x-0 top-20 z-[90] mx-auto flex w-fit max-w-[92vw] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={cn("a-card flex items-center gap-3 px-4 py-3 text-sm shadow-2xl", t.tone === "error" ? "!border-rose-500/60" : "!border-emerald-500/50")}>
            <Icon name={t.tone === "error" ? "close" : "check"} size={18} className={t.tone === "error" ? "text-rose-400" : "text-emerald-400"} />
            {t.message}
          </div>
        ))}
      </div>
      {dialog && (
        <Modal onClose={() => close(false)} title={dialog.title} size="sm">
          {dialog.message && <p className="text-sm leading-7 text-slate-300">{dialog.message}</p>}
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className="a-btn" onClick={() => close(false)}>انصراف</button>
            <button type="button" autoFocus className={cn("a-btn", dialog.danger ? "a-btn-danger" : "a-btn-primary")} onClick={() => close(true)}>
              {dialog.confirmLabel ?? "تأیید"}
            </button>
          </div>
        </Modal>
      )}
    </UIContext.Provider>
  );
}

export function Modal({ title, children, onClose, size = "lg" }: { title: string; children: ReactNode; onClose: () => void; size?: "sm" | "lg" }) {
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/70 p-3 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cn("a-card flex max-h-[90vh] w-full flex-col", size === "sm" ? "max-w-md" : "max-w-4xl")}>
        <div className="flex items-center justify-between border-b border-[#1c2444] px-5 py-3.5">
          <h2 className="font-bold">{title}</h2>
          <button type="button" onClick={onClose} className="a-btn !px-2" aria-label="بستن">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export const STATUS_LABELS: Record<string, { label: string; className: string }> = {
  published: { label: "منتشرشده", className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  draft: { label: "پیش‌نویس", className: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  archived: { label: "آرشیو", className: "bg-slate-500/15 text-slate-300 border-slate-500/30" },
  new: { label: "جدید", className: "bg-rose-500/15 text-rose-300 border-rose-500/40" },
  in_review: { label: "در حال بررسی", className: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  replied: { label: "پاسخ داده‌شده", className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
};

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_LABELS[status] ?? STATUS_LABELS.draft;
  return <span className={cn("inline-flex shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", meta.className)}>{meta.label}</span>;
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        <h1 className="text-2xl font-black">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm leading-7 text-slate-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
