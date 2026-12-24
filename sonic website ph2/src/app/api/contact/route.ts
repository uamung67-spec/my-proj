import { randomBytes } from "node:crypto";
import { db } from "@/db";
import { contactSubmissions } from "@/db/schema";
import type { ContactData } from "@/lib/cms/documents";
import { readDocument } from "@/lib/cms/store";
import { countEvents, fail, handleError, HttpError, recordEvent } from "@/lib/http";
import { clientIp, isSameOrigin } from "@/lib/request";
import { saveFile } from "@/lib/storage";

const MAX_ATTACHMENT = 5 * 1024 * 1024;

function attachmentType(buffer: Buffer, name: string) {
  const ascii = buffer.subarray(0, 12).toString("latin1");
  if (ascii.startsWith("%PDF")) return { mime: "application/pdf", ext: "pdf" };
  if (buffer[0] === 0x89 && ascii.slice(1, 4) === "PNG") return { mime: "image/png", ext: "png" };
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return { mime: "image/jpeg", ext: "jpg" };
  if (ascii.startsWith("RIFF") && ascii.slice(8) === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (ascii.startsWith("PK\x03\x04")) {
    return /\.docx$/i.test(name)
      ? { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: "docx" }
      : { mime: "application/zip", ext: "zip" };
  }
  return null;
}

export async function POST(request: Request) {
  try {
    if (!isSameOrigin(request)) return fail("درخواست از مبدأ نامعتبر.", 403);
    const contact = (await readDocument("contact")).published as unknown as ContactData;
    if (!contact.formEnabled) return fail("فرم تماس در حال حاضر غیرفعال است.", 403);
    if (Number(request.headers.get("content-length") ?? 0) > MAX_ATTACHMENT + 64 * 1024) {
      return fail("حجم درخواست بیش از حد مجاز است.", 413);
    }
    const ip = clientIp(request);
    const bucket = `contact:${ip}`;
    // Per-IP limit, plus a global ceiling in case the forwarded IP header is spoofed.
    if ((await countEvents(bucket, 3600)) >= 5 || (await countEvents("contact:all", 3600)) >= 100) {
      return fail("تعداد درخواست‌ها زیاد است. لطفاً بعداً دوباره تلاش کنید.", 429);
    }

    const form = await request.formData().catch(() => {
      throw new HttpError(400, "فرم معتبر نیست.");
    });
    const text = (key: string) => String(form.get(key) ?? "").trim();
    // Honeypot: real visitors never see this field.
    if (text("website")) return Response.json({ ok: true });
    if (Number(text("elapsed")) < 2000) return fail("ارسال خیلی سریع بود؛ چند لحظه بعد دوباره تلاش کنید.", 429);

    const name = text("name").slice(0, 80);
    const contactValue = text("contact").slice(0, 160);
    const message = text("message").slice(0, 4000);
    const projectType = contact.projectTypes.includes(text("projectType")) ? text("projectType") : "";
    const errors: Record<string, string> = {};
    if (name.length < 2) errors.name = "نام خود را وارد کنید.";
    if (contactValue.length < 4) errors.contact = "آیدی تلگرام، ایمیل یا شماره تماس را وارد کنید.";
    if (message.length < 10) errors.message = "توضیح کوتاهی (حداقل ۱۰ نویسه) بنویسید.";
    if (Object.keys(errors).length) return fail("لطفاً فیلدهای مشخص‌شده را کامل کنید.", 422, errors);

    let attachment: { attachmentFile: string; attachmentName: string; attachmentMime: string; attachmentSize: number } | null = null;
    const file = form.get("attachment");
    if (contact.allowAttachment && file instanceof File && file.size > 0) {
      if (file.size > MAX_ATTACHMENT) return fail("حجم پیوست حداکثر ۵ مگابایت است.", 413, { attachment: "فایل بزرگ است." });
      const buffer = Buffer.from(await file.arrayBuffer());
      const type = attachmentType(buffer, file.name);
      if (!type) return fail("فقط PDF، تصویر، ZIP یا DOCX پذیرفته می‌شود.", 415, { attachment: "نوع فایل مجاز نیست." });
      const stored = `${Date.now().toString(36)}-${randomBytes(8).toString("hex")}.${type.ext}`;
      await saveFile("private", stored, buffer);
      attachment = { attachmentFile: stored, attachmentName: file.name.slice(0, 200), attachmentMime: type.mime, attachmentSize: buffer.length };
    }

    await db.insert(contactSubmissions).values({
      name,
      contact: contactValue,
      projectType,
      message,
      ...(attachment ?? {}),
      ip,
      userAgent: (request.headers.get("user-agent") ?? "").slice(0, 300),
    });
    await recordEvent(bucket);
    await recordEvent("contact:all");
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
