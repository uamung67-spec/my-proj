"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Markdown } from "@/components/Markdown";
import type { Field, Option, RelationOptions } from "@/lib/cms/types";
import { THEME_PRESETS } from "@/lib/theme";
import { cn, slugify, textDir } from "@/lib/utils";
import { MediaPicker, MediaThumb, useMedia } from "./media";

type Values = Record<string, unknown>;
type Row = Record<string, unknown>;

export function emptyValue(field: Field): unknown {
  switch (field.type) {
    case "number":
      return field.default ?? field.min ?? 0;
    case "boolean":
      return field.default ?? false;
    case "select":
      return field.options?.[0]?.value ?? "";
    case "media":
    case "relation":
    case "datetime":
      return null;
    case "mediaList":
    case "relationList":
    case "tags":
    case "repeater":
    case "themePresets":
      return [];
    case "sections":
    case "toggleList":
      return field.default ?? [];
    default:
      return "";
  }
}

export const initialValues = (fields: Field[], source?: Values | null): Values =>
  Object.fromEntries(fields.map((f) => [f.name, source?.[f.name] ?? emptyValue(f)]));

type Props = {
  field: Field;
  value: unknown;
  onChange: (value: unknown) => void;
  values: Values;
  onPatch: (patch: Values) => void;
  relations: RelationOptions;
  errors: Record<string, string>;
  path: string;
};

