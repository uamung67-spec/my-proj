import type { Field, Option } from "./types";

/* ───────────── Data types ───────────── */

export type GeneralData = {
  siteName: string;
  tagline: string;
  footerText: string;
  copyright: string;
  headerCtaLabel: string;
  headerCtaHref: string;
  blogEnabled: boolean;
  imageMaxWidth: number;
  imageQuality: number;
};

export type HeroComposition = "loop-workspace" | "loop" | "workspace";
export type PanelPosition = "top-start" | "top-end" | "bottom-start" | "bottom-end";
export type PanelShape = "window" | "phone";

export type HeroData = {
  composition: HeroComposition;
  eyebrow: string;
  title: string;
  highlight: string;
  description: string;
  primaryLabel: string;
  primaryHref: string;
  secondaryLabel: string;
  secondaryHref: string;
  serviceRowEnabled: boolean;
  serviceIds: number[];
  panelOneEnabled: boolean;
  panelOneImageId: number | null;
  panelOneShape: PanelShape;
  panelOneLabel: string;
  panelOneHref: string;
  panelOnePosition: PanelPosition;
  panelTwoEnabled: boolean;
  panelTwoImageId: number | null;
  panelTwoShape: PanelShape;
  panelTwoLabel: string;
  panelTwoHref: string;
  panelTwoPosition: PanelPosition;
};

export type MotionData = {
  show3d: boolean;
  modelVariant: "main" | "alt";
  modelId: number | null;
  altModelId: number | null;
  fallbackImageId: number | null;
  modelScale: number;
  offsetX: number;
  offsetY: number;
  cameraAngle: number;
  rotationAngle: number;
  lightIntensity: number;
  reflectionIntensity: number;
  glowIntensity: number;
  rotationSpeed: number;
  floatIntensity: number;
  pointerIntensity: number;
  scrollMotion: boolean;
  subEffects: boolean;
  entranceEffect: "rise" | "fade" | "blur" | "none";
  mobileMode: "light" | "static";
  mobileModelId: number | null;
  mobileFallbackImageId: number | null;
  mobileScale: number;
  mobileMotion: boolean;
  reducedMotion: boolean;
};

export type HomeSectionKey =
  | "hero"
  | "intro"
  | "featured"
  | "showcase"
  | "services"
  | "process"
  | "identity"
  | "stats"
  | "testimonials"
  | "faq"
  | "cta";

export type HomeSection = {
  key: HomeSectionKey;
  enabled: boolean;
  eyebrow: string;
  title: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
};

export type HomepageData = { sections: HomeSection[]; featuredProjectIds: number[] };

export type AboutSectionKey =
  | "intro"
  | "story"
  | "mission"
  | "values"
  | "philosophy"
  | "approach"
  | "team"
  | "stats";

export type AboutData = {
  title: string;
  intro: string;
  highlights: { title: string; description: string }[];
  story: string;
  mission: string;
  vision: string;
  philosophy: string;
  goals: string;
  approach: string;
  values: { title: string; description: string }[];
  imageId: number | null;
  sections: { key: AboutSectionKey; enabled: boolean }[];
};

export type ContactData = {
  intro: string;
  telegramEnabled: boolean;
  telegramUsername: string;
  telegramUrl: string;
  emailEnabled: boolean;
  email: string;
  mailSubject: string;
  instagramEnabled: boolean;
  instagramUrl: string;
  githubEnabled: boolean;
  githubUrl: string;
  socials: { label: string; url: string; enabled: boolean }[];
  formEnabled: boolean;
  formIntro: string;
  projectTypes: string[];
  allowAttachment: boolean;
};

export type SeoPageKey =
  | "home"
  | "projects"
  | "services"
  | "about"
  | "brand"
  | "contact"
  | "insights"
  | "privacy"
  | "terms";

export type SeoData = {
  siteUrl: string;
  defaultTitle: string;
  titleTemplate: string;
  defaultDescription: string;
  ogImageId: number | null;
  indexable: boolean;
  robotsDisallow: string[];
  pages: {
    key: SeoPageKey;
    title: string;
    description: string;
    canonical: string;
    ogImageId: number | null;
    noindex: boolean;
  }[];
};

export type LogoData = {
  variant: "main" | "alt";
  mainLogoId: number | null;
  altLogoId: number | null;
  darkLogoId: number | null;
  lightLogoId: number | null;
  faviconId: number | null;
  height: number;
  showName: boolean;
};

export type ThemeColors = {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  text: string;
  muted: string;
  gradientFrom: string;
  gradientTo: string;
};

export type ThemeData = ThemeColors & {
  gradientAngle: number;
  buttonStyle: "gradient" | "solid" | "outline";
  buttonShape: "pill" | "rounded" | "square";
  cardStyle: "glass" | "solid" | "outline";
  cardRadius: number;
  savedThemes: (ThemeColors & { name: string })[];
};

export type LegalData = { title: string; content: string };

export type DocumentDataMap = {
  general: GeneralData;
  hero: HeroData;
  motion: MotionData;
  homepage: HomepageData;
  about: AboutData;
  contact: ContactData;
  seo: SeoData;
  logo: LogoData;
  theme: ThemeData;
  privacy: LegalData;
  terms: LegalData;
};

