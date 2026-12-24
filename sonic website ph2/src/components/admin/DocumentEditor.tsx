"use client";

import { useRouter } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { BrandLogo } from "@/components/brand/Logo";
import { Icon } from "@/components/Icon";
import type { DocumentKey, ThemeData } from "@/lib/cms/documents";
import type { Field, RelationOptions } from "@/lib/cms/types";
import { themeVariables } from "@/lib/theme";
import { faDateTime } from "@/lib/utils";
import { FieldRow, initialValues } from "./fields";
import { assetUrl, useMedia } from "./media";
import { PreviewFrame } from "./PreviewFrame";
import { Tabs, useUnsavedWarning } from "./ResourceEditor";
import { api, ApiError, PageHeader, useUI } from "./ui";

type Values = Record<string, unknown>;
type DocState = { published: Values; draft: Values | null; publishedAt: string | Date | null; updatedAt: string | Date | null };
type Def = { key: DocumentKey; label: string; description: string; previewPath: string; fields: Field[] };

const SENSITIVE: DocumentKey[] = ["theme", "logo", "general", "seo", "contact"];

export function DocumentEditor({ def, initial, relations }: { def: Def; initial: DocState; relations: RelationOptions }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [doc, setDoc] = useState(initial);
  const [values, setValues] = useState(() => initialValues(def.fields, initial.draft ?? initial.published));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const groups = [...new Set(def.fields.map((f) => f.group ?? "اصلی"))];
  const [tab, setTab] = useState(groups[0]);
  useUnsavedWarning(dirty);

  const patch = (next: Values) => {
    setValues((v) => ({ ...v, ...next }));
    setDirty(true);
  };

  const send = async (action: "draft" | "publish" | "discard") => {
    setBusy(true);
    setErrors({});
    try {
      const next = await api<DocState>(`/api/admin/documents/${def.key}`, { body: { action, data: action === "discard" ? undefined : values } });
      setDoc(next);
      setValues(initialValues(def.fields, next.draft ?? next.published));
      setDirty(false);
      setPreviewKey((k) => k + 1);
      toast(action === "publish" ? "منتشر شد." : action === "draft" ? "پیش‌نویس ذخیره شد." : "پیش‌نویس حذف شد.");
      router.refresh();
      return true;
    } catch (e) {
      const fields = e instanceof ApiError ? (e.fields ?? {}) : {};
      setErrors(fields);
      toast((e as Error).message, "error");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    const message = SENSITIVE.includes(def.key) ? "این تغییر در همه صفحه‌های سایت اعمال می‌شود. ادامه می‌دهید؟" : "نسخه فعلی در سایت عمومی جایگزین می‌شود.";
    if (await confirm({ title: `انتشار ${def.label}`, message, confirmLabel: "انتشار" })) await send("publish");
  };
  const discard = async () => {
    if (await confirm({ title: "حذف پیش‌نویس", message: "فرم به آخرین نسخه منتشرشده برمی‌گردد.", danger: true })) await send("discard");
  };
  const togglePreview = async () => {
    if (!showPreview && dirty && !(await send("draft"))) return;
    setShowPreview((s) => !s);
  };

  return (
    <>
      <PageHeader
        title={def.label}
        description={def.description}
        actions={
          <div className="text-xs leading-6 text-slate-500">
            <p>آخرین انتشار: {faDateTime(doc.publishedAt) || "—"}</p>
            {doc.draft && <p className="text-sky-300">پیش‌نویس منتشرنشده دارد</p>}
          </div>
        }
      />

      {def.key === "theme" && <ThemeSample values={values as unknown as ThemeData} />}
      {def.key === "logo" && <LogoSample values={values} />}

      <Tabs tabs={groups} active={tab} onSelect={setTab} />
      <div className="a-card grid gap-5 p-5 md:grid-cols-2">
        {def.fields
          .filter((f) => (f.group ?? "اصلی") === tab)
          .map((field) => (
            <FieldRow
              key={field.name}
              field={field}
              value={values[field.name]}
              onChange={(v) => patch({ [field.name]: v })}
              values={values}
              onPatch={patch}
              relations={relations}
              errors={errors}
              path={field.name}
            />
          ))}
      </div>

      {showPreview && (
        <section className="a-card mt-5 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">پیش‌نمایش زنده (نسخه پیش‌نویس)</h2>
            <button type="button" className="a-btn" disabled={busy} onClick={() => send("draft")}>ذخیره پیش‌نویس و به‌روزرسانی</button>
          </div>
          <PreviewFrame path={def.previewPath} refreshKey={previewKey} />
        </section>
      )}

      <div className="sticky bottom-3 z-20 mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[#2a3462] bg-[#0b1022]/95 p-3 shadow-2xl backdrop-blur">
        <span className="text-xs text-slate-500">{dirty ? "● تغییرات ذخیره‌نشده" : ""}</span>
        <div className="ms-auto flex flex-wrap gap-2">
          <button type="button" className="a-btn" onClick={togglePreview} disabled={busy}>
            <Icon name="eye" size={15} />
            {showPreview ? "بستن پیش‌نمایش" : "پیش‌نمایش"}
          </button>
          {doc.draft && (
            <button type="button" className="a-btn" onClick={discard} disabled={busy}>حذف پیش‌نویس</button>
          )}
          <button type="button" className="a-btn" onClick={() => send("draft")} disabled={busy}>ذخیره پیش‌نویس</button>
          <button type="button" className="a-btn a-btn-primary" onClick={publish} disabled={busy}>انتشار</button>
        </div>
      </div>
    </>
  );
}

/** Instant, unsaved preview of the design tokens. */
function ThemeSample({ values }: { values: ThemeData }) {
  return (
    <div data-button={values.buttonStyle} data-card={values.cardStyle} style={{ ...themeVariables(values), background: "var(--c-bg)", color: "var(--c-text)" } as CSSProperties} className="relative mb-5 overflow-hidden rounded-2xl border border-[#2a3462] p-6">
      <div className="absolute -top-20 end-10 size-56 rounded-full blur-[80px]" style={{ background: "color-mix(in srgb, var(--c-primary) 45%, transparent)" }} />
      <div className="relative grid gap-5 md:grid-cols-2">
        <div>
          <p className="eyebrow">نمونه زنده</p>
          <p className="mt-3 text-3xl font-black">
            طراحی با <span className="text-gradient">هویت SONIC</span>
          </p>
          <p className="mt-2 text-sm" style={{ color: "var(--c-muted)" }}>متن کم‌رنگ برای بررسی خوانایی و کنتراست.</p>
          <div className="mt-4 flex gap-2">
            <span className="btn btn-primary btn-sm">دکمه اصلی</span>
            <span className="btn btn-ghost btn-sm">دکمه دوم</span>
          </div>
        </div>
        <div className="card p-5">
          <p className="font-extrabold">کارت نمونه</p>
          <p className="mt-2 text-sm" style={{ color: "var(--c-muted)" }}>ظاهر کارت‌ها، گردی گوشه و سطح رنگی.</p>
          <div className="mt-3 flex gap-2">
            <span className="chip">برچسب</span>
            <span className="chip" style={{ borderColor: "var(--c-accent)", color: "var(--c-accent)" }}>تأکید</span>
            <span className="chip" style={{ borderColor: "var(--c-secondary)", color: "var(--c-secondary)" }}>ثانویه</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function LogoSample({ values }: { values: Values }) {
  const { assets } = useMedia();
  const url = (id: unknown) => {
    const asset = assets.find((a) => a.id === id);
    return asset ? assetUrl(asset) : undefined;
  };
  const chosen = url(values.variant === "alt" ? values.altLogoId : values.mainLogoId) ?? url(values.mainLogoId);
  const height = Number(values.height) || 36;
  return (
    <div className="mb-5 grid gap-3 md:grid-cols-2">
      {[
        { label: "روی پس‌زمینه تیره", bg: "#07182c", color: "#eaf2fa", variant: "full" as const, src: url(values.darkLogoId) ?? chosen },
        { label: "روی پس‌زمینه روشن", bg: "#eaf2fa", color: "#07182c", variant: "light" as const, src: url(values.lightLogoId) ?? chosen },
      ].map((sample) => (
        <div key={sample.label} className="rounded-2xl border border-[#2a3462] p-6" style={{ background: sample.bg, color: sample.color }}>
          <p className="mb-4 text-xs opacity-60">{sample.label}</p>
          <BrandLogo src={sample.src} height={height} showName={Boolean(values.showName)} variant={sample.variant} />
        </div>
      ))}
    </div>
  );
}
