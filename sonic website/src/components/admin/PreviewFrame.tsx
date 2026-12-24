"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { cn } from "@/lib/utils";

const DEVICES = {
  desktop: { label: "دسکتاپ", icon: "monitor", width: 1280, height: 800 },
  tablet: { label: "تبلت", icon: "layers", width: 820, height: 900 },
  mobile: { label: "موبایل", icon: "smartphone", width: 390, height: 760 },
} as const;

/** Renders the real site (with drafts) inside an iframe scaled to fit the panel. */
export function PreviewFrame({ path, refreshKey = 0 }: { path: string; refreshKey?: number }) {
  const [device, setDevice] = useState<keyof typeof DEVICES>("desktop");
  const [width, setWidth] = useState(0);
  const [reload, setReload] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const frame = DEVICES[device];
  const scale = width ? Math.min(1, width / frame.width) : 1;
  const src = `/api/admin/preview?path=${encodeURIComponent(path)}`;

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        {(Object.keys(DEVICES) as (keyof typeof DEVICES)[]).map((key) => (
          <button key={key} type="button" className={cn("a-btn", device === key && "a-btn-primary")} onClick={() => setDevice(key)} aria-pressed={device === key}>
            <Icon name={DEVICES[key].icon} size={15} />
            {DEVICES[key].label}
          </button>
        ))}
        <button type="button" className="a-btn" onClick={() => setReload((r) => r + 1)}>
          <Icon name="history" size={15} />
          بارگذاری دوباره
        </button>
        <a className="a-btn" href={src} target="_blank" rel="noopener">
          <Icon name="external" size={15} />
          در تب جدید
        </a>
      </div>
      <div ref={wrapRef} className="overflow-hidden rounded-2xl" style={{ height: frame.height * scale }}>
        <iframe
          key={`${path}-${refreshKey}-${reload}`}
          src={src}
          title="پیش‌نمایش سایت"
          className="block rounded-2xl border border-[#2a3462] bg-[#050816]"
          style={{
            width: frame.width,
            height: frame.height,
            transform: `scale(${scale})`,
            transformOrigin: "top right",
            marginInline: scale === 1 ? "auto" : undefined,
          }}
        />
      </div>
    </div>
  );
}
