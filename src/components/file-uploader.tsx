"use client";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent } from "react";
import { uploadAccept, uploadFile, uploadFormats } from "@/lib/upload";

/** Unggah langsung ke Storage; izin ditegakkan oleh kebijakan bucket. */
export default function FileUploader({ bucket, folder, label, allowPdf = false }: { bucket: string; folder: string; label: string; allowPdf?: boolean }) {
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
      for (const file of files) {
        const result = await uploadFile(bucket, folder, file, allowPdf);
        if ("error" in result) failed.push(`${file.name}: ${result.error}`);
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
      <label className="label">{busy ? "Mengunggah…" : `${label} (${uploadFormats(allowPdf)}, maks. 10 MB)`}
        <input className="input" type="file" accept={uploadAccept(allowPdf)} multiple disabled={busy} onChange={upload} />
      </label>
      {errors.map((e) => <p key={e} role="alert" className="mt-2 text-sm text-red-700">{e}</p>)}
    </div>
  );
}
