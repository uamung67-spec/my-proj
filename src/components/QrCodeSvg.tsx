"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function QrCodeSvg({
  value,
  size = 180,
  darkColor = "#0f172a",
  lightColor = "#ffffff",
}: {
  value: string;
  size?: number;
  darkColor?: string;
  lightColor?: string;
}) {
  const [dataUrl, setDataUrl] = useState<string>("");

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value || "https://example.com", {
      width: size * 2,
      margin: 2,
      color: {
        dark: darkColor,
        light: lightColor,
      },
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [value, size, darkColor, lightColor]);

  if (!dataUrl) {
    return (
      <div
        className="flex items-center justify-center rounded-xl bg-white/10 text-xs text-slate-400"
        style={{ width: size, height: size }}
      >
        در حال تولید QR...
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={dataUrl}
      alt="QR Code"
      width={size}
      height={size}
      className="rounded-xl border border-white/10 bg-white shadow-lg"
    />
  );
}