export type DocumentKey = keyof DocumentDataMap;

export type DocumentDef = {
  key: DocumentKey;
  label: string;
  description: string;
  previewPath: string;
  fields: Field[];
  defaults: Record<string, unknown>;
};

/* ───────────── Options ───────────── */

export const HOME_SECTION_OPTIONS: Option[] = [
  { value: "hero", label: "Hero" },
  { value: "intro", label: "معرفی SONIC" },
  { value: "featured", label: "پروژه‌های منتخب" },
  { value: "showcase", label: "نمایش تعاملی محصولات" },
  { value: "services", label: "خدمات" },
  { value: "process", label: "فرایند همکاری" },
  { value: "identity", label: "هویت برند" },
  { value: "stats", label: "آمار و دستاوردها" },
  { value: "testimonials", label: "نظرات مشتریان" },
  { value: "faq", label: "سؤالات متداول" },
  { value: "cta", label: "دعوت به همکاری" },
];

export const ABOUT_SECTION_OPTIONS: Option[] = [
  { value: "intro", label: "معرفی مجموعه" },
  { value: "story", label: "داستان برند" },
  { value: "mission", label: "مأموریت و چشم‌انداز" },
  { value: "values", label: "ارزش‌ها" },
  { value: "philosophy", label: "فلسفه و اهداف" },
  { value: "approach", label: "روش کار" },
  { value: "team", label: "اعضای تیم" },
  { value: "stats", label: "آمار" },
];

export const SEO_PAGE_OPTIONS: Option[] = [
  { value: "home", label: "صفحه اصلی" },
  { value: "projects", label: "پروژه‌ها" },
  { value: "services", label: "خدمات" },
  { value: "about", label: "درباره ما" },
  { value: "brand", label: "هویت بصری برند" },
  { value: "contact", label: "تماس" },
  { value: "insights", label: "مقالات" },
  { value: "privacy", label: "حریم خصوصی" },
  { value: "terms", label: "شرایط استفاده" },
];

const section = (
  key: HomeSectionKey,
  eyebrow: string,
  title: string,
  description = "",
  ctaLabel = "",
  ctaHref = "",
): HomeSection => ({ key, enabled: true, eyebrow, title, description, ctaLabel, ctaHref });

export const DEFAULT_HOME_SECTIONS: HomeSection[] = [
  section("hero", "", ""),
  section("intro", "معرفی", "SONIC چیست؟", "", "بیشتر درباره ما", "/about"),
  section("featured", "نمونه‌کارها", "پروژه‌های منتخب", "محصولاتی که با نام SONIC طراحی و ساخته می‌شوند.", "همه پروژه‌ها", "/projects"),
  section("showcase", "نمایش محصول", "محصول را ببین، نه فقط توضیحش را", "رابط کاربری، قابلیت‌ها و مسیر کار هر محصول را به‌صورت تعاملی مرور کن."),
  section("services", "خدمات", "چه چیزی برایت می‌سازیم؟", "از ربات تلگرام تا سیستم‌های اختصاصی.", "همه خدمات", "/services"),
  section("process", "فرایند همکاری", "مسیری روشن، از گفت‌وگو تا تحویل"),
  section("identity", "هویت برند", "سرعت، دقت و خلاقیت در یک هسته"),
  section("stats", "در یک نگاه", "SONIC در اعداد"),
  section("testimonials", "تجربه همکاری", "از زبان مشتریان"),
  section("faq", "سؤالات متداول", "پیش از شروع بدانید"),
  section("cta", "شروع همکاری", "پروژه بعدی را با هم بسازیم", "ایده‌تان را برایمان بنویسید تا مسیر اجرا را با هم روشن کنیم.", "ثبت درخواست پروژه", "/contact"),
];

const PANEL_GROUP = "پنل‌های محصول";

/** Fields of one floating product panel. A panel is public only once it has a real product image. */
const heroPanelFields = (key: "panelOne" | "panelTwo", nth: string): Field[] => [
  { name: `${key}Enabled`, label: `نمایش پنل ${nth}`, type: "boolean", group: PANEL_GROUP, help: "بدون تصویر واقعی، پنل در سایت عمومی دیده نمی‌شود و فقط جای آن در پیش‌نمایش مشخص است." },
  { name: `${key}ImageId`, label: `تصویر واقعی محصول ${nth}`, type: "media", mediaKind: "image", group: PANEL_GROUP },
  { name: `${key}Label`, label: `نام محصول ${nth}`, type: "text", group: PANEL_GROUP, max: 60 },
  { name: `${key}Href`, label: `لینک پنل ${nth}`, type: "url", group: PANEL_GROUP, ltr: true },
  {
    name: `${key}Shape`,
    label: `قالب پنل ${nth}`,
    type: "select",
    group: PANEL_GROUP,
    options: [
      { value: "window", label: "پنجره افقی" },
      { value: "phone", label: "موبایل عمودی" },
    ],
  },
  {
    name: `${key}Position`,
    label: `موقعیت پنل ${nth}`,
    type: "select",
    group: PANEL_GROUP,
    options: [
      { value: "top-start", label: "بالا، سمت راست" },
      { value: "top-end", label: "بالا، سمت چپ" },
      { value: "bottom-start", label: "پایین، سمت راست" },
      { value: "bottom-end", label: "پایین، سمت چپ" },
    ],
  },
];

