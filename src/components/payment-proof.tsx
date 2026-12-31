import ActionForm from "@/components/action-form";
import { confirmProof, rejectProof } from "@/app/org/operations";
import { PROOF_BUCKET, PROOF_LABEL, rupiah, tanggal, tanggalSaja } from "@/lib/domain";
import { requireUser } from "@/lib/org";

export type PaymentProof = {
  id: string; pledge_id: string; paid_on: string; amount: number; principal_part: number; ujrah_part: number; sent_to: string; sender: string;
  file_path: string; status: string; response: string | null; handled_by_name: string | null; handled_at: string | null; created_at: string;
  customer_name: string; pledge_number: string; collateral_name: string;
};

/** Bukti transfer dari portal: satu yang menunggu diperiksa, lalu riwayatnya. */
export default async function PaymentProofs({ proofs, editable }: { proofs: PaymentProof[]; editable: boolean }) {
  if (!proofs.length) return null;
  const { supabase } = await requireUser();
  const signed = await supabase.storage.from(PROOF_BUCKET).createSignedUrls(proofs.map((p) => p.file_path), 600);
  if (signed.error) console.error("Bukti transfer gagal dimuat:", signed.error.message);
  const urls = new Map((signed.data ?? []).map((d) => [d.path, d.signedUrl]));
  const file = (p: PaymentProof) => {
    const url = urls.get(p.file_path);
    return url ? <a className="font-semibold text-brand-700" href={url} target="_blank" rel="noreferrer">Lihat bukti</a> : <span className="text-red-700">Berkas tidak dapat dimuat.</span>;
  };
  const open = proofs.find((p) => p.status === "open");
  const handled = proofs.filter((p) => p.status !== "open");
  return (
    <>
      {open && (
        <section className="card mt-5 border-l-4 !border-l-amber-500 p-5">
          <h2 className="font-bold">Bukti transfer pelunasan menunggu diperiksa</h2>
          <dl className="mt-3 grid gap-3 text-sm md:grid-cols-4">
            <div><dt className="text-slate-500">Jumlah</dt><dd className="text-lg font-bold">{rupiah(open.amount)}</dd><dd className="text-slate-500">pokok {rupiah(open.principal_part)}, ujrah {rupiah(open.ujrah_part)}</dd></div>
            <div><dt className="text-slate-500">Tanggal transfer</dt><dd>{tanggalSaja(open.paid_on)}</dd><dd className="text-slate-500">dikirim {tanggal(open.created_at)}</dd></div>
            <div><dt className="text-slate-500">Pengirim</dt><dd>{open.sender}</dd></div>
            <div><dt className="text-slate-500">Rekening tujuan</dt><dd>{open.sent_to}</dd></div>
          </dl>
          <p className="mt-3 text-sm">{file(open)}</p>
          {editable ? (
            <>
              <p className="mt-3 text-sm">Cocokkan jumlah dan tanggalnya dengan mutasi rekening, bukan hanya dengan gambar. Jika berbeda, tolak dan beri alasan.</p>
              <div className="mt-4 flex flex-wrap items-start gap-3 border-t border-slate-100 pt-4">
                <ActionForm action={confirmProof} submit="Dana sudah masuk, catat lunas" className="space-y-2" confirm={`${rupiah(open.amount)} sudah masuk ke rekening pada ${tanggalSaja(open.paid_on)}? Pinjaman menjadi lunas dan pencatatan ini tidak dapat dibatalkan.`}>
                  <input type="hidden" name="id" value={open.id} />
                </ActionForm>
                <ActionForm action={rejectProof} submit="Tolak bukti" buttonClass="btn-secondary text-red-700" className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={open.id} />
                  <input className="input !mt-0 !w-72" name="reason" aria-label="Alasan penolakan bukti" placeholder="Alasan (terlihat oleh nasabah)" maxLength={500} required />
                </ActionForm>
              </div>
            </>
          ) : <p className="mt-3 text-sm text-slate-500">Menunggu kasir atau admin memeriksa.</p>}
        </section>
      )}
      {handled.length > 0 && (
        <details className="card mt-5 p-5 text-sm">
          <summary className="cursor-pointer font-bold">Riwayat bukti transfer ({handled.length})</summary>
          <ul className="mt-3 divide-y divide-slate-100">
            {handled.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 py-3">
                <div><b>{rupiah(p.amount)}</b> · {PROOF_LABEL[p.status]}{p.handled_by_name && ` oleh ${p.handled_by_name}`}<div className="text-slate-500">{p.sender} · transfer {tanggalSaja(p.paid_on)}{p.handled_at && ` · ditangani ${tanggal(p.handled_at)}`}</div>{p.response && <div>Alasan: {p.response}</div>}</div>
                {file(p)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
