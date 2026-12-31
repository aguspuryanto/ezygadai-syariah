import Link from "next/link";
import ActionForm from "@/components/action-form";
import FileUploader from "@/components/file-uploader";
import { deleteContractDocument, signContract } from "@/app/org/operations";
import { CONTRACT_BUCKET, rupiah, tanggal, tanggalSaja } from "@/lib/domain";
import { requireUser } from "@/lib/org";

export type Contract = {
  id: string; kind: "new" | "extension"; contract_text: string; principal_amount: number; principal_reduction: number;
  ujrah_settled: number; ujrah_amount: number; ujrah_basis: string; start_date: string; due_date: string;
  prepared_by_name: string; prepared_at: string; signed_at: string | null; voided_at: string | null;
  effective_at: string | null; superseded_at: string | null;
};

export function ContractSummary({ contract, slug }: { contract: Contract; slug: string }) {
  return (
    <>
      <dl className="mb-4 grid gap-3 text-sm md:grid-cols-4">
        <div><dt className="text-slate-500">Pokok</dt><dd className="font-bold">{rupiah(contract.principal_amount)}</dd></div>
        <div><dt className="text-slate-500">Ujrah</dt><dd><b>{rupiah(contract.ujrah_amount)}</b><br />{contract.ujrah_basis}</dd></div>
        <div><dt className="text-slate-500">Berlaku</dt><dd>{tanggalSaja(contract.start_date)} – {tanggalSaja(contract.due_date)}</dd></div>
        <div><dt className="text-slate-500">Disiapkan</dt><dd>{contract.prepared_by_name}, {tanggal(contract.prepared_at)}</dd></div>
      </dl>
      <details className="mb-4 rounded-xl border border-slate-200 p-4"><summary className="cursor-pointer text-sm font-semibold">Baca naskah</summary><div className="mt-3 whitespace-pre-wrap text-sm">{contract.contract_text}</div></details>
      <Link className="btn-secondary inline-block" href={`/org/${slug}/cetak/akad/${contract.id}`}>Cetak akad</Link>
    </>
  );
}

/** Dokumen bertanda tangan: unggah, lihat, lalu catat. Terkunci setelah dicatat. */
export async function ContractSigning({ contract, orgId, editable }: { contract: Contract; orgId: string; editable: boolean }) {
  const { supabase } = await requireUser();
  const folder = `${orgId}/${contract.id}`;
  const bucket = supabase.storage.from(CONTRACT_BUCKET);
  const files = await bucket.list(folder, { limit: 100 });
  const paths = (files.data ?? []).map((f) => `${folder}/${f.name}`);
  const signed = paths.length ? await bucket.createSignedUrls(paths, 600) : { data: [], error: null };
  const documents = (signed.data ?? []).filter((d) => d.signedUrl && d.path);
  const error = files.error || signed.error;
  if (error) console.error("Dokumen akad gagal dimuat:", error.message);
  const open = editable && !contract.signed_at;
  return (
    <>
      {error && <p role="alert" className="mb-3 text-sm text-red-700">Dokumen tidak dapat dimuat. Muat ulang halaman.</p>}
      <ul className="mb-4 space-y-2 text-sm">
        {documents.map((d, i) => (
          <li key={d.path} className="flex flex-wrap items-center gap-3">
            <a className="font-semibold text-brand-700" href={d.signedUrl ?? undefined} target="_blank" rel="noreferrer">Dokumen {i + 1}</a>
            {open && <ActionForm action={deleteContractDocument} submit="Hapus" className="" buttonClass="text-xs font-semibold text-red-700" confirm="Hapus dokumen ini?"><input type="hidden" name="path" value={d.path!} /></ActionForm>}
          </li>
        ))}
      </ul>
      {contract.signed_at ? <p className="text-sm text-brand-700">Tanda tangan dicatat {tanggal(contract.signed_at)}.</p>
        : !open ? <p className="text-sm text-slate-500">Belum ditandatangani.</p> : (
          <>
            <FileUploader bucket={CONTRACT_BUCKET} folder={folder} label="Unggah pindaian akad bertanda tangan" allowPdf />
            {documents.length > 0 && (
              <ActionForm action={signContract} submit="Catat sudah ditandatangani" className="mt-4 space-y-2" confirm="Nasabah dan petugas sudah menandatangani akad ini? Dokumen akan terkunci.">
                <input type="hidden" name="id" value={contract.id} />
              </ActionForm>
            )}
          </>
        )}
    </>
  );
}
