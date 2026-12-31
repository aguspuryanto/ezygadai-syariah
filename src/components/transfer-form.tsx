"use client";
import { useRef, useState } from "react";
import ActionForm from "@/components/action-form";
import { submitPaymentProof } from "@/app/nasabah/actions";
import type { TransferOption } from "@/lib/customer";
import { PROOF_BUCKET, rupiah, tanggalSaja } from "@/lib/domain";
import type { FormState } from "@/lib/form";
import { uploadAccept, uploadFile, uploadFormats } from "@/lib/upload";

export default function TransferForm({ pledgeId, folder, options }: { pledgeId: string; folder: string; options: TransferOption[] }) {
  const [date, setDate] = useState(options[0].paid_on);
  // Berkas yang sudah terunggah dipakai lagi bila pengiriman ditolak lalu diulang.
  const uploaded = useRef<{ file: File; path: string } | null>(null);
  const option = options.find((o) => o.paid_on === date) ?? options[0];

  async function send(state: FormState, form: FormData): Promise<FormState> {
    const file = form.get("file");
    form.delete("file");
    if (!(file instanceof File) || !file.size) return { error: "Pilih foto atau PDF bukti transfer." };
    try {
      const last = uploaded.current?.file;
      if (!last || last.name !== file.name || last.size !== file.size || last.lastModified !== file.lastModified) {
        const result = await uploadFile(PROOF_BUCKET, folder, file, true);
        if ("error" in result) return { error: `${file.name}: ${result.error}` };
        uploaded.current = { file, path: result.path };
      }
      form.set("path", uploaded.current!.path);
      return await submitPaymentProof(state, form);
    } catch (error) {
      console.error(error);
      return { error: "Pengiriman terhenti. Periksa koneksi lalu coba lagi." };
    }
  }

  return (
    <>
      <div className="rounded-xl bg-brand-50 p-4 text-sm text-brand-900">
        <p>Transfer tepat</p>
        <p className="text-xl font-bold">{rupiah(option.total)}</p>
        <p className="mt-2">ke rekening {option.bank_name}</p>
        <p className="select-all text-lg font-bold">{option.bank_account}</p>
        <p>a.n. {option.bank_holder}</p>
      </div>
      <ActionForm action={send} submit="Kirim bukti transfer" className="mt-4 space-y-4" confirm={`Anda sudah mentransfer ${rupiah(option.total)} pada ${tanggalSaja(option.paid_on)}?`}>
        <input type="hidden" name="id" value={pledgeId} />
        <input type="hidden" name="expected" value={option.total} />
        <label className="label">Tanggal transfer<select className="input" name="paid_on" value={option.paid_on} onChange={(e) => setDate(e.target.value)}>{options.map((o) => <option key={o.paid_on} value={o.paid_on}>{tanggalSaja(o.paid_on)}</option>)}</select></label>
        <label className="label">Bank dan nama pengirim<input className="input" name="sender" placeholder="BSI, Siti Rahmawati" minLength={3} maxLength={120} required /></label>
        <label className="label">Bukti transfer ({uploadFormats(true)}, maks. 10 MB)<input className="input" type="file" name="file" accept={uploadAccept(true)} required /></label>
      </ActionForm>
    </>
  );
}
