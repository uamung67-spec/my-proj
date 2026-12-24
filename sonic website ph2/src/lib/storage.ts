import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/** Uploads live outside /public. "public" files are served via /media, "private" only to admins. */
export type Area = "public" | "private";

const root = () => process.env.STORAGE_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), "storage");

export function storagePath(area: Area, filename: string) {
  return path.join(/* turbopackIgnore: true */ root(), area, path.basename(filename));
}

export async function saveFile(area: Area, filename: string, data: Buffer) {
  await mkdir(path.join(/* turbopackIgnore: true */ root(), area), { recursive: true });
  await writeFile(storagePath(area, filename), data);
}

export async function removeFile(area: Area, filename: string) {
  await rm(storagePath(area, filename), { force: true });
}
