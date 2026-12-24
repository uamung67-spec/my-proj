/**
 * SONIC brand geometry: the single source for the site logo and every exported file.
 * Exported files are rebuilt with `node scripts/generate-brand.mjs`.
 */

export const BRAND_COLORS = {
  deepNavy: "#07182c",
  sonicBlue: "#276397",
  electricBlue: "#39a6ff",
  orderTeal: "#2d949f",
  softWhite: "#eaf2fa",
  farmerRed: "#d3161b",
} as const;

export const WORDMARK_SUBTITLE = "DIGITAL STUDIO";

export type LogoVariant = "full" | "light" | "white" | "black" | "monochrome";

/* ── Symbol (100 × 100): two identical ribbons, each the other turned by 180° ── */

export const SYMBOL_UPPER_PATH =
  "M86 23.6C79.6 12.4 68.8 5.2 56 5.2C48 5.2 41.6 8 36.4 12.8L13.6 34.4C8.4 39.2 6 44 6 50C6 61.2 14.8 68.8 26.8 68.8C36 68.8 44.4 64.8 50 58C43.2 59.2 37.2 58 32.8 54.4C28 50.4 27.6 46 31.6 42L48 26C54.4 19.6 60.8 17.2 68 17.2C74.8 17.2 80.8 19.2 86 23.6Z";
export const SYMBOL_LOWER_PATH =
  "M14 76.4C20.4 87.6 31.2 94.8 44 94.8C52 94.8 58.4 92 63.6 87.2L86.4 65.6C91.6 60.8 94 56 94 50C94 38.8 85.2 31.2 73.2 31.2C64 31.2 55.6 35.2 50 42C56.8 40.8 62.8 42 67.2 45.6C72 49.6 72.4 54 68.4 58L52 74C45.6 80.4 39.2 82.8 32 82.8C25.2 82.8 19.2 80.8 14 76.4Z";

/** Darker facets of the folded ribbon, clipped to the ribbon they belong to. */
export const SYMBOL_UPPER_FOLD = "0 21 10 31 29 50 60 50 60 75 0 75";
export const SYMBOL_LOWER_FOLD = "69.6 56.8 42 95.5 0 95.5 0 66 50 66 60 56.8";

export type SymbolColors = { from: string; to: string; fold: string };
export const SYMBOL_ON_DARK: SymbolColors = { from: "#5cc8ff", to: "#2f9dff", fold: "#1a74d8" };
export const SYMBOL_ON_LIGHT: SymbolColors = { from: "#1c93ec", to: "#0f6fc6", fold: "#0b428a" };

/* ── Wordmark ── */

export const WORDMARK_WIDTH = 556;
export const WORDMARK_HEIGHT = 123;
export const WORDMARK_PATHS: readonly string[] = [
  "M38 3H131L118 35Q116 40 111 40H69L111 68Q123 76 123 91C123 106 112 117 98 117H0L14 84Q16 79 21 79H71L27 48Q16 40 16 27C16 13 26 3 38 3Z",
  "M188 0A61 61 0 1 0 188 122A61 61 0 1 0 188 0ZM188 32.5A28.5 28.5 0 1 1 188 89.5A28.5 28.5 0 1 1 188 32.5Z",
  "M191 40C173 42 164 61 174 78C171 62 177 48 191 40Z",
  "M260 3H295Q298 3 300 6L333 58V3H370V117H336Q333 117 331 114L297 68V117H260Z",
  "M390 3H423V113Q423 117 419 117H386V7Q386 3 390 3Z",
  "M545.6 28A61 61 0 1 0 552.6 42L526 55Q523.3 57 523.3 62A28.3 28.3 0 1 1 512.8 40Q516 43 520 41Z",
];

/* ── "DIGITAL STUDIO" as stroked outlines, so exported files need no font ── */

export const SUBTITLE_WIDTH = 240;
export const SUBTITLE_HEIGHT = 14;
const D = "M0 2V12H4A5 5 0 0 0 4 2Z";
const I = "M0 2V12";
const T = "M0 2H8M4 2V12";
const LETTERS: [x: number, path: string][] = [
  [2, D], [20, I], [30, "M8.600 4A5 5 0 1 0 9.500 7.500H5.500"], [48, I], [56, T], [73, "M0 12L4.500 2L9 12M1.700 8.600H7.300"], [92, "M0 2V12H6.500"],
  [122, "M7 3.500C6 1.500 0.500 1.500 0.500 4.500C0.500 7.500 7.500 6.500 7.500 9.500C7.500 12.500 1.500 12.700 0 10.300"], [138, T], [156, "M0 2V8A4 4 0 0 0 8 8V2"], [175, D], [193, I], [203, "M5 2A5 5 0 1 0 5 12A5 5 0 1 0 5 2Z"],
];
export const SUBTITLE_LETTERS: readonly { x: number; path: string }[] = LETTERS.map(([x, path]) => ({ x: x * 1.115, path }));
