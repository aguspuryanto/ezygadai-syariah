import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import FileUploader from "@/components/file-uploader";
import { PageTitle } from "@/components/portal-ui";
import { cancelRequest } from "@/app/nasabah/actions";
import { REQUEST_LABEL, getRequests } from "@/lib/customer";
import { PHOTO_BUCKET, rupiah, tanggal } from "@/lib/domain";
import { requireUser } from "@/lib/org";

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const request = (await getRequests()).find((r) => r.id === id);
  if (!request) notFound();
  const open = request.status === "open";
  let photos: { path: string | null; signedUrl: string | null }[] = [];
  const folder = request.collateral_id ? `${request.organization_id}/${request.collateral_id}` : null;
  if (folder) {
    const { supabase } = await requireUser();
    const bucket = supabase.storage.from(PHOTO_BUCKET);
    const paths = ((await bucket.list(folder, { limit: 10 })).data ?? []).map((f) => `${folder}/${f.name}`);
    if (paths.length) photos = (await bucket.createSignedUrls(paths, 600)).data ?? [];
  }
  return (
    <>
      <PageTitle back="/nasabah/transaksi">Pengajuan {request.kind === "pledge" ? "gadai" : "perpanjangan"}</PageTitle>
      <div className="space-y-4 p-4">
        <section className="card p-5 text-sm">
          <h2 className="text-base font-bold">{request.collateral_name}</h2>
          <p className="text-slate-500">{request.organization_name} · {tanggal(request.created_at)}</p>
          <dl className="mt-3 space-y-1">
            <div className="flex justify-between"><dt>Status</dt><dd className="font-bold">{REQUEST_LABEL[request.status]}</dd></div>
            <div className="flex justify-between"><dt>{request.kind === "pledge" ? "Pinjaman yang diinginkan" : "Pengurangan pokok"}</dt><dd>{rupiah(request.amount)}</dd></div>
            <div className="flex justify-between"><dt>Jangka waktu</dt><dd>{request.tenor_days} hari</dd></div>
          </dl>
          {request.response && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-amber-800">{request.response}</p>}
          {open && <p className="mt-3 text-slate-500">{request.kind === "pledge" ? "Bawa barang dan KTP asli ke perusahaan untuk diperiksa dan ditaksir." : "Datang ke perusahaan untuk menandatangani akad baru dan membayar ujrah berjalan."}</p>}
        </section>
        {folder && (
          <section className="card p-5">
            <h2 className="mb-3 font-bold">Foto barang</h2>
            <div className="mb-4 grid grid-cols-3 gap-2">
              {photos.map((p, i) => p.signedUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={p.path} src={p.signedUrl} alt={`Foto ${i + 1}`} className="aspect-square w-full rounded-xl object-cover" />
              ))}
            </div>
            {!photos.length && <p className="mb-3 text-sm text-slate-500">Belum ada foto.</p>}
            {open && photos.length < 10 && <FileUploader bucket={PHOTO_BUCKET} folder={folder} label={`Tambah foto, maksimal 10`} />}
          </section>
        )}
        <div className="flex flex-wrap items-start justify-between gap-3">
          {open && <ActionForm action={cancelRequest} submit="Batalkan pengajuan" buttonClass="btn-secondary text-red-700" className="space-y-2" confirm="Batalkan pengajuan ini?"><input type="hidden" name="id" value={request.id} /></ActionForm>}
          <Link href="/nasabah" className="btn-primary">Selesai</Link>
        </div>
      </div>
    </>
  );
}
