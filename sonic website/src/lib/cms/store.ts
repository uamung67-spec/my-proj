import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  documents,
  faqs,
  navItems,
  posts,
  processSteps,
  projectCategories,
  projects,
  serviceCategories,
  services,
  statistics,
  teamMembers,
  testimonials,
} from "@/db/schema";
import { addRevision, audit } from "@/lib/audit";
import { HttpError } from "@/lib/http";
import { slugify } from "@/lib/utils";
import { validateFields } from "@/lib/validation";
import { DOCUMENTS, type DocumentKey } from "./documents";
import { RESOURCES } from "./resources";
import type { Field, RelationOptions, ResourceDef, ResourceKey } from "./types";

export type Row = Record<string, unknown> & { id: number; status?: string; draft?: Record<string, unknown> | null };
export type ItemAction = "save" | "draft" | "publish" | "unpublish" | "archive";

const TABLES: Record<ResourceKey, any> = {
  projects,
  "project-categories": projectCategories,
  services,
  "service-categories": serviceCategories,
  testimonials,
  statistics,
  process: processSteps,
  faqs,
  posts,
  team: teamMembers,
  navigation: navItems,
};

type Actor = { name: string };
const DATE_COLUMNS = ["publishedAt", "createdAt", "updatedAt"];

export async function listRows(key: ResourceKey): Promise<Row[]> {
  const table = TABLES[key];
  return db.select().from(table).orderBy(asc(table.sortOrder), desc(table.id)) as unknown as Promise<Row[]>;
}

export async function getRow(key: ResourceKey, id: number): Promise<Row | null> {
  const table = TABLES[key];
  const [row] = (await db.select().from(table).where(eq(table.id, id)).limit(1)) as unknown as Row[];
  return row ?? null;
}

export const rowTitle = (def: ResourceDef, row: Record<string, unknown>) => String(row[def.titleField] ?? "").slice(0, 120);

function toColumns(def: ResourceDef, data: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const field of def.fields) {
    if (!(field.name in data)) continue;
    let value = data[field.name];
    if (field.type === "datetime") value = value ? new Date(String(value)) : null;
    out[field.name] = value;
  }
  return out;
}

async function slugTaken(key: ResourceKey, slug: string, exceptId: number | null) {
  const table = TABLES[key];
  const where = exceptId ? and(eq(table.slug, slug), ne(table.id, exceptId)) : eq(table.slug, slug);
  const [found] = await db.select({ id: table.id }).from(table).where(where).limit(1);
  return Boolean(found);
}

async function applySlug(key: ResourceKey, def: ResourceDef, data: Record<string, unknown>, exceptId: number | null) {
  if (!def.fields.some((f) => f.type === "slug")) return;
  const explicit = Boolean(data.slug);
  const base = String(data.slug || slugify(String(data[def.titleField] ?? "")) || `item-${Date.now().toString(36)}`);
  let slug = base;
  for (let i = 2; await slugTaken(key, slug, exceptId); i++) {
    if (explicit) throw new HttpError(422, "این آدرس (Slug) قبلاً استفاده شده است.", { slug: "این Slug تکراری است." });
    slug = `${base}-${i}`;
  }
  data.slug = slug;
}

function validate(def: ResourceDef, input: unknown) {
  const { data, errors } = validateFields(def.fields, input);
  if (Object.keys(errors).length) throw new HttpError(422, Object.values(errors)[0], errors);
  return data;
}