const colorFields: Field[] = [
  { name: "primary", label: "رنگ اصلی (آبی)", type: "color", required: true },
  { name: "secondary", label: "رنگ ثانویه (فیروزه‌ای)", type: "color", required: true },
  { name: "accent", label: "رنگ تأکیدی (قرمز)", type: "color", required: true },
  { name: "background", label: "پس‌زمینه", type: "color", required: true },
  { name: "surface", label: "سطح کارت‌ها", type: "color", required: true },
  { name: "text", label: "متن", type: "color", required: true },
  { name: "muted", label: "متن کم‌رنگ", type: "color", required: true },
  { name: "gradientFrom", label: "شروع گرادیان", type: "color", required: true },
  { name: "gradientTo", label: "پایان گرادیان", type: "color", required: true },
];

/* ───────────── Definitions ───────────── */

export const DOCUMENTS: Record<DocumentKey, DocumentDef> = {
  general: {
    key: "general",
    label: "تنظیمات عمومی",
    description: "اطلاعات کلی سایت، ماژول مقالات و تنظیمات رسانه.",
    previewPath: "/",
    fields: [
      { name: "siteName", label: "نام سایت", type: "text", required: true, group: "عمومی", max: 40 },
      { name: "tagline", label: "شعار کوتاه", type: "text", group: "عمومی", max: 120 },
      { name: "footerText", label: "توضیح فوتر", type: "textarea", group: "عمومی", max: 400 },
      { name: "copyright", label: "متن کپی‌رایت", type: "text", group: "عمومی", help: "{year} با سال جاری جایگزین می‌شود." },
      { name: "headerCtaLabel", label: "دکمه اصلی هدر", type: "text", group: "عمومی", max: 40 },
      { name: "headerCtaHref", label: "لینک دکمه هدر", type: "url", group: "عمومی", ltr: true },
      { name: "blogEnabled", label: "فعال‌سازی بخش مقالات (Insights)", type: "boolean", group: "ماژول‌ها" },
      { name: "imageMaxWidth", label: "حداکثر عرض تصاویر آپلودی (پیکسل)", type: "number", min: 800, max: 4000, group: "رسانه" },
      { name: "imageQuality", label: "کیفیت بهینه‌سازی تصاویر", type: "number", min: 50, max: 95, group: "رسانه" },
    ],
    defaults: {
      siteName: "SONIC",
      tagline: "استودیوی طراحی و توسعه محصولات دیجیتال",
      footerText: "ربات تلگرام، وب‌سایت، Telegram Mini App و سیستم‌های اختصاصی؛ طراحی‌شده برای سرعت و ساخته‌شده برای رشد.",
      copyright: "© {year} SONIC — تمامی حقوق محفوظ است.",
      headerCtaLabel: "شروع همکاری",
      headerCtaHref: "/contact",
      blogEnabled: false,
      imageMaxWidth: 2400,
      imageQuality: 82,
    },
  },
  hero: {
    key: "hero",
    label: "Hero صفحه اصلی",
    description: "متن، دکمه‌ها، ترکیب صحنه، پنل‌های محصول و ردیف خدمات Hero.",
    previewPath: "/",
    fields: [
      { name: "eyebrow", label: "برچسب بالای عنوان", type: "text", group: "محتوا", max: 80 },
      { name: "title", label: "عنوان اصلی", type: "text", required: true, group: "محتوا", max: 90 },
      { name: "highlight", label: "ادامه عنوان (رنگ برند)", type: "text", group: "محتوا", max: 60 },
      { name: "description", label: "توضیح کوتاه", type: "textarea", group: "محتوا", max: 320 },
      { name: "primaryLabel", label: "دکمه اول", type: "text", group: "محتوا", max: 40 },
      { name: "primaryHref", label: "لینک دکمه اول", type: "url", group: "محتوا", ltr: true },
      { name: "secondaryLabel", label: "دکمه دوم", type: "text", group: "محتوا", max: 40 },
      { name: "secondaryHref", label: "لینک دکمه دوم", type: "url", group: "محتوا", ltr: true },
      {
        name: "composition",
        label: "ترکیب صحنه",
        type: "select",
        group: "چیدمان",
        help: "اگر «فقط پنل‌ها» انتخاب شود ولی تصویری ثبت نشده باشد، Sonic Loop نمایش داده می‌شود.",
        options: [
          { value: "loop-workspace", label: "Sonic Loop + Digital Workspace" },
          { value: "loop", label: "فقط Sonic Loop" },
          { value: "workspace", label: "فقط Digital Workspace (پنل‌های محصول)" },
        ],
      },
      { name: "serviceRowEnabled", label: "نمایش ردیف خدمات پایین Hero", type: "boolean", group: "چیدمان" },
      { name: "serviceIds", label: "خدمات ردیف پایین (حداکثر ۴)", type: "relationList", relation: "services", group: "چیدمان", help: "خالی = چهار خدمت اول منتشرشده." },
      ...heroPanelFields("panelOne", "اول"),
      ...heroPanelFields("panelTwo", "دوم"),
    ],
    defaults: {
      composition: "loop-workspace",
      eyebrow: "استودیوی خلاق طراحی و توسعه محصولات دیجیتال",
      title: "ایده‌ها را به محصولات دیجیتال",
      highlight: "متمایز تبدیل می‌کنیم.",
      description: "از ربات‌های تلگرام و مینی‌اپ‌ها تا وب‌سایت و سیستم‌های اختصاصی؛ طراحی و توسعه با تمرکز بر تجربه کاربری، خلاقیت و کیفیت اجرا.",
      primaryLabel: "مشاهده پروژه‌ها",
      primaryHref: "/projects",
      secondaryLabel: "شروع همکاری",
      secondaryHref: "/contact",
      serviceRowEnabled: true,
      serviceIds: [],
      panelOneEnabled: true,
      panelOneImageId: null,
      panelOneShape: "window",
      panelOneLabel: "Sonic Farmer",
      panelOneHref: "/projects/sonic-farmer",
      panelOnePosition: "bottom-end",
      panelTwoEnabled: true,
      panelTwoImageId: null,
      panelTwoShape: "phone",
      panelTwoLabel: "Sonic Order Maker",
      panelTwoHref: "/projects/sonic-order-maker",
      panelTwoPosition: "top-start",
    },
  },
  motion: {
    key: "motion",
    label: "Hero: سه‌بعدی و موشن",
    description: "مدل، نور، حرکت و نسخه موبایل Sonic Loop.",
    previewPath: "/",
    fields: [
      { name: "show3d", label: "نمایش زنده سه‌بعدی", type: "boolean", group: "مدل", help: "خاموش = تصویر ثابت." },
      {
        name: "modelVariant",
        label: "مدل فعال",
        type: "select",
        group: "مدل",
        options: [
          { value: "main", label: "مدل اصلی" },
          { value: "alt", label: "مدل جایگزین" },
        ],
      },
      { name: "modelId", label: "مدل اصلی (GLB)", type: "media", mediaKind: "model", group: "مدل", help: "خالی = Sonic Loop اختصاصی." },
      { name: "altModelId", label: "مدل جایگزین (GLB)", type: "media", mediaKind: "model", group: "مدل", help: "خالی = Sonic Loop اختصاصی." },
      { name: "fallbackImageId", label: "تصویر جایگزین", type: "media", mediaKind: "image", group: "مدل", help: "برای دستگاه ضعیف یا بدون WebGL. خالی = رندر آماده Sonic Loop." },
      { name: "modelScale", label: "اندازه آبجکت", type: "number", min: 0.5, max: 1.4, step: 0.05, group: "مدل" },
      { name: "offsetX", label: "موقعیت افقی", type: "number", min: -1, max: 1, step: 0.05, group: "مدل" },
      { name: "offsetY", label: "موقعیت عمودی", type: "number", min: -1, max: 1, step: 0.05, group: "مدل" },
      { name: "cameraAngle", label: "زاویه تمایل (درجه)", type: "number", min: -45, max: 45, step: 1, group: "مدل" },
      { name: "rotationAngle", label: "زاویه چرخش اولیه (درجه)", type: "number", min: -180, max: 180, step: 1, group: "مدل" },
      { name: "lightIntensity", label: "شدت نور", type: "number", min: 0, max: 2, step: 0.1, group: "نورپردازی" },
      { name: "reflectionIntensity", label: "شدت انعکاس", type: "number", min: 0, max: 2, step: 0.1, group: "نورپردازی" },
      { name: "glowIntensity", label: "شدت هاله پشت آبجکت", type: "number", min: 0, max: 2, step: 0.1, group: "نورپردازی" },
      { name: "rotationSpeed", label: "سرعت چرخش", type: "number", min: 0, max: 3, step: 0.1, group: "حرکت" },
      { name: "floatIntensity", label: "شدت شناوری", type: "number", min: 0, max: 2, step: 0.1, group: "حرکت" },
      { name: "pointerIntensity", label: "واکنش به موس", type: "number", min: 0, max: 2, step: 0.1, group: "حرکت" },
      {
        name: "entranceEffect",
        label: "انیمیشن ورود متن",
        type: "select",
        group: "حرکت",
        options: [
          { value: "rise", label: "بالا آمدن" },
          { value: "blur", label: "محو به واضح" },
          { value: "fade", label: "محو ساده" },
          { value: "none", label: "بدون افکت" },
        ],
      },
      { name: "scrollMotion", label: "حرکت هنگام اسکرول", type: "boolean", group: "حرکت" },
      { name: "subEffects", label: "افکت‌های فرعی (بافت ظریف پس‌زمینه و شناوری پنل‌ها)", type: "boolean", group: "حرکت" },
      {
        name: "mobileMode",
        label: "حالت موبایل",
        type: "select",
        group: "موبایل",
        options: [
          { value: "light", label: "سه‌بعدی سبک" },
          { value: "static", label: "تصویر ثابت (سبک‌ترین)" },
        ],
      },
      { name: "mobileScale", label: "اندازه آبجکت در موبایل", type: "number", min: 0.5, max: 1.4, step: 0.05, group: "موبایل" },
      { name: "mobileModelId", label: "مدل سبک موبایل (GLB)", type: "media", mediaKind: "model", group: "موبایل", help: "خالی = همان مدل فعال." },
      { name: "mobileFallbackImageId", label: "تصویر جایگزین موبایل", type: "media", mediaKind: "image", group: "موبایل", help: "خالی = تصویر جایگزین اصلی." },
      { name: "mobileMotion", label: "انیمیشن آبجکت در موبایل", type: "boolean", group: "موبایل" },
      { name: "reducedMotion", label: "کاهش حرکت برای همه بازدیدکنندگان", type: "boolean", group: "موبایل", help: "در همه صفحه‌های سایت اعمال می‌شود. تنظیم «کاهش حرکت» دستگاه کاربر همیشه رعایت می‌شود." },
    ],
    defaults: {
      show3d: true,
      modelVariant: "main",
      modelId: null,
      altModelId: null,
      fallbackImageId: null,
      modelScale: 1,
      offsetX: 0,
      offsetY: 0,
      cameraAngle: 0,
      rotationAngle: 0,
      lightIntensity: 1,
      reflectionIntensity: 1,
      glowIntensity: 1,
      rotationSpeed: 1,
      floatIntensity: 1,
      pointerIntensity: 1,
      scrollMotion: true,
      subEffects: true,
      entranceEffect: "rise",
      mobileMode: "light",
      mobileModelId: null,
      mobileFallbackImageId: null,
      mobileScale: 1,
      mobileMotion: true,
      reducedMotion: false,
    },
  },
  homepage: {
    key: "homepage",
    label: "مدیریت صفحه اصلی",
    description: "ترتیب، نمایش و متن بخش‌های صفحه اصلی و انتخاب پروژه‌های ویژه.",
    previewPath: "/",
    fields: [
      {
        name: "sections",
        label: "بخش‌ها",
        type: "sections",
        options: HOME_SECTION_OPTIONS,
        default: DEFAULT_HOME_SECTIONS,
        fields: [
          { name: "eyebrow", label: "برچسب", type: "text", max: 60 },
          { name: "title", label: "عنوان", type: "text", max: 120 },
          { name: "description", label: "توضیح", type: "textarea", max: 400 },
          { name: "ctaLabel", label: "متن دکمه", type: "text", max: 40 },
          { name: "ctaHref", label: "لینک دکمه", type: "url", ltr: true },
        ],
      },
      { name: "featuredProjectIds", label: "پروژه‌های ویژه صفحه اصلی", type: "relationList", relation: "projects", help: "خالی = پروژه‌هایی که گزینه «ویژه» دارند." },
    ],
    defaults: { sections: DEFAULT_HOME_SECTIONS, featuredProjectIds: [] },
  },
  about: {
    key: "about",
    label: "درباره ما",
    description: "محتوای صفحه درباره ما و معرفی برند در صفحه اصلی.",
    previewPath: "/about",
    fields: [
      { name: "title", label: "عنوان صفحه", type: "text", required: true, group: "معرفی", max: 120 },
      { name: "intro", label: "متن معرفی", type: "textarea", group: "معرفی", max: 900 },
      {
        name: "highlights",
        label: "پرسش‌های معرفی (صفحه اصلی)",
        type: "repeater",
        group: "معرفی",
        fields: [
          { name: "title", label: "عنوان", type: "text", required: true, max: 80 },
          { name: "description", label: "توضیح", type: "textarea", max: 400 },
        ],
      },
      { name: "imageId", label: "تصویر", type: "media", mediaKind: "image", group: "معرفی" },
      { name: "story", label: "داستان برند", type: "markdown", group: "داستان و مأموریت", help: "تا زمانی که خالی باشد این بخش نمایش داده نمی‌شود." },
      { name: "mission", label: "مأموریت", type: "textarea", group: "داستان و مأموریت", max: 900 },
      { name: "vision", label: "چشم‌انداز", type: "textarea", group: "داستان و مأموریت", max: 900 },
      { name: "philosophy", label: "فلسفه برند", type: "textarea", group: "فلسفه و روش", max: 900 },
      { name: "goals", label: "اهداف", type: "textarea", group: "فلسفه و روش", max: 900 },
      { name: "approach", label: "رویکرد طراحی و توسعه", type: "textarea", group: "فلسفه و روش", max: 1200 },
      {
        name: "values",
        label: "ارزش‌های کاری",
        type: "repeater",
        group: "ارزش‌ها",
        fields: [
          { name: "title", label: "عنوان", type: "text", required: true, max: 80 },
          { name: "description", label: "توضیح", type: "textarea", max: 400 },
        ],
      },
      { name: "sections", label: "ترتیب و نمایش بخش‌ها", type: "toggleList", options: ABOUT_SECTION_OPTIONS, group: "چیدمان" },
    ],
    defaults: {
      title: "درباره SONIC",
      intro: "SONIC مجموعه‌ای فعال در طراحی و توسعه محصولات دیجیتال است؛ از ربات تلگرام و وب‌سایت تا Telegram Mini App، اتوماسیون و ابزارهای اختصاصی.",
      highlights: [
        { title: "SONIC چیست؟", description: "استودیویی برای طراحی و ساخت محصولات دیجیتال با هویت و امضای فنی مستقل." },
        { title: "حوزه‌های فعالیت", description: "ربات تلگرام، طراحی و توسعه وب، Telegram Mini App، اتوماسیون و سیستم‌های اختصاصی." },
        { title: "چه می‌سازیم؟", description: "از محصولاتی مثل Sonic Farmer و Sonic Order Maker تا ابزارهای سفارشی متناسب با نیاز هر پروژه." },
        { title: "تفاوت رویکرد ما", description: "اول مسئله را می‌فهمیم، بعد راهکار را طراحی می‌کنیم و محصولی آماده رشد تحویل می‌دهیم." },
      ],
      story: "",
      mission: "تبدیل ایده‌ها و کارهای تکراری به محصولات دیجیتال سریع، قابل اعتماد و خوش‌ساخت.",
      vision: "ساختن خانواده‌ای از محصولات و ابزارهای دیجیتال که هرکدام امضای کیفیت SONIC را داشته باشند.",
      philosophy: "سرعت بدون دقت ارزشی ندارد؛ محصول خوب باید هم سریع ساخته شود و هم درست.",
      goals: "ساخت محصولات متفاوت و کاربردی، رشد پایدار و ارتباط شفاف با هر مشتری.",
      approach: "هر پروژه از شناخت نیاز شروع می‌شود و با طراحی راهکار، توسعه و آزمایش، و تحویل همراه با پشتیبانی توافق‌شده ادامه پیدا می‌کند.",
      values: [
        { title: "خلاقیت و نوآوری", description: "برای هر مسئله دنبال راهی بهتر و متفاوت هستیم." },
        { title: "سرعت و پویایی", description: "مسیر کوتاه و شفاف، بدون پیچیدگی اضافه." },
        { title: "توان فنی و مهندسی", description: "معماری تمیز و قابل توسعه از روز اول." },
        { title: "کیفیت و دقت", description: "جزئیات مهم‌اند؛ از تجربه کاربر تا امنیت." },
        { title: "اعتماد و شفافیت", description: "قولی می‌دهیم که بتوانیم به آن عمل کنیم." },
      ],
      imageId: null,
      sections: [
        { key: "intro", enabled: true },
        { key: "story", enabled: true },
        { key: "mission", enabled: true },
        { key: "values", enabled: true },
        { key: "philosophy", enabled: true },
        { key: "approach", enabled: true },
        { key: "team", enabled: true },
        { key: "stats", enabled: true },
      ],
    },
  },
  contact: {
    key: "contact",
    label: "اطلاعات تماس و فرم",
    description: "لینک‌های تماس در همه بخش‌های سایت از اینجا خوانده می‌شوند. موارد خالی نمایش داده نمی‌شوند.",
    previewPath: "/contact",
    fields: [
      { name: "intro", label: "متن صفحه تماس", type: "textarea", group: "راه‌های ارتباطی", max: 400 },
      { name: "telegramUsername", label: "Telegram Username", type: "text", group: "راه‌های ارتباطی", ltr: true, placeholder: "@your_id", max: 64 },
      { name: "telegramUrl", label: "Telegram URL", type: "url", group: "راه‌های ارتباطی", ltr: true, help: "خالی = ساخته‌شده از username." },
      { name: "telegramEnabled", label: "نمایش تلگرام", type: "boolean", group: "راه‌های ارتباطی" },
      { name: "email", label: "ایمیل کاری", type: "email", group: "راه‌های ارتباطی", ltr: true },
      { name: "mailSubject", label: "موضوع پیش‌فرض ایمیل", type: "text", group: "راه‌های ارتباطی", max: 120 },
      { name: "emailEnabled", label: "نمایش ایمیل", type: "boolean", group: "راه‌های ارتباطی" },
      { name: "instagramUrl", label: "Instagram URL", type: "url", group: "شبکه‌های اجتماعی", ltr: true },
      { name: "instagramEnabled", label: "نمایش اینستاگرام", type: "boolean", group: "شبکه‌های اجتماعی" },
      { name: "githubUrl", label: "GitHub URL", type: "url", group: "شبکه‌های اجتماعی", ltr: true },
      { name: "githubEnabled", label: "نمایش گیت‌هاب", type: "boolean", group: "شبکه‌های اجتماعی" },
      {
        name: "socials",
        label: "سایر شبکه‌ها",
        type: "repeater",
        group: "شبکه‌های اجتماعی",
        fields: [
          { name: "label", label: "نام", type: "text", required: true, max: 40 },
          { name: "url", label: "نشانی", type: "url", required: true, ltr: true },
          { name: "enabled", label: "فعال", type: "boolean", default: true },
        ],
      },
      { name: "formEnabled", label: "فعال بودن فرم تماس", type: "boolean", group: "فرم تماس" },
      { name: "formIntro", label: "توضیح بالای فرم", type: "textarea", group: "فرم تماس", max: 400 },
      { name: "projectTypes", label: "گزینه‌های نوع پروژه", type: "tags", group: "فرم تماس" },
      { name: "allowAttachment", label: "امکان پیوست فایل (حداکثر ۵ مگابایت)", type: "boolean", group: "فرم تماس" },
    ],
    defaults: {
      intro: "درخواست پروژه را ثبت کنید یا مستقیم پیام بدهید.",
      telegramEnabled: true,
      telegramUsername: "",
      telegramUrl: "",
      emailEnabled: true,
      email: "",
      mailSubject: "درخواست همکاری با SONIC",
      instagramEnabled: true,
      instagramUrl: "",
      githubEnabled: true,
      githubUrl: "",
      socials: [],
      formEnabled: true,
      formIntro: "چند خط درباره ایده و هدفتان بنویسید؛ همین برای شروع گفت‌وگو کافی است.",
      projectTypes: ["ربات تلگرام", "وب‌سایت", "Telegram Mini App", "اتوماسیون / سیستم اختصاصی", "نرم‌افزار و ابزار دیجیتال", "سایر"],
      allowAttachment: true,
    },
  },
  seo: {
    key: "seo",
    label: "سئو",
    description: "عنوان و توضیحات متا، Open Graph، Canonical، ایندکس و Robots.",
    previewPath: "/",
    fields: [
      { name: "siteUrl", label: "دامنه اصلی سایت", type: "url", ltr: true, group: "عمومی", placeholder: "https://example.com", help: "برای canonical، sitemap و Open Graph." },
      { name: "defaultTitle", label: "عنوان پیش‌فرض", type: "text", group: "عمومی", max: 90 },
      { name: "titleTemplate", label: "الگوی عنوان صفحات", type: "text", group: "عمومی", help: "%s با عنوان صفحه جایگزین می‌شود." },
      { name: "defaultDescription", label: "توضیحات پیش‌فرض", type: "textarea", group: "عمومی", max: 220 },
      { name: "ogImageId", label: "تصویر Open Graph پیش‌فرض", type: "media", mediaKind: "image", group: "عمومی" },
      { name: "indexable", label: "اجازه ایندکس به موتورهای جست‌وجو", type: "boolean", group: "ایندکس" },
      { name: "robotsDisallow", label: "مسیرهای مسدود در robots.txt", type: "tags", group: "ایندکس", help: "/admin و /api همیشه مسدود هستند." },
      {
        name: "pages",
        label: "سئوی صفحات",
        type: "repeater",
        group: "صفحات",
        fields: [
          { name: "key", label: "صفحه", type: "select", options: SEO_PAGE_OPTIONS },
          { name: "title", label: "Meta Title", type: "text", max: 90 },
          { name: "description", label: "Meta Description", type: "textarea", max: 220 },
          { name: "canonical", label: "Canonical URL", type: "url", ltr: true },
          { name: "ogImageId", label: "تصویر OG", type: "media", mediaKind: "image" },
          { name: "noindex", label: "عدم ایندکس", type: "boolean" },
        ],
      },
    ],
    defaults: {
      siteUrl: "",
      defaultTitle: "SONIC — استودیوی طراحی و توسعه محصولات دیجیتال",
      titleTemplate: "%s | SONIC",
      defaultDescription: "طراحی و توسعه ربات تلگرام، وب‌سایت، Telegram Mini App، اتوماسیون و ابزارهای دیجیتال اختصاصی.",
      ogImageId: null,
      indexable: true,
      robotsDisallow: [],
      pages: [],
    },
  },
  logo: {
    key: "logo",
    label: "لوگو و فاوآیکون",
    description: "تغییرات لوگو پس از انتشار در همه بخش‌های سایت اعمال می‌شود.",
    previewPath: "/",
    fields: [
      { name: "mainLogoId", label: "لوگوی اصلی", type: "media", mediaKind: "image" },
      { name: "altLogoId", label: "لوگوی جایگزین", type: "media", mediaKind: "image" },
      {
        name: "variant",
        label: "لوگوی فعال",
        type: "select",
        options: [
          { value: "main", label: "اصلی" },
          { value: "alt", label: "جایگزین" },
        ],
      },
      { name: "darkLogoId", label: "نسخه مخصوص پس‌زمینه تیره", type: "media", mediaKind: "image" },
      { name: "lightLogoId", label: "نسخه مخصوص پس‌زمینه روشن", type: "media", mediaKind: "image" },
      { name: "faviconId", label: "فاوآیکون (مربعی)", type: "media", mediaKind: "image" },
      { name: "height", label: "ارتفاع نمایش لوگو (پیکسل)", type: "number", min: 20, max: 80 },
      { name: "showName", label: "نمایش نام SONIC کنار لوگو", type: "boolean" },
    ],
    defaults: {
      variant: "main",
      mainLogoId: null,
      altLogoId: null,
      darkLogoId: null,
      lightLogoId: null,
      faviconId: null,
      height: 36,
      showName: true,
    },
  },
  theme: {
    key: "theme",
    label: "رنگ و تم برند",
    description: "Design Tokenهای سایت؛ بدون نیاز به ویرایش CSS.",
    previewPath: "/",
    fields: [
      { name: "savedThemes", label: "تم‌های آماده و ذخیره‌شده", type: "themePresets", group: "تم‌ها", fields: [{ name: "name", label: "نام", type: "text", required: true, max: 40 }, ...colorFields] },
      ...colorFields.map((f) => ({ ...f, group: "رنگ‌ها" })),
      { name: "gradientAngle", label: "زاویه گرادیان", type: "number", min: 0, max: 360, group: "رنگ‌ها" },
      {
        name: "buttonStyle",
        label: "ظاهر دکمه‌ها",
        type: "select",
        group: "اجزا",
        options: [
          { value: "gradient", label: "گرادیانی" },
          { value: "solid", label: "تک‌رنگ" },
          { value: "outline", label: "خطی" },
        ],
      },
      {
        name: "buttonShape",
        label: "شکل دکمه‌ها",
        type: "select",
        group: "اجزا",
        options: [
          { value: "pill", label: "کپسولی" },
          { value: "rounded", label: "گرد" },
          { value: "square", label: "تیز" },
        ],
      },
      {
        name: "cardStyle",
        label: "ظاهر کارت‌ها",
        type: "select",
        group: "اجزا",
        options: [
          { value: "glass", label: "شیشه‌ای" },
          { value: "solid", label: "توپر" },
          { value: "outline", label: "خطی" },
        ],
      },
      { name: "cardRadius", label: "گردی گوشه کارت‌ها (پیکسل)", type: "number", min: 0, max: 40, group: "اجزا" },
    ],
    defaults: {
      primary: "#39a6ff",
      secondary: "#2d949f",
      accent: "#d3161b",
      background: "#07182c",
      surface: "#0c2440",
      text: "#eaf2fa",
      muted: "#8fa9c2",
      gradientFrom: "#39a6ff",
      gradientTo: "#2d949f",
      gradientAngle: 120,
      buttonStyle: "gradient",
      buttonShape: "pill",
      cardStyle: "glass",
      cardRadius: 24,
      savedThemes: [],
    },
  },
  privacy: {
    key: "privacy",
    label: "حریم خصوصی",
    description: "صفحه Privacy Policy (پشتیبانی از Markdown).",
    previewPath: "/privacy",
    fields: [
      { name: "title", label: "عنوان", type: "text", required: true, max: 120 },
      { name: "content", label: "متن", type: "markdown", max: 30000 },
    ],
    defaults: {
      title: "حریم خصوصی",
      content: [
        "## چه اطلاعاتی دریافت می‌کنیم؟",
        "وقتی فرم تماس را ارسال می‌کنید، نام، راه ارتباطی، نوع پروژه، توضیحات و در صورت انتخاب شما فایل پیوست ذخیره می‌شود. برای جلوگیری از اسپم، نشانی IP و مشخصات مرورگر نیز ثبت می‌شود.",
        "## چرا؟",
        "فقط برای پاسخ‌گویی به درخواست شما و محافظت از سامانه.",
        "## دسترسی",
        "این اطلاعات فقط برای مدیران مجاز در پنل مدیریت قابل مشاهده است و برای تبلیغات در اختیار دیگران قرار نمی‌گیرد.",
        "## کوکی‌ها",
        "این وب‌سایت برای بازدیدکنندگان کوکی ردیابی یا تبلیغاتی استفاده نمی‌کند. کوکی‌های ضروری فقط برای ورود مدیران کاربرد دارند.",
        "## درخواست حذف",
        "برای حذف اطلاعاتی که ارسال کرده‌اید، از راه‌های صفحه تماس پیام دهید.",
      ].join("\n\n"),
    },
  },
  terms: {
    key: "terms",
    label: "شرایط استفاده",
    description: "صفحه Terms of Use (پشتیبانی از Markdown).",
    previewPath: "/terms",
    fields: [
      { name: "title", label: "عنوان", type: "text", required: true, max: 120 },
      { name: "content", label: "متن", type: "markdown", max: 30000 },
    ],
    defaults: {
      title: "شرایط استفاده",
      content: [
        "## استفاده از وب‌سایت",
        "محتوای این وب‌سایت برای معرفی SONIC، خدمات و محصولات آن ارائه شده است.",
        "## مالکیت",
        "نام، نشان و محتوای SONIC متعلق به این مجموعه است و استفاده از آن بدون اجازه مجاز نیست.",
        "## درخواست‌های همکاری",
        "ارسال فرم تماس به معنای عقد قرارداد نیست؛ دامنه کار، زمان‌بندی، هزینه و پشتیبانی هر پروژه جداگانه و توافقی تعیین می‌شود.",
        "## لینک‌های بیرونی",
        "مسئولیت محتوای وب‌سایت‌های بیرونی با صاحبان آن‌هاست.",
      ].join("\n\n"),
    },
  },
};

export function isDocumentKey(key: string): key is DocumentKey {
  return Object.prototype.hasOwnProperty.call(DOCUMENTS, key);
}
