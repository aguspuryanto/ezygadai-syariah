"use client";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent } from "react";
import { createClient } from "@/lib/supabase/client";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

/** Unggah langsung ke Storage; izin ditegakkan oleh kebijakan bucket. */
export default function FileUploader({ bucket, folder, label, allowPdf = false }: { bucket: string; folder: string; label: string; allowPdf?: boolean }) {
  const formats = allowPdf ? "JPG, PNG, WebP, atau PDF" : "JPG, PNG, atau WebP";
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    if (!files.length) return;
    setBusy(true);
    const failed: string[] = [];
    try {
      const storage = createClient().storage.from(bucket);
      for (const file of files) {
        const ext = file.type === "application/pdf" && !allowPdf ? undefined : EXT[file.type];
        if (!ext) { failed.push(`${file.name}: gunakan ${formats}.`); continue; }
        if (file.size > 10 * 1024 * 1024) { failed.push(`${file.name}: maksimal 10 MB.`); continue; }
        const { error } = await storage.upload(`${folder}/${crypto.randomUUID()}.${ext}`, file, { contentType: file.type });
        if (error) { console.error(error); failed.push(`${file.name}: gagal diunggah.`); }
      }
    } catch (error) {
      console.error(error);
      failed.push("Unggahan terhenti. Silakan coba lagi.");
    }
    input.value = "";
    setErrors(failed);
    setBusy(false);
    router.refresh();
  }

  return (
    <div>
      <label className="label">{busy ? "Mengunggah…" : `${label} (${formats}, maks. 10 MB)`}
        <input className="input" type="file" accept={`image/jpeg,image/png,image/webp${allowPdf ? ",application/pdf" : ""}`} multiple disabled={busy} onChange={upload} />
      </label>
      {errors.map((e) => <p key={e} role="alert" className="mt-2 text-sm text-red-700">{e}</p>)}
    </div>
  );
}
