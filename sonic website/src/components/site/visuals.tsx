import { useId, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** CSS/SVG version of the Sonic Core: loading state, weak devices, no WebGL and decoration. */
export function CoreFallback({ className }: { className?: string }) {
  const id = useId();
  return (
    <div className={cn("relative aspect-square w-full", className)} aria-hidden="true">
      <div className="absolute inset-[18%] rounded-full blur-3xl" style={{ background: "radial-gradient(circle, color-mix(in srgb, var(--c-primary) 70%, transparent), transparent 70%)" }} />
      <svg viewBox="0 0 400 400" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: "var(--c-primary)" }} />
            <stop offset="1" style={{ stopColor: "var(--c-secondary)" }} />
          </linearGradient>
          <radialGradient id={`${id}r`} cx="0.4" cy="0.35" r="0.7">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.25" style={{ stopColor: "var(--c-secondary)" }} />
            <stop offset="1" style={{ stopColor: "var(--c-primary)" }} stopOpacity="0.15" />
          </radialGradient>
        </defs>
        {[
          { rx: 185, ry: 62, r: -18, s: 28 },
          { rx: 168, ry: 92, r: 38, s: 36 },
          { rx: 150, ry: 46, r: 80, s: 22 },
        ].map((ring, i) => (
          <g key={i} style={{ transformOrigin: "200px 200px", animation: `spin-slow ${ring.s}s linear infinite ${i % 2 ? "reverse" : ""}` }}>
            <ellipse cx="200" cy="200" rx={ring.rx} ry={ring.ry} fill="none" stroke={`url(#${id}g)`} strokeWidth="1.2" opacity="0.55" transform={`rotate(${ring.r} 200 200)`} />
            <circle cx={200 + ring.rx} cy="200" r="4" style={{ fill: i === 2 ? "var(--c-accent)" : "var(--c-secondary)" }} transform={`rotate(${ring.r} 200 200)`} />
          </g>
        ))}
        <g style={{ transformOrigin: "200px 200px", animation: "float 7s ease-in-out infinite" }}>
          <path d="M200 92 294 146v108l-94 54-94-54V146z" fill="color-mix(in srgb, var(--c-primary) 10%, transparent)" stroke={`url(#${id}g)`} strokeWidth="1.6" />
          <path d="M200 92 248 228H152zM294 146 248 228l46 26M106 146l46 82-46 26M152 228l48 80 48-80M106 146l94-54 94 54-94 4z" fill="none" stroke={`url(#${id}g)`} strokeWidth="1" opacity="0.6" />
          <circle cx="200" cy="200" r="46" fill={`url(#${id}r)`} style={{ transformOrigin: "200px 200px", animation: "pulse-core 3.2s ease-in-out infinite" }} />
        </g>
      </svg>
    </div>
  );
}

/** Abstract placeholder art, always labelled as conceptual so it is never mistaken for a real screenshot. */
export function ConceptArt({
  title,
  accent,
  className,
  label = "تصویر مفهومی",
}: {
  title: string;
  accent?: string;
  className?: string;
  label?: string | null;
}) {
  const id = useId();
  const color = accent || "var(--c-primary)";
  const initials = title.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 3).toUpperCase();
  return (
    <div className={cn("relative overflow-hidden", className)} style={{ "--art": color } as CSSProperties}>
      <svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" role="img" aria-label={`${label ?? "طرح"} برای ${title}`}>
        <defs>
          <radialGradient id={`${id}a`} cx="0.7" cy="0.3" r="0.8">
            <stop offset="0" style={{ stopColor: "var(--art)" }} stopOpacity="0.55" />
            <stop offset="1" style={{ stopColor: "var(--c-bg)" }} stopOpacity="0" />
          </radialGradient>
          <pattern id={`${id}p`} width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M40 0H0v40" fill="none" stroke="white" strokeOpacity="0.05" />
          </pattern>
        </defs>
        <rect width="800" height="500" style={{ fill: "var(--c-surface)" }} />
        <rect width="800" height="500" fill={`url(#${id}p)`} />
        <rect width="800" height="500" fill={`url(#${id}a)`} />
        <g style={{ stroke: "var(--art)" }} fill="none">
          <path d="M400 110 521 180v140l-121 70-121-70V180z" strokeWidth="2.5" />
          <path d="M400 150 486 200v100l-86 50-86-50V200z" strokeOpacity="0.45" />
          <ellipse cx="400" cy="250" rx="260" ry="70" strokeOpacity="0.35" transform="rotate(-16 400 250)" />
          <path d="M40 420 220 320M80 460l120-66M600 120l160-90M640 170l110-62" strokeOpacity="0.5" strokeLinecap="round" strokeWidth="3" />
        </g>
        <circle cx="646" cy="184" r="7" style={{ fill: "var(--c-accent)" }} />
        <text x="400" y="272" textAnchor="middle" fontSize="62" fontWeight="900" letterSpacing="6" style={{ fill: "var(--c-text)" }} direction="ltr">
          {initials}
        </text>
      </svg>
      {label && (
        <span className="absolute bottom-3 end-3 rounded-full border border-white/15 bg-black/45 px-3 py-1 text-[11px] text-white/80 backdrop-blur">{label}</span>
      )}
    </div>
  );
}

export function SpeedStreaks() {
  const lines = [
    { top: "12%", left: "62%", delay: "0s" },
    { top: "28%", left: "18%", delay: "1.6s" },
    { top: "58%", left: "78%", delay: "3.1s" },
    { top: "72%", left: "34%", delay: "4.4s" },
    { top: "40%", left: "48%", delay: "2.3s" },
  ];
  return (
    <div className="streaks pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {lines.map((l, i) => (
        <span key={i} style={{ top: l.top, left: l.left, animationDelay: l.delay }} />
      ))}
    </div>
  );
}