export function FieldRow(props: Props) {
  const { field, errors, path } = props;
  const error = errors[path];
  const wide = ["markdown", "textarea", "repeater", "sections", "toggleList", "themePresets", "mediaList", "relationList", "tags"].includes(field.type);
  if (field.type === "boolean") {
    return (
      <div className="flex items-center justify-between gap-4 rounded-xl border border-[#1c2444] bg-[#080c1c] px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-slate-200">{field.label}</p>
          {field.help && <p className="a-help">{field.help}</p>}
        </div>
        <Switch checked={Boolean(props.value)} onChange={props.onChange} label={field.label} />
      </div>
    );
  }
  const Wrapper = ["text", "slug", "number", "url", "email", "textarea", "datetime", "select", "relation"].includes(field.type) ? "label" : "div";
  return (
    <div className={cn(wide && "md:col-span-2")}>
      <Wrapper className="block">
        <span className="a-label">
          {field.label}
          {field.required && <span className="text-rose-400"> *</span>}
        </span>
        <Control {...props} />
      </Wrapper>
      {field.help && <p className="a-help">{field.help}</p>}
      {error && <p className="mt-1 text-xs text-rose-400">{error}</p>}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", checked ? "bg-[#1f6bff]" : "bg-[#222b50]")}>
      <span className={cn("absolute top-1 size-5 rounded-full bg-white transition-all", checked ? "start-6" : "start-1")} />
    </button>
  );
}

function Control({ field, value, onChange, values, onPatch, relations, errors, path }: Props) {
  const text = typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
  const ltr = field.ltr || field.type === "url" || field.type === "email" ? "ltr" : undefined;
  switch (field.type) {
    case "text":
    case "url":
    case "email":
      return <input className="a-input" dir={ltr} value={text} maxLength={field.max} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />;
    case "slug":
      return (
        <span className="flex gap-2">
          <input className="a-input" dir="ltr" value={text} onChange={(e) => onChange(e.target.value)} />
          <button type="button" className="a-btn" onClick={() => onChange(slugify(String(values.title ?? values.name ?? "")))}>ساخت</button>
        </span>
      );
    case "textarea":
      return <textarea className="a-input leading-7" rows={4} value={text} maxLength={field.max} onChange={(e) => onChange(e.target.value)} />;
    case "markdown":
      return <MarkdownEditor value={text} onChange={onChange} />;
    case "number":
      return field.max !== undefined && field.max <= 3 ? (
        <span className="flex items-center gap-3">
          <input type="range" className="flex-1 accent-[#1f6bff]" min={field.min} max={field.max} step={field.step ?? 1} value={Number(value ?? 0)} onChange={(e) => onChange(Number(e.target.value))} />
          <span className="w-10 text-center text-sm">{Number(value ?? 0).toLocaleString("fa-IR")}</span>
        </span>
      ) : (
        <input type="number" dir="ltr" className="a-input" min={field.min} max={field.max} step={field.step} value={text} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />
      );
    case "select":
      return (
        <select className="a-input" value={text} onChange={(e) => onChange(e.target.value)}>
          {field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    case "color":
      return (
        <span className="flex gap-2">
          <input type="color" aria-label={field.label} className="h-11 w-14 cursor-pointer rounded-xl border border-[#222b50] bg-transparent p-1" value={/^#[0-9a-f]{6}$/i.test(text) ? text : "#1f6bff"} onChange={(e) => onChange(e.target.value)} />
          <input className="a-input font-mono" dir="ltr" value={text} placeholder="#1f6bff" onChange={(e) => onChange(e.target.value)} aria-label={`${field.label} (کد)`} />
          {!field.required && text && <button type="button" className="a-btn" onClick={() => onChange("")}>پاک</button>}
        </span>
      );
    case "datetime": {
      const date = value ? new Date(value as string) : null;
      const local = date && !Number.isNaN(date.getTime()) ? new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "";
      return <input type="datetime-local" dir="ltr" className="a-input" value={local} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)} />;
    }
    case "tags":
      return <TagInput value={(value as string[]) ?? []} onChange={onChange} label={field.label} />;
    case "media":
      return <MediaField kind={field.mediaKind ?? "image"} value={(value as number | null) ?? null} onChange={onChange} />;
    case "mediaList":
      return <MediaListField kind={field.mediaKind ?? "image"} value={(value as number[]) ?? []} onChange={onChange} />;
    case "relation":
      return (
        <select className="a-input" value={value ? String(value) : ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
          <option value="">— بدون انتخاب —</option>
          {relations[field.relation!]?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      );
    case "relationList":
      return <RelationList options={relations[field.relation!] ?? []} value={(value as number[]) ?? []} onChange={onChange} />;
    case "repeater":
      return <Repeater field={field} value={(value as Row[]) ?? []} onChange={onChange} relations={relations} errors={errors} path={path} />;
    case "sections":
      return <Sections field={field} value={(value as Row[]) ?? []} onChange={onChange} relations={relations} errors={errors} path={path} />;
    case "toggleList":
      return <ToggleList options={field.options ?? []} value={(value as Row[]) ?? []} onChange={onChange} />;
    case "themePresets":
      return <ThemePresets value={(value as Row[]) ?? []} onChange={onChange} values={values} onPatch={onPatch} />;
    default:
      return null;
  }
}

function move<T>(list: T[], index: number, delta: number) {
  const next = [...list];
  const target = index + delta;
  if (target < 0 || target >= next.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function OrderButtons({ index, length, onMove }: { index: number; length: number; onMove: (delta: number) => void }) {
  return (
    <span className="inline-flex gap-1">
      <button type="button" className="a-btn !min-h-8 !px-2" disabled={index === 0} onClick={() => onMove(-1)} aria-label="انتقال به بالا">
        <Icon name="up" size={14} />
      </button>
      <button type="button" className="a-btn !min-h-8 !px-2" disabled={index === length - 1} onClick={() => onMove(1)} aria-label="انتقال به پایین">
        <Icon name="down" size={14} />
      </button>
    </span>
  );
}

function MarkdownEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [preview, setPreview] = useState(false);
  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-xs text-slate-500">
        <button type="button" className={cn("a-btn !min-h-8", !preview && "a-btn-primary")} onClick={() => setPreview(false)}>نوشتن</button>
        <button type="button" className={cn("a-btn !min-h-8", preview && "a-btn-primary")} onClick={() => setPreview(true)}>پیش‌نمایش</button>
        <span className="ms-auto hidden sm:inline">Markdown: ## تیتر · **پررنگ** · - فهرست · [متن](نشانی)</span>
      </div>
      {preview ? (
        <div className="min-h-40 rounded-xl border border-[#222b50] bg-[#070b19] p-4">
          <Markdown text={value || "—"} />
        </div>
      ) : (
        <textarea className="a-input leading-8" rows={10} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

function TagInput({ value, onChange, label }: { value: string[]; onChange: (v: string[]) => void; label: string }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const parts = draft.split(/[,،]/).map((s) => s.trim()).filter(Boolean);
    if (parts.length) onChange([...new Set([...value, ...parts])]);
    setDraft("");
  };
  return (
    <div className="a-input flex flex-wrap items-center gap-2 !py-2">
      {value.map((tag) => (
        <span key={tag} className="inline-flex items-center gap-1 rounded-lg bg-[#17204a] px-2.5 py-1 text-xs">
          {tag}
          <button type="button" onClick={() => onChange(value.filter((t) => t !== tag))} aria-label={`حذف ${tag}`}>
            <Icon name="close" size={12} />
          </button>
        </span>
      ))}
      <input
        className="min-w-32 flex-1 bg-transparent text-sm outline-none"
        value={draft}
        aria-label={label}
        placeholder="بنویسید و Enter بزنید"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "," || e.key === "،") {
            e.preventDefault();
            add();
          } else if (e.key === "Backspace" && !draft) onChange(value.slice(0, -1));
        }}
      />
    </div>
  );
}

function MediaField({ kind, value, onChange }: { kind: string; value: number | null; onChange: (v: number | null) => void }) {
  const [open, setOpen] = useState(false);
  const { assets } = useMedia();
  const asset = assets.find((a) => a.id === value);
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-[#222b50] bg-[#070b19] p-1">
        {asset ? <MediaThumb asset={asset} /> : <Icon name="image" className="text-slate-600" />}
      </span>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="a-btn" onClick={() => setOpen(true)}>{value ? "تغییر" : "انتخاب / آپلود"}</button>
        {value && <button type="button" className="a-btn a-btn-danger" onClick={() => onChange(null)}>حذف</button>}
        {value && !asset && <span className="text-xs text-amber-400">فایل یافت نشد</span>}
      </div>
      {open && <MediaPicker kind={kind} onClose={() => setOpen(false)} onSelect={([id]) => { onChange(id); setOpen(false); }} />}
    </div>
  );
}

function MediaListField({ kind, value, onChange }: { kind: string; value: number[]; onChange: (v: number[]) => void }) {
  const [open, setOpen] = useState(false);
  const { assets } = useMedia();
  return (
    <div>
      <ul className="flex flex-wrap gap-3">
        {value.map((id, i) => {
          const asset = assets.find((a) => a.id === id);
          return (
            <li key={id} className="w-32 rounded-xl border border-[#222b50] bg-[#070b19] p-2">
              <div className="grid h-20 place-items-center overflow-hidden">{asset ? <MediaThumb asset={asset} /> : <Icon name="image" />}</div>
              <div className="mt-2 flex justify-between">
                <OrderButtons index={i} length={value.length} onMove={(d) => onChange(move(value, i, d))} />
                <button type="button" className="a-btn a-btn-danger !min-h-8 !px-2" onClick={() => onChange(value.filter((x) => x !== id))} aria-label="حذف">
                  <Icon name="trash" size={14} />
                </button>
              </div>
            </li>
          );
        })}
        <li>
          <button type="button" className="grid h-[126px] w-32 place-items-center rounded-xl border border-dashed border-[#2a3462] text-slate-400 hover:border-[#1f6bff]" onClick={() => setOpen(true)}>
            <Icon name="plus" />
          </button>
        </li>
      </ul>
      {open && <MediaPicker kind={kind} multiple onClose={() => setOpen(false)} onSelect={(ids) => { onChange([...new Set([...value, ...ids])]); setOpen(false); }} />}
    </div>
  );
}

function RelationList({ options, value, onChange }: { options: Option[]; value: number[]; onChange: (v: number[]) => void }) {
  const label = (id: number) => options.find((o) => Number(o.value) === id)?.label;
  return (
    <div className="rounded-xl border border-[#222b50] bg-[#070b19] p-3">
      {value.length > 0 && (
        <ol className="mb-3 space-y-1.5 border-b border-[#1c2444] pb-3">
          {value.map((id, i) => (
            <li key={id} className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate">{label(id) ?? `#${id} (حذف‌شده)`}</span>
              <span className="flex gap-1">
                <OrderButtons index={i} length={value.length} onMove={(d) => onChange(move(value, i, d))} />
                <button type="button" className="a-btn !min-h-8 !px-2" onClick={() => onChange(value.filter((x) => x !== id))} aria-label="حذف">
                  <Icon name="close" size={14} />
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}
      <div className="grid max-h-48 gap-1 overflow-y-auto sm:grid-cols-2">
        {options.map((o) => (
          <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-[#111836]">
            <input type="checkbox" className="accent-[#1f6bff]" checked={value.includes(Number(o.value))} onChange={(e) => onChange(e.target.checked ? [...value, Number(o.value)] : value.filter((x) => x !== Number(o.value)))} />
            <span className="truncate">{o.label}</span>
          </label>
        ))}
        {!options.length && <p className="text-xs text-slate-500">موردی وجود ندارد.</p>}
      </div>
    </div>
  );
}

type NestedProps = { field: Field; value: Row[]; onChange: (v: Row[]) => void; relations: RelationOptions; errors: Record<string, string>; path: string };

function SubFields({ fields, row, onRow, relations, errors, path }: { fields: Field[]; row: Row; onRow: (row: Row) => void; relations: RelationOptions; errors: Record<string, string>; path: string }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {fields.map((sub) => (
        <FieldRow
          key={sub.name}
          field={sub}
          value={row[sub.name]}
          onChange={(v) => onRow({ ...row, [sub.name]: v })}
          values={row}
          onPatch={(patch) => onRow({ ...row, ...patch })}
          relations={relations}
          errors={errors}
          path={`${path}.${sub.name}`}
        />
      ))}
    </div>
  );
}

function Repeater({ field, value, onChange, relations, errors, path }: NestedProps) {
  const fields = field.fields ?? [];
  return (
    <div className="space-y-3">
      {value.map((row, i) => (
        <div key={i} className="rounded-xl border border-[#1c2444] bg-[#080c1c] p-3">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs text-slate-500">مورد {(i + 1).toLocaleString("fa-IR")}</span>
            <span className="flex gap-1">
              <OrderButtons index={i} length={value.length} onMove={(d) => onChange(move(value, i, d))} />
              <button type="button" className="a-btn a-btn-danger !min-h-8 !px-2" onClick={() => onChange(value.filter((_, n) => n !== i))} aria-label="حذف">
                <Icon name="trash" size={14} />
              </button>
            </span>
          </div>
          <SubFields fields={fields} row={row} onRow={(r) => onChange(value.map((x, n) => (n === i ? r : x)))} relations={relations} errors={errors} path={`${path}.${i}`} />
        </div>
      ))}
      <button type="button" className="a-btn" onClick={() => onChange([...value, initialValues(fields)])}>
        <Icon name="plus" size={15} />
        افزودن
      </button>
    </div>
  );
}

function Sections({ field, value, onChange, relations, errors, path }: NestedProps) {
  const [open, setOpen] = useState<string | null>(null);
  const label = (key: unknown) => field.options?.find((o) => o.value === key)?.label ?? String(key);
  return (
    <ol className="space-y-2">
      {value.map((row, i) => {
        const key = String(row.key);
        return (
          <li key={key} className={cn("rounded-xl border bg-[#080c1c]", row.enabled ? "border-[#2a3462]" : "border-[#161d38] opacity-70")}>
            <div className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <OrderButtons index={i} length={value.length} onMove={(d) => onChange(move(value, i, d))} />
              <button type="button" className="flex-1 text-start text-sm font-bold" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>
                <bdi dir={textDir(label(key))}>{label(key)}</bdi>
                {typeof row.title === "string" && row.title && <bdi dir={textDir(row.title)} className="ms-3 text-xs font-normal text-slate-500">{row.title}</bdi>}
              </button>
              {key === "hero" ? (
                <Link href="/admin/settings/hero" className="a-btn !min-h-8">ویرایش Hero</Link>
              ) : (
                <button type="button" className="a-btn !min-h-8" onClick={() => setOpen(open === key ? null : key)}>
                  <Icon name="edit" size={14} />
                </button>
              )}
              <Switch label={`نمایش ${label(key)}`} checked={row.enabled !== false} onChange={(v) => onChange(value.map((x, n) => (n === i ? { ...x, enabled: v } : x)))} />
            </div>
            {open === key && key !== "hero" && (
              <div className="border-t border-[#1c2444] p-3">
                <SubFields fields={field.fields ?? []} row={row} onRow={(r) => onChange(value.map((x, n) => (n === i ? r : x)))} relations={relations} errors={errors} path={`${path}.${key}`} />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function ToggleList({ options, value, onChange }: { options: Option[]; value: Row[]; onChange: (v: Row[]) => void }) {
  return (
    <ol className="space-y-2">
      {value.map((row, i) => (
        <li key={String(row.key)} className="flex items-center gap-3 rounded-xl border border-[#1c2444] bg-[#080c1c] px-3 py-2">
          <OrderButtons index={i} length={value.length} onMove={(d) => onChange(move(value, i, d))} />
          <span className="flex-1 text-sm">{options.find((o) => o.value === row.key)?.label}</span>
          <Switch label="نمایش" checked={row.enabled !== false} onChange={(v) => onChange(value.map((x, n) => (n === i ? { ...x, enabled: v } : x)))} />
        </li>
      ))}
    </ol>
  );
}

const COLOR_KEYS = ["primary", "secondary", "accent", "background", "surface", "text", "muted", "gradientFrom", "gradientTo"] as const;

function ThemePresets({ value, onChange, values, onPatch }: { value: Row[]; onChange: (v: Row[]) => void; values: Values; onPatch: (patch: Values) => void }) {
  const [name, setName] = useState("");
  const apply = (preset: Row) => onPatch(Object.fromEntries(COLOR_KEYS.map((k) => [k, preset[k]])));
  const card = (preset: Row, onDelete?: () => void) => {
    const active = COLOR_KEYS.every((k) => values[k] === preset[k]);
    return (
      <div key={String(preset.name)} className={cn("rounded-xl border p-3", active ? "border-[#1f6bff]" : "border-[#1c2444]")} style={{ background: String(preset.background) }}>
        <p className="truncate text-sm font-bold" style={{ color: String(preset.text) }}>{String(preset.name)}</p>
        <div className="mt-2 flex gap-1.5">
          {["primary", "secondary", "accent", "surface"].map((k) => (
            <span key={k} className="size-6 rounded-full border border-white/15" style={{ background: String(preset[k]) }} />
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <button type="button" className="a-btn !min-h-8 flex-1" onClick={() => apply(preset)}>{active ? "انتخاب‌شده" : "اعمال"}</button>
          {onDelete && (
            <button type="button" className="a-btn a-btn-danger !min-h-8 !px-2" onClick={onDelete} aria-label="حذف تم">
              <Icon name="trash" size={14} />
            </button>
          )}
        </div>
      </div>
    );
  };
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {THEME_PRESETS.map((p) => card(p))}
        {value.map((p, i) => card(p, () => onChange(value.filter((_, n) => n !== i))))}
      </div>
      <div className="mt-3 flex gap-2">
        <input className="a-input !w-56" placeholder="نام تم جدید" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        <button
          type="button"
          className="a-btn"
          disabled={!name.trim()}
          onClick={() => {
            onChange([...value, { name: name.trim(), ...Object.fromEntries(COLOR_KEYS.map((k) => [k, values[k]])) }]);
            setName("");
          }}
        >
          ذخیره رنگ‌های فعلی
        </button>
      </div>
    </div>
  );
}
