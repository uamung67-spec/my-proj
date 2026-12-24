import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { HttpError } from "@/lib/http";
import { removeFile, saveFile } from "@/lib/storage";

export type FileKind = "image" | "video" | "model";
type Detected = { kind: FileKind; mime: string; ext: string };

const LIMITS: Record<FileKind, number> = {
  image: 10 * 1024 * 1024,
  video: 60 * 1024 * 1024,
  model: 25 * 1024 * 1024,
};

/** Identifies files by magic bytes; the client-declared MIME type is never trusted. */
export function detectFile(buffer: Buffer): Detected | null {
  const ascii = (start: number, end: number) => buffer.subarray(start, end).toString("latin1");
  const bytes = (...values: number[]) => values.every((v, i) => buffer[i] === v);
  if (bytes(0x89, 0x50, 0x4e, 0x47)) return { kind: "image", mime: "image/png", ext: "png" };
  if (bytes(0xff, 0xd8, 0xff)) return { kind: "image", mime: "image/jpeg", ext: "jpg" };
  if (ascii(0, 4) === "GIF8") return { kind: "image", mime: "image/gif", ext: "gif" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { kind: "image", mime: "image/webp", ext: "webp" };
  if (ascii(4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(8, 12))) return { kind: "image", mime: "image/avif", ext: "avif" };
  if (ascii(4, 8) === "ftyp") return { kind: "video", mime: "video/mp4", ext: "mp4" };
  if (bytes(0x1a, 0x45, 0xdf, 0xa3)) return { kind: "video", mime: "video/webm", ext: "webm" };
  if (ascii(0, 4) === "glTF") return { kind: "model", mime: "model/gltf-binary", ext: "glb" };
  if (bytes(0x00, 0x00, 0x01, 0x00)) return { kind: "image", mime: "image/x-icon", ext: "ico" };
  const head = buffer.subarray(0, 1024).toString("utf8").replace(/^\uFEFF/, "").trimStart();
  if ((head.startsWith("<svg") || head.startsWith("<?xml") || head.startsWith("<!--")) && buffer.includes("<svg")) {
    return { kind: "image", mime: "image/svg+xml", ext: "svg" };
  }
  return null;
}

const UNSAFE_SVG = /<script|<foreignObject|<iframe|<embed|<object|<!ENTITY|\son[a-z]+\s*=|javascript:/i;

export const variantName = (filename: string, width: number) => filename.replace(/(\.\w+)$/, `-w${width}$1`);

export async function processUpload(file: File, options: { maxWidth: number; quality: number }) {
  if (!file.size) throw new HttpError(400, "فایل خالی است.");
  if (file.size > LIMITS.video) throw new HttpError(413, "حجم فایل بیش از حد مجاز است.");
  const buffer = Buffer.from(await file.arrayBuffer());
  const detected = detectFile(buffer);
  if (!detected) throw new HttpError(415, "نوع فایل پشتیبانی نمی‌شود (تصویر، MP4، WebM یا GLB).");
  if (buffer.length > LIMITS[detected.kind]) {
    throw new HttpError(413, `حداکثر حجم این نوع فایل ${LIMITS[detected.kind] / 1024 / 1024} مگابایت است.`);
  }
  if (detected.ext === "svg" && UNSAFE_SVG.test(buffer.toString("utf8"))) {
    throw new HttpError(415, "این SVG شامل کد اجرایی است و پذیرفته نمی‌شود.");
  }

  const base = `${Date.now().toString(36)}-${randomBytes(6).toString("hex")}`;
  const originalName = file.name.slice(0, 200) || `file.${detected.ext}`;

  if (["png", "jpg", "webp", "avif"].includes(detected.ext)) {
    const optimized = await sharp(buffer, { limitInputPixels: 60_000_000 })
      .rotate()
      .resize({ width: options.maxWidth, withoutEnlargement: true })
      .webp({ quality: options.quality })
      .toBuffer({ resolveWithObject: true })
      .catch(() => {
        throw new HttpError(415, "تصویر قابل پردازش نیست.");
      });
    const filename = `${base}.webp`;
    await saveFile("public", filename, optimized.data);
    const variants: number[] = [];
    for (const width of [640, 1280]) {
      if (optimized.info.width <= width) continue;
      const data = await sharp(optimized.data).resize({ width }).webp({ quality: options.quality }).toBuffer();
      await saveFile("public", variantName(filename, width), data);
      variants.push(width);
    }
    return {
      filename, originalName, kind: detected.kind, mime: "image/webp",
      size: optimized.data.length, width: optimized.info.width, height: optimized.info.height, variants,
    };
  }

  const filename = `${base}.${detected.ext}`;
  await saveFile("public", filename, buffer);
  let width: number | null = null;
  let height: number | null = null;
  if (detected.kind === "image" && detected.ext !== "ico") {
    const meta = await sharp(buffer).metadata().catch(() => null);
    width = meta?.width ?? null;
    height = meta?.height ?? null;
  }
  return {
    filename, originalName, kind: detected.kind, mime: detected.mime,
    size: buffer.length, width, height, variants: [] as number[],
  };
}

export async function deleteAssetFiles(asset: { filename: string; variants: number[] }) {
  await removeFile("public", asset.filename);
  for (const width of asset.variants) await removeFile("public", variantName(asset.filename, width));
}
