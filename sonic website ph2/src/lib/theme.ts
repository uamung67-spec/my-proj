import type { ThemeColors, ThemeData } from "./cms/documents";

export const THEME_PRESETS: (ThemeColors & { name: string })[] = [
  { name: "Digital Motion Identity", primary: "#39a6ff", secondary: "#2d949f", accent: "#d3161b", background: "#07182c", surface: "#0c2440", text: "#eaf2fa", muted: "#8fa9c2", gradientFrom: "#39a6ff", gradientTo: "#2d949f" },
  { name: "Deep Ocean", primary: "#2d8cff", secondary: "#2ef2c9", accent: "#ff6b57", background: "#031019", surface: "#082030", text: "#ecfbff", muted: "#8fb2c4", gradientFrom: "#2d8cff", gradientTo: "#2ef2c9" },
  { name: "Turbo Red", primary: "#2b5cff", secondary: "#22d3ee", accent: "#ff2d55", background: "#0a0610", surface: "#170f22", text: "#fbf5ff", muted: "#ac9fc0", gradientFrom: "#2b5cff", gradientTo: "#ff2d55" },
  { name: "Midnight Cyan", primary: "#0ea5e9", secondary: "#5eead4", accent: "#f43f5e", background: "#02070d", surface: "#0a1522", text: "#e6f6ff", muted: "#8aa0b8", gradientFrom: "#0ea5e9", gradientTo: "#5eead4" },
];

const HEX = /^#[0-9a-f]{6}$/i;
const safe = (value: unknown, fallback: string) => (typeof value === "string" && HEX.test(value) ? value : fallback);

export function isLightColor(hex: string) {
  if (!HEX.test(hex)) return false;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
}

/** Design tokens as CSS variables. Every value is validated before it reaches the stylesheet. */
export function themeVariables(theme: ThemeData) {
  const base = THEME_PRESETS[0];
  const radius = Math.min(40, Math.max(0, Number(theme.cardRadius) || 0));
  const angle = Math.min(360, Math.max(0, Number(theme.gradientAngle) || 0));
  return {
    "--c-primary": safe(theme.primary, base.primary),
    "--c-secondary": safe(theme.secondary, base.secondary),
    "--c-accent": safe(theme.accent, base.accent),
    "--c-bg": safe(theme.background, base.background),
    "--c-surface": safe(theme.surface, base.surface),
    "--c-text": safe(theme.text, base.text),
    "--c-muted": safe(theme.muted, base.muted),
    "--g-from": safe(theme.gradientFrom, base.gradientFrom),
    "--g-to": safe(theme.gradientTo, base.gradientTo),
    "--g-angle": `${angle}deg`,
    "--r-card": `${radius}px`,
    "--r-btn": theme.buttonShape === "square" ? "6px" : theme.buttonShape === "rounded" ? "14px" : "999px",
  } as Record<string, string>;
}

export function themeCss(theme: ThemeData) {
  const vars = Object.entries(themeVariables(theme))
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
  const scheme = isLightColor(theme.background) ? "light" : "dark";
  return `:root{${vars};color-scheme:${scheme}}`;
}
