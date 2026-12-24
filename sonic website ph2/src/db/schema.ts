import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export type TitleDescription = { title: string; description: string };
export type LinkItem = { label: string; url: string };
export type ContentStatus = "draft" | "published" | "archived";
export type RequestStatus = "new" | "in_review" | "replied" | "archived";
export type Role = "owner" | "editor";

const id = () => serial("id").primaryKey();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const sortOrder = () => integer("sort_order").notNull().default(0);
const status = () => text("status").$type<ContentStatus>().notNull().default("draft");
const draft = () => jsonb("draft").$type<Record<string, unknown> | null>();
const seoColumns = () => ({
  seoTitle: text("seo_title").notNull().default(""),
  seoDescription: text("seo_description").notNull().default(""),
  ogImageId: integer("og_image_id"),
  noindex: boolean("noindex").notNull().default(false),
});

/* ───────────── Auth & security ───────────── */

export const adminUsers = pgTable("admin_users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").$type<Role>().notNull().default("editor"),
  totpSecret: text("totp_secret"),
  totpPending: text("totp_pending"),
  totpEnabled: boolean("totp_enabled").notNull().default(false),
  createdAt: createdAt(),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
});

export const adminSessions = pgTable("admin_sessions", {
  id: id(),
  tokenHash: text("token_hash").notNull().unique(),
  userId: integer("user_id")
    .notNull()
    .references(() => adminUsers.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  ip: text("ip").notNull().default(""),
  userAgent: text("user_agent").notNull().default(""),
  createdAt: createdAt(),
});

export const rateEvents = pgTable(
  "rate_events",
  { id: id(), bucket: text("bucket").notNull(), createdAt: createdAt() },
  (t) => [index("rate_events_bucket_idx").on(t.bucket, t.createdAt)],
);

/* ───────────── Singleton documents (settings, homepage, theme, …) ───────────── */

export const documents = pgTable("documents", {
  key: text("key").primaryKey(),
  published: jsonb("published").$type<Record<string, unknown>>().notNull(),
  draft: draft(),
  updatedAt: updatedAt(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ───────────── Collections ───────────── */

export const projectCategories = pgTable("project_categories", {
  id: id(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  sortOrder: sortOrder(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const projects = pgTable("projects", {
  id: id(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  summary: text("summary").notNull().default(""),
  description: text("description").notNull().default(""),
  categoryId: integer("category_id").references(() => projectCategories.id, {
    onDelete: "set null",
  }),
  platform: text("platform").notNull().default("other"),
  accent: text("accent").notNull().default(""),
  coverId: integer("cover_id"),
  logoId: integer("logo_id"),
  gallery: jsonb("gallery").$type<number[]>().notNull().default([]),
  videoId: integer("video_id"),
  videoUrl: text("video_url").notNull().default(""),
  problem: text("problem").notNull().default(""),
  solution: text("solution").notNull().default(""),
  features: jsonb("features").$type<TitleDescription[]>().notNull().default([]),
  steps: jsonb("steps").$type<TitleDescription[]>().notNull().default([]),
  technologies: jsonb("technologies").$type<string[]>().notNull().default([]),
  results: text("results").notNull().default(""),
  demoUrl: text("demo_url").notNull().default(""),
  links: jsonb("links").$type<LinkItem[]>().notNull().default([]),
  relatedIds: jsonb("related_ids").$type<number[]>().notNull().default([]),
  serviceIds: jsonb("service_ids").$type<number[]>().notNull().default([]),
  featured: boolean("featured").notNull().default(false),
  status: status(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  sortOrder: sortOrder(),
  ...seoColumns(),
  draft: draft(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const serviceCategories = pgTable("service_categories", {
  id: id(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  sortOrder: sortOrder(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const services = pgTable("services", {
  id: id(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  categoryId: integer("category_id").references(() => serviceCategories.id, {
    onDelete: "set null",
  }),
  icon: text("icon").notNull().default("spark"),
  imageId: integer("image_id"),
  summary: text("summary").notNull().default(""),
  description: text("description").notNull().default(""),
  useCases: jsonb("use_cases").$type<string[]>().notNull().default([]),
  features: jsonb("features").$type<string[]>().notNull().default([]),
  steps: jsonb("steps").$type<TitleDescription[]>().notNull().default([]),
  relatedProjectIds: jsonb("related_project_ids").$type<number[]>().notNull().default([]),
  status: status(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  sortOrder: sortOrder(),
  ...seoColumns(),
  draft: draft(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const testimonials = pgTable("testimonials", {
  id: id(),
  name: text("name").notNull(),
  role: text("role").notNull().default(""),
  quote: text("quote").notNull(),
  imageId: integer("image_id"),
  imageConsent: boolean("image_consent").notNull().default(false),
  status: status(),
  sortOrder: sortOrder(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const statistics = pgTable("statistics", {
  id: id(),
  title: text("title").notNull(),
  value: text("value").notNull().default(""),
  unit: text("unit").notNull().default(""),
  description: text("description").notNull().default(""),
  source: text("source").notNull().default("manual"),
  status: status(),
  sortOrder: sortOrder(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const processSteps = pgTable("process_steps", {
  id: id(),
  title: text("title").notNull(),
  number: text("number").notNull().default(""),
  description: text("description").notNull().default(""),
  status: status(),
  sortOrder: sortOrder(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const faqs = pgTable("faqs", {
  id: id(),
  question: text("question").notNull(),
  answer: text("answer").notNull(),
  status: status(),
  sortOrder: sortOrder(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const posts = pgTable("blog_posts", {
  id: id(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  excerpt: text("excerpt").notNull().default(""),
  content: text("content").notNull().default(""),
  coverId: integer("cover_id"),
  category: text("category").notNull().default(""),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  author: text("author").notNull().default(""),
  status: status(),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  sortOrder: sortOrder(),
  ...seoColumns(),
  draft: draft(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const teamMembers = pgTable("team_members", {
  id: id(),
  name: text("name").notNull(),
  role: text("role").notNull().default(""),
  bio: text("bio").notNull().default(""),
  imageId: integer("image_id"),
  links: jsonb("links").$type<LinkItem[]>().notNull().default([]),
  status: status(),
  sortOrder: sortOrder(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const navItems = pgTable("navigation_items", {
  id: id(),
  label: text("label").notNull(),
  href: text("href").notNull(),
  location: text("location").notNull().default("header"),
  status: status(),
  sortOrder: sortOrder(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* ───────────── Inbox, media, audit ───────────── */

export const contactSubmissions = pgTable("contact_submissions", {
  id: id(),
  name: text("name").notNull(),
  contact: text("contact").notNull(),
  projectType: text("project_type").notNull().default(""),
  message: text("message").notNull(),
  attachmentFile: text("attachment_file"),
  attachmentName: text("attachment_name"),
  attachmentMime: text("attachment_mime"),
  attachmentSize: integer("attachment_size"),
  status: text("status").$type<RequestStatus>().notNull().default("new"),
  notes: text("notes").notNull().default(""),
  ip: text("ip").notNull().default(""),
  userAgent: text("user_agent").notNull().default(""),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const mediaAssets = pgTable("media_assets", {
  id: id(),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  kind: text("kind").$type<"image" | "video" | "model">().notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  width: integer("width"),
  height: integer("height"),
  alt: text("alt").notNull().default(""),
  variants: jsonb("variants").$type<number[]>().notNull().default([]),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const auditLogs = pgTable("audit_logs", {
  id: id(),
  userName: text("user_name").notNull().default(""),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id").notNull().default(""),
  summary: text("summary").notNull().default(""),
  ip: text("ip").notNull().default(""),
  createdAt: createdAt(),
});

export const revisions = pgTable(
  "content_revisions",
  {
    id: id(),
    entity: text("entity").notNull(),
    entityKey: text("entity_key").notNull(),
    title: text("title").notNull().default(""),
    action: text("action").notNull(),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
    userName: text("user_name").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("revisions_entity_idx").on(t.entity, t.entityKey)],
);
