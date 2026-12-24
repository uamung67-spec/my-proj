"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import type { RelationOptions, ResourceDef } from "@/lib/cms/types";
import { cn } from "@/lib/utils";
import { FieldRow, initialValues } from "./fields";
import { api, ApiError, PageHeader, StatusBadge, useUI } from "./ui";

type Item = Record<string, unknown> & { id: number; status?: string; slug?: string; draft?: Record<string, unknown> | null };
type Action = "save" | "draft" | "publish" | "unpublish" | "archive";

const editable = (item: Item | null) => (item?.draft ? { ...item, ...item.draft } : item);

export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}

export function Tabs({ tabs, active, onSelect }: { tabs: string[]; active: string; onSelect: (tab: string) => void }) {
  if (tabs.length < 2) return null;
  return (
    <div role="tablist" className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
      {tabs.map((t) => (
        <button key={t} type="button" role="tab" aria-selected={t === active} onClick={() => onSelect(t)} className={cn("a-btn shrink-0", t === active && "a-btn-primary")}>
          {t}
        </button>
      ))}
    </div>
  );
}

export function ResourceEditor({ def, item: initialItem, relations }: { def: ResourceDef; item: Item | null; relations: RelationOptions }) {
  const router = useRouter();
  const { toast, confirm } = useUI();
  const [item, setItem] = useState(initialItem);
  const [values, setValues] = useState(() => initialValues(def.fields, editable(initialItem)));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const groups = [...new Set(def.fields.map((f) => f.group ?? "اصلی"))];
  const [tab, setTab] = useState(groups[0]);
  useUnsavedWarning(dirty);

  const patch = (next: Record<string, unknown>) => {
    setValues((v) => ({ ...v, ...next }));
    setDirty(true);
  };

  const run = async (action: Action) => {
    if (action === "publish" && item?.status === "published" && !(await confirm({ title: "انتشار تغییرات", message: "تغییرات بلافاصله در سایت عمومی دیده می‌شود." }))) return;
    if (action === "unpublish" && !(await confirm({ title: "عدم انتشار", message: "این مورد از سایت عمومی پنهان می‌شود." }))) return;
    if (action === "archive" && !(await confirm({ title: "آرشیو", message: "این مورد آرشیو و از سایت پنهان شود؟" }))) return;
    setBusy(true);
    setErrors({});
    try {
      if (!item) {
        const { item: created } = await api<{ item: Item }>(`/api/admin/resources/${def.key}`, { body: { action, data: values } });
        setDirty(false);
        toast(action === "publish" ? "منتشر شد." : "ذخیره شد.");
        router.replace(`/admin/${def.key}/${created.id}`);
        router.refresh();
        return;
      }
      const { item: updated } = await api<{ item: Item }>(`/api/admin/resources/${def.key}/${item.id}`, { method: "PUT", body: { action, data: values } });
      setItem(updated);
      setValues(initialValues(def.fields, editable(updated)));
      setDirty(false);
      const messages: Record<Action, string> = { save: "ذخیره شد.", draft: "پیش‌نویس ذخیره شد.", publish: "منتشر شد.", unpublish: "از انتشار خارج شد.", archive: "آرشیو شد." };
      toast(messages[action]);
      router.refresh();
    } catch (e) {
      const fields = e instanceof ApiError ? (e.fields ?? {}) : {};
      setErrors(fields);
      const first = Object.keys(fields)[0]?.split(".")[0];
      const group = def.fields.find((f) => f.name === first)?.group;
      if (group) setTab(group);
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    if (!item || !(await confirm({ title: "حذف پیش‌نویس", message: "تغییرات منتشرنشده حذف می‌شوند.", danger: true }))) return;
    const { item: updated } = await api<{ item: Item }>(`/api/admin/resources/${def.key}/${item.id}`, { method: "PUT", body: { action: "discard" } });
    setItem(updated);
    setValues(initialValues(def.fields, updated));
    setDirty(false);
    toast("پیش‌نویس حذف شد.");
    router.refresh();
  };

  const remove = async () => {
    if (!item || !(await confirm({ title: `حذف ${def.singular}`, message: "این عمل از تاریخچه قابل بازگردانی است.", danger: true, confirmLabel: "حذف" }))) return;
    try {
      await api(`/api/admin/resources/${def.key}/${item.id}`, { method: "DELETE" });
      setDirty(false);
      toast("حذف شد.");
      router.push(`/admin/${def.key}`);
      router.refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const status = item?.status;
  const previewPath = def.publicPath && item?.slug ? `${def.publicPath}${item.slug}` : null;

  return (
    <>
      <PageHeader
        title={item ? `ویرایش ${def.singular}` : `${def.singular} جدید`}
        description={item ? String(item[def.titleField] ?? "") : def.description}
        actions={
          <>
            {status && def.workflow !== "plain" && <StatusBadge status={status} />}
            {item?.draft && <span className="rounded-full bg-sky-500/15 px-3 py-1 text-xs text-sky-300">تغییرات منتشرنشده دارد</span>}
            <Link href={`/admin/${def.key}`} className="a-btn">
              بازگشت به فهرست
            </Link>
          </>
        }
      />
      <Tabs tabs={groups} active={tab} onSelect={setTab} />
      <form
        className="a-card grid gap-5 p-5 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(def.workflow === "full" ? "draft" : "save");
        }}
      >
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
      </form>

      <div className="sticky bottom-3 z-20 mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[#2a3462] bg-[#0b1022]/95 p-3 shadow-2xl backdrop-blur">
        <span className="text-xs text-slate-500">{dirty ? "● تغییرات ذخیره‌نشده" : ""}</span>
        <div className="ms-auto flex flex-wrap gap-2">
          {previewPath && (
            <a className="a-btn" target="_blank" rel="noopener" href={`/api/admin/preview?path=${encodeURIComponent(previewPath)}`} title="پیش‌نویس ذخیره‌شده را نشان می‌دهد">
              <Icon name="eye" size={15} />
              پیش‌نمایش
            </a>
          )}
          {item && (
            <button type="button" className="a-btn a-btn-danger" onClick={remove} disabled={busy}>
              حذف
            </button>
          )}
          {def.workflow === "plain" && (
            <button type="button" className="a-btn a-btn-primary" onClick={() => run(item ? "save" : "publish")} disabled={busy}>
              ذخیره
            </button>
          )}
          {def.workflow === "simple" && (
            <>
              {item && status === "published" && (
                <button type="button" className="a-btn" onClick={() => run("unpublish")} disabled={busy}>پنهان‌کردن</button>
              )}
              <button type="button" className="a-btn" onClick={() => run(item ? "save" : "draft")} disabled={busy}>
                {item ? "ذخیره" : "ذخیره پیش‌نویس"}
              </button>
              {status !== "published" && (
                <button type="button" className="a-btn a-btn-primary" onClick={() => run("publish")} disabled={busy}>انتشار</button>
              )}
            </>
          )}
          {def.workflow === "full" && (
            <>
              {item?.draft && (
                <button type="button" className="a-btn" onClick={discard} disabled={busy}>حذف پیش‌نویس</button>
              )}
              {item && status !== "archived" && (
                <button type="button" className="a-btn" onClick={() => run("archive")} disabled={busy}>آرشیو</button>
              )}
              {status === "published" && (
                <button type="button" className="a-btn" onClick={() => run("unpublish")} disabled={busy}>عدم انتشار</button>
              )}
              <button type="button" className="a-btn" onClick={() => run("draft")} disabled={busy}>ذخیره پیش‌نویس</button>
              <button type="button" className="a-btn a-btn-primary" onClick={() => run("publish")} disabled={busy}>
                {status === "published" ? "انتشار تغییرات" : "انتشار"}
              </button>
            </>
          )}
        </div>
      </div>
    </>
  );
}
