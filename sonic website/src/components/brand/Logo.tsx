import { useId } from "react";
import {
  BRAND_COLORS,
  SUBTITLE_HEIGHT,
  SUBTITLE_LETTERS,
  SUBTITLE_WIDTH,
  SYMBOL_LOWER_FOLD,
  SYMBOL_LOWER_PATH,
  SYMBOL_ON_DARK,
  SYMBOL_ON_LIGHT,
  SYMBOL_UPPER_FOLD,
  SYMBOL_UPPER_PATH,
  WORDMARK_HEIGHT,
  WORDMARK_PATHS,
  WORDMARK_WIDTH,
  type LogoVariant,
} from "./logo-geometry";

export type { LogoVariant };

function flatColor(variant: LogoVariant, monoColor?: string) {
  if (variant === "white") return "#ffffff";
  if (variant === "black") return "#000000";
  return variant === "monochrome" ? (monoColor ?? "currentColor") : null;
}

const textColor = (variant: LogoVariant, monoColor?: string) =>
  flatColor(variant, monoColor) ?? (variant === "light" ? BRAND_COLORS.deepNavy : BRAND_COLORS.softWhite);

/** SONIC symbol: two interlocking ribbons forming an S. */
export function LogoMark({ size = 36, variant = "full", monoColor, className }: { size?: number; variant?: LogoVariant; monoColor?: string; className?: string }) {
  const id = useId();
  const flat = flatColor(variant, monoColor);
  const colors = variant === "light" ? SYMBOL_ON_LIGHT : SYMBOL_ON_DARK;
  const fill = flat ?? `url(#${id}g)`;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" className={className}>
      {!flat && (
        <defs>
          <linearGradient id={`${id}g`} x1="70" y1="5" x2="40" y2="95" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={colors.from} />
            <stop offset="1" stopColor={colors.to} />
          </linearGradient>
          <clipPath id={`${id}u`}><path d={SYMBOL_UPPER_PATH} /></clipPath>
          <clipPath id={`${id}l`}><path d={SYMBOL_LOWER_PATH} /></clipPath>
        </defs>
      )}
      <path d={SYMBOL_UPPER_PATH} fill={fill} />
      <path d={SYMBOL_LOWER_PATH} fill={fill} />
      {!flat && (
        <>
          <polygon points={SYMBOL_UPPER_FOLD} fill={colors.fold} clipPath={`url(#${id}u)`} />
          <polygon points={SYMBOL_LOWER_FOLD} fill={colors.fold} clipPath={`url(#${id}l)`} />
        </>
      )}
    </svg>
  );
}

export function LogoWordmark({ height = 18, variant = "full", color, className }: { height?: number; variant?: LogoVariant; color?: string; className?: string }) {
  return (
    <svg height={height} width={(height * WORDMARK_WIDTH) / WORDMARK_HEIGHT} viewBox={`0 0 ${WORDMARK_WIDTH} ${WORDMARK_HEIGHT}`} fill={color ?? textColor(variant)} fillRule="evenodd" aria-hidden="true" className={className}>
      {WORDMARK_PATHS.map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

function LogoSubtitle({ width, variant, monoColor }: { width: number; variant: LogoVariant; monoColor?: string }) {
  const color = flatColor(variant, monoColor) ?? (variant === "light" ? BRAND_COLORS.sonicBlue : "#8fa9c2");
  return (
    <svg width={width} height={(width * SUBTITLE_HEIGHT) / SUBTITLE_WIDTH} viewBox={`0 0 ${SUBTITLE_WIDTH} ${SUBTITLE_HEIGHT}`} fill="none" stroke={color} strokeWidth="1.8" aria-hidden="true">
      {SUBTITLE_LETTERS.map((l) => <path key={l.x} d={l.path} transform={`translate(${l.x} 0)`} />)}
    </svg>
  );
}

/** Site logo. A logo uploaded in the Logo Manager (`src`) replaces the built-in symbol everywhere. */
export function BrandLogo({
  src,
  height = 36,
  showName = true,
  layout = "horizontal",
  subtitle = false,
  variant = "full",
  name = "SONIC",
  monoColor,
}: {
  src?: string | null;
  height?: number;
  showName?: boolean;
  layout?: "horizontal" | "stacked";
  subtitle?: boolean;
  variant?: LogoVariant;
  name?: string;
  monoColor?: string;
}) {
  const stacked = layout === "stacked";
  const wordHeight = height * (stacked ? 0.62 : 0.56);
  const isSonic = name.trim().toUpperCase() === "SONIC";
  return (
    <span dir="ltr" role="img" aria-label={name} className={stacked ? "inline-flex flex-col items-center" : "inline-flex items-center"} style={{ gap: height * (stacked ? 0.4 : 0.28) }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" style={{ height, width: "auto" }} className="max-w-[220px] object-contain" />
      ) : (
        <LogoMark size={stacked ? height * 1.7 : height} variant={variant} monoColor={monoColor} />
      )}
      {showName && (
        <span className="flex flex-col items-center" style={{ gap: height * 0.17, color: textColor(variant, monoColor) }}>
          {isSonic ? <LogoWordmark height={wordHeight} variant={variant} color={monoColor} /> : <span className="font-black" style={{ fontSize: height * 0.55 }}>{name}</span>}
          {subtitle && <LogoSubtitle width={((wordHeight * WORDMARK_WIDTH) / WORDMARK_HEIGHT) * 0.94} variant={variant} monoColor={monoColor} />}
        </span>
      )}
    </span>
  );
}
