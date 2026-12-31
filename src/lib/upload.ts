import { createClient } from "@/lib/supabase/client";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

export const uploadFormats = (allowPdf: boolean) => (allowPdf ? "JPG, PNG, WebP, atau PDF" : "JPG, PNG, atau WebP");
export const uploadAccept = (allowPdf: boolean) => `image/jpeg,image/png,image/webp${allowPdf ? ",application/pdf" : ""}`;

/** Unggah dari browser langsung ke Storage; izin ditegakkan oleh kebijakan bucket. */
export async function uploadFile(bucket: string, folder: string, file: File, allowPdf: boolean): Promise<{ path: string } | { error: string }> {
  const ext = file.type === "application/pdf" && !allowPdf ? undefined : EXT[file.type];
  if (!ext) return { error: `gunakan ${uploadFormats(allowPdf)}.` };
  if (file.size > 10 * 1024 * 1024) return { error: "maksimal 10 MB." };
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await createClient().storage.from(bucket).upload(path, file, { contentType: file.type });
  if (error) { console.error(error); return { error: "gagal diunggah." }; }
  return { path };
}
