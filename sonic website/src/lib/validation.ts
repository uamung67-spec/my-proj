import type { Field } from "./cms/types";
import { isSafeHref, slugify } from "./utils";

export type Errors = Record<string, string>;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const toText = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

const toId = (v: unknown) => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null;
};

export function validateFields(fields: Field[], input: unknown) {
  const source = isRecord(input) ? input : {};
  const data: Record<string, unknown> = {};
  const errors: Errors = {};
  for (const field of fields) {
    data[field.name] = validateValue(field, source[field.name], field.name, errors);
  }
  return { data, errors };
}

function validateValue(field: Field, raw: unknown, path: string, errors: Errors): unknown {
  const fail = (message: string) => {
    errors[path] = `${field.label}: ${message}`;
  };
  switch (field.type) {
    case "text":
    case "textarea":
    case "markdown":
    case "email":
    case "url":
    case "color":
    case "slug": {
      let value = toText(raw);
      const max = field.max ?? (field.type === "markdown" ? 40000 : field.type === "textarea" ? 4000 : 500);
      if (field.required && !value) fail("الزامی است.");
      if (value.length > max) fail(`حداکثر ${max} نویسه.`);
      if (value && field.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) fail("ایمیل معتبر نیست.");
      if (value && field.type === "url" && !isSafeHref(value)) fail("نشانی باید با https:// یا / شروع شود.");
      if (field.type === "color") {
        value = value.toLowerCase();
        if (value && !/^#[0-9a-f]{6}$/.test(value)) fail("کد رنگ باید به شکل ‎#RRGGBB باشد.");
      }
      if (field.type === "slug") value = slugify(value);
      return value;
    }
    case "number": {
      if (raw === "" || raw === null || raw === undefined) return field.default ?? field.min ?? 0;
      const n = Number(raw);
      if (!Number.isFinite(n)) {
        fail("عدد معتبر نیست.");
        return field.min ?? 0;
      }
      if (field.min !== undefined && n < field.min) fail(`حداقل ${field.min}.`);
      if (field.max !== undefined && n > field.max) fail(`حداکثر ${field.max}.`);
      return n;
    }
    case "boolean":
      if (raw === undefined && field.default !== undefined) return Boolean(field.default);
      return raw === true || raw === "true";
    case "select": {
      const options = field.options ?? [];
      return options.some((o) => o.value === raw) ? raw : (options[0]?.value ?? "");
    }
    case "datetime": {
      if (!raw) return null;
      const date = new Date(String(raw));
      if (Number.isNaN(date.getTime())) {
        fail("تاریخ معتبر نیست.");
        return null;
      }
      return date.toISOString();
    }
    case "media":
    case "relation":
      return toId(raw);
    case "mediaList":
    case "relationList": {
      const list = Array.isArray(raw) ? raw.map(toId).filter((v): v is number => v !== null) : [];
      return [...new Set(list)].slice(0, 60);
    }
    case "tags": {
      const list = Array.isArray(raw) ? raw.map((v) => toText(v).slice(0, 80)).filter(Boolean) : [];
      return [...new Set(list)].slice(0, 40);
    }
    case "repeater":
    case "themePresets": {
      const rows = Array.isArray(raw) ? raw.slice(0, 50) : [];
      return rows.map((row, index) => {
        const source = isRecord(row) ? row : {};
        const out: Record<string, unknown> = {};
        for (const sub of field.fields ?? []) {
          out[sub.name] = validateValue(sub, source[sub.name], `${path}.${index}.${sub.name}`, errors);
        }
        return out;
      });
    }
    case "sections":
    case "toggleList": {
      const options = field.options ?? [];
      const defaults = (Array.isArray(field.default) ? field.default : []) as Record<string, unknown>[];
      const seen = new Set<string>();
      const rows: Record<string, unknown>[] = [];
      const input = Array.isArray(raw) ? raw : [];
      for (const item of input) {
        if (!isRecord(item) || typeof item.key !== "string") continue;
        if (seen.has(item.key) || !options.some((o) => o.value === item.key)) continue;
        seen.add(item.key);
        const out: Record<string, unknown> = { key: item.key, enabled: item.enabled !== false };
        for (const sub of field.fields ?? []) {
          out[sub.name] = validateValue(sub, item[sub.name], `${path}.${item.key}.${sub.name}`, errors);
        }
        rows.push(out);
      }
      for (const option of options) {
        if (seen.has(option.value)) continue;
        const base = defaults.find((d) => d.key === option.value) ?? { key: option.value, enabled: true };
        rows.push({ ...base });
      }
      return rows;
    }
    default:
      return raw;
  }
}
