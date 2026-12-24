"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/Icon";
import { cn, formatBytes } from "@/lib/utils";

const MAX_FILE = 5 * 1024 * 1024;

export function ContactForm({ projectTypes, allowAttachment }: { projectTypes: string[]; allowAttachment: boolean }) {
  const startedAt = useRef(0);
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [fileName, setFileName] = useState("");

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("attachment");
    if (file instanceof File && file.size > MAX_FILE) {
      setFields({ attachment: "حجم فایل حداکثر ۵ مگابایت است." });
      return;
    }
    data.set("elapsed", String(Date.now() - startedAt.current));
    setState("sending");
    setError("");
    setFields({});
    try {
      const res = await fetch("/api/contact", { method: "POST", body: data });
      const body = (await res.json().catch(() => ({}))) as { error?: string; fields?: Record<string, string> };
      if (!res.ok) {
        setFields(body.fields ?? {});
        throw new Error(body.error ?? "ارسال ناموفق بود.");
      }
      setState("sent");
      form.reset();
      setFileName("");
    } catch (e) {
      setState("idle");
      setError(e instanceof Error ? e.message : "ارتباط برقرار نشد.");
    }
  }

  if (state === "sent") {
    return (
      <div className="card grid place-items-center gap-4 p-12 text-center" role="status">
        <span className="grid size-16 place-items-center rounded-full bg-secondary/15 text-secondary">
          <Icon name="check" size={32} />
        </span>
        <h2 className="text-2xl font-black">درخواست شما ثبت شد</h2>
        <p className="text-muted">پس از بررسی، از راه ارتباطی که نوشتید با شما تماس می‌گیریم.</p>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setState("idle")}>ارسال درخواست دیگر</button>
      </div>
    );
  }

  const invalid = (name: string) => (fields[name] ? "!border-accent" : "");
  const hint = (name: string) => fields[name] && <span className="mt-1.5 block text-xs text-accent">{fields[name]}</span>;

  return (
    <form onSubmit={submit} className="card space-y-5 p-6 sm:p-8" noValidate>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block">
          <span className="mb-2 block text-sm font-bold">نام شما *</span>
          <input name="name" required maxLength={80} autoComplete="name" className={cn("input", invalid("name"))} />
          {hint("name")}
        </label>
        <label className="block">
          <span className="mb-2 block text-sm font-bold">راه ارتباطی *</span>
          <input name="contact" required maxLength={160} placeholder="آیدی تلگرام، ایمیل یا شماره" className={cn("input", invalid("contact"))} />
          {hint("contact")}
        </label>
      </div>
      {projectTypes.length > 0 && (
        <fieldset>
          <legend className="mb-2 text-sm font-bold">نوع پروژه</legend>
          <div className="flex flex-wrap gap-2">
            {projectTypes.map((type) => (
              <label key={type} className="cursor-pointer">
                <input type="radio" name="projectType" value={type} className="peer sr-only" />
                <span className="chip !px-4 !py-2 transition-colors peer-checked:border-secondary peer-checked:bg-secondary/15 peer-checked:text-ink peer-focus-visible:ring-2 peer-focus-visible:ring-secondary">
                  {type}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label className="block">
        <span className="mb-2 block text-sm font-bold">توضیحات درخواست *</span>
        <textarea name="message" required rows={6} maxLength={4000} placeholder="ایده، هدف و امکانات موردنیاز را بنویسید…" className={cn("input resize-y", invalid("message"))} />
        {hint("message")}
      </label>
      {allowAttachment && (
        <div>
          <label className="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-ink/20 p-4 text-sm text-muted hover:border-secondary/60">
            <Icon name="paperclip" />
            <span>{fileName || "پیوست فایل (اختیاری): PDF، تصویر، ZIP یا DOCX تا ۵ مگابایت"}</span>
            <input
              type="file"
              name="attachment"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.zip,.docx"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                setFileName(f ? `${f.name} (${formatBytes(f.size)})` : "");
              }}
            />
          </label>
          {hint("attachment")}
        </div>
      )}
      <div className="absolute -start-[9999px]" aria-hidden="true">
        <label>
          وب‌سایت
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {error && (
        <p role="alert" className="rounded-xl border border-accent/40 bg-accent/10 px-4 py-3 text-sm">{error}</p>
      )}
      <button type="submit" className="btn btn-primary w-full" disabled={state === "sending"}>
        {state === "sending" ? "در حال ارسال…" : "ارسال درخواست"}
        {state !== "sending" && <Icon name="arrow" size={18} />}
      </button>
      <p className="text-center text-xs text-muted">
        با ارسال فرم، <a href="/privacy" className="underline hover:text-ink">حریم خصوصی</a> را می‌پذیرید.
      </p>
    </form>
  );
}