export async function createRow(actor: Actor, key: ResourceKey, input: unknown, action: ItemAction, ip = "") {
  const def = RESOURCES[key];
  const table = TABLES[key];
  const data = validate(def, input);
  await applySlug(key, def, data, null);
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${table.sortOrder}), 0)::int` }).from(table);
  const values: Record<string, unknown> = { ...toColumns(def, data), sortOrder: max + 1 };
  if (def.workflow !== "plain") {
    values.status = action === "publish" ? "published" : "draft";
    if (action === "publish" && "publishedAt" in table) values.publishedAt = values.publishedAt ?? new Date();
  }
  const [row] = (await db.insert(table).values(values).returning()) as unknown as Row[];
  await audit(actor, action === "publish" ? "انتشار" : "ایجاد", def.singular, row.id, rowTitle(def, row), ip);
  return row;
}

export async function updateRow(actor: Actor, key: ResourceKey, id: number, input: unknown, action: ItemAction, ip = "") {
  const def = RESOURCES[key];
  const table = TABLES[key];
  const existing = await getRow(key, id);
  if (!existing) throw new HttpError(404, "مورد یافت نشد.");

  const data = input === undefined ? null : validate(def, input);
  if (data) await applySlug(key, def, data, id);

  // Saving a draft of a live item keeps the public version untouched.
  if (action === "draft" && def.workflow === "full" && existing.status === "published") {
    if (!data) throw new HttpError(400, "داده‌ای برای ذخیره وجود ندارد.");
    const [row] = (await db.update(table).set({ draft: data, updatedAt: new Date() }).where(eq(table.id, id)).returning()) as unknown as Row[];
    await audit(actor, "ذخیره پیش‌نویس", def.singular, id, rowTitle(def, row), ip);
    return row;
  }

  await addRevision(actor, key, id, rowTitle(def, existing), action, existing);
  const source = data ?? (action === "publish" ? existing.draft : null);
  const values: Record<string, unknown> = { ...(source ? toColumns(def, source) : {}), updatedAt: new Date() };
  if (def.workflow === "full") values.draft = null;
  if (action === "publish") {
    values.status = "published";
    if ("publishedAt" in table) values.publishedAt = values.publishedAt ?? existing.publishedAt ?? new Date();
  } else if (action === "unpublish") {
    values.status = "draft";
  } else if (action === "archive") {
    values.status = "archived";
  }
  if (values.publishedAt === null && existing.publishedAt && action !== "publish") values.publishedAt = existing.publishedAt;

  const [row] = (await db.update(table).set(values).where(eq(table.id, id)).returning()) as unknown as Row[];
  const labels: Record<ItemAction, string> = { save: "ویرایش", draft: "ذخیره پیش‌نویس", publish: "انتشار", unpublish: "عدم انتشار", archive: "آرشیو" };
  await audit(actor, labels[action], def.singular, id, rowTitle(def, row), ip);
  return row;
}

export async function discardRowDraft(actor: Actor, key: ResourceKey, id: number, ip = "") {
  const def = RESOURCES[key];
  if (def.workflow !== "full") return;
  const table = TABLES[key];
  await db.update(table).set({ draft: null }).where(eq(table.id, id));
  await audit(actor, "حذف پیش‌نویس", def.singular, id, "", ip);
}

export async function deleteRow(actor: Actor, key: ResourceKey, id: number, ip = "") {
  const def = RESOURCES[key];
  const table = TABLES[key];
  const existing = await getRow(key, id);
  if (!existing) throw new HttpError(404, "مورد یافت نشد.");
  await addRevision(actor, key, id, rowTitle(def, existing), "delete", existing);
  await db.delete(table).where(eq(table.id, id));
  await audit(actor, "حذف", def.singular, id, rowTitle(def, existing), ip);
}

export async function reorderRows(actor: Actor, key: ResourceKey, ids: number[], ip = "") {
  const table = TABLES[key];
  await db.transaction(async (tx) => {
    for (const [index, id] of ids.entries()) {
      await tx.update(table).set({ sortOrder: index + 1 }).where(eq(table.id, id));
    }
  });
  await audit(actor, "تغییر ترتیب", RESOURCES[key].label, "", "", ip);
}

export async function restoreRow(actor: Actor, key: ResourceKey, snapshot: Record<string, unknown>, ip = "") {
  const def = RESOURCES[key];
  const table = TABLES[key];
  const values: Record<string, unknown> = { ...snapshot };
  for (const column of DATE_COLUMNS) {
    if (values[column]) values[column] = new Date(String(values[column]));
  }
  values.updatedAt = new Date();
  const id = Number(snapshot.id);
  if (typeof values.slug === "string" && (await slugTaken(key, values.slug, id))) values.slug = `${values.slug}-restored`;
  if ("categoryId" in values && values.categoryId) {
    const categoryKey = key === "projects" ? "project-categories" : "service-categories";
    if (!(await getRow(categoryKey, Number(values.categoryId)))) values.categoryId = null;
  }
  const existing = await getRow(key, id);
  if (existing) {
    await addRevision(actor, key, id, rowTitle(def, existing), "restore", existing);
    await db.update(table).set(values).where(eq(table.id, id));
  } else {
    await db.insert(table).values(values);
  }
  await audit(actor, "بازگردانی نسخه", def.singular, id, rowTitle(def, values), ip);
}

/* ───────────── Singleton documents ───────────── */

const withDefaults = (key: DocumentKey, value: Record<string, unknown> | null | undefined) =>
  ({ ...DOCUMENTS[key].defaults, ...(value ?? {}) }) as Record<string, unknown>;

export async function readDocument(key: DocumentKey) {
  const [row] = await db.select().from(documents).where(eq(documents.key, key)).limit(1);
  return {
    published: withDefaults(key, row?.published),
    draft: row?.draft ? withDefaults(key, row.draft) : null,
    publishedAt: row?.publishedAt ?? null,
    updatedAt: row?.updatedAt ?? null,
  };
}

export async function writeDocument(actor: Actor, key: DocumentKey, input: unknown, action: "draft" | "publish", ip = "") {
  const def = DOCUMENTS[key];
  const current = await readDocument(key);
  const source = input === undefined ? current.draft : input;
  if (!source) throw new HttpError(400, "پیش‌نویسی برای انتشار وجود ندارد.");
  const { data, errors } = validateFields(def.fields, source);
  if (Object.keys(errors).length) throw new HttpError(422, Object.values(errors)[0], errors);

  const now = new Date();
  if (action === "draft") {
    await db
      .insert(documents)
      .values({ key, published: current.published, draft: data })
      .onConflictDoUpdate({ target: documents.key, set: { draft: data, updatedAt: now } });
  } else {
    await addRevision(actor, "document", key, def.label, "publish", current.published);
    await db
      .insert(documents)
      .values({ key, published: data })
      .onConflictDoUpdate({ target: documents.key, set: { published: data, draft: null, updatedAt: now, publishedAt: now } });
  }
  await audit(actor, action === "draft" ? "ذخیره پیش‌نویس" : "انتشار", def.label, key, "", ip);
  return data;
}

export async function discardDocumentDraft(actor: Actor, key: DocumentKey, ip = "") {
  await db.update(documents).set({ draft: null }).where(eq(documents.key, key));
  await audit(actor, "حذف پیش‌نویس", DOCUMENTS[key].label, key, "", ip);
}

/* ───────────── Relation options for admin forms ───────────── */

function relationKeys(fields: Field[], into: Set<ResourceKey>) {
  for (const field of fields) {
    if (field.relation) into.add(field.relation);
    if (field.fields) relationKeys(field.fields, into);
  }
  return into;
}

export async function relationOptions(fields: Field[]): Promise<RelationOptions> {
  const out: RelationOptions = {};
  for (const key of relationKeys(fields, new Set())) {
    const def = RESOURCES[key];
    out[key] = (await listRows(key)).map((row) => ({ value: String(row.id), label: rowTitle(def, row) }));
  }
  return out;
}
