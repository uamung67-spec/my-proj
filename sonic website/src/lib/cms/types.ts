export type Option = { value: string; label: string };

export type FieldType =
  | "text"
  | "textarea"
  | "markdown"
  | "slug"
  | "number"
  | "boolean"
  | "select"
  | "color"
  | "url"
  | "email"
  | "media"
  | "mediaList"
  | "tags"
  | "repeater"
  | "relation"
  | "relationList"
  | "datetime"
  | "sections"
  | "toggleList"
  | "themePresets";

export type MediaKind = "image" | "video" | "model";

export type Field = {
  name: string;
  label: string;
  type: FieldType;
  group?: string;
  help?: string;
  placeholder?: string;
  required?: boolean;
  options?: Option[];
  fields?: Field[];
  relation?: ResourceKey;
  mediaKind?: MediaKind;
  min?: number;
  max?: number;
  step?: number;
  ltr?: boolean;
  default?: unknown;
};

export type ResourceKey =
  | "projects"
  | "project-categories"
  | "services"
  | "service-categories"
  | "testimonials"
  | "statistics"
  | "process"
  | "faqs"
  | "posts"
  | "team"
  | "navigation";

/** full: draft overlay + publish/unpublish/archive · simple: published/hidden · plain: no status */
export type Workflow = "full" | "simple" | "plain";

export type ResourceDef = {
  key: ResourceKey;
  label: string;
  singular: string;
  description: string;
  titleField: string;
  subtitleField?: string;
  imageField?: string;
  publicPath?: string;
  workflow: Workflow;
  fields: Field[];
};

export type RelationOptions = Partial<Record<ResourceKey, Option[]>>;
