import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import FinancingCard from "@/components/financing-card";
import { CollateralFields, type CollateralDetails } from "@/components/fields";
import RequestNotice, { type OnlineRequest } from "@/components/request-notice";
import FileUploader from "@/components/file-uploader";
import { deletePhoto, proposeFinancing, recordAppraisal, updateCollateral } from "@/app/org/operations";
import { CATEGORY_LABEL, PHOTO_BUCKET, isUuid, maxFinancing, rupiah, tanggal, type Financing } from "@/lib/domain";
import { getOrg } from "@/lib/org";
import { canAppraise, canEditCustomer } from "@/lib/roles";

type Item = CollateralDetails & { id: string; customer_id: string; customer_name: string; identity_verified_at: string | null };
type Appraisal = { id: string; market_value: number; appraised_value: number; notes: string | null; created_at: string };

export default async function CollateralPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { supabase, org, role, user } = await getOrg(slug);
  if (!isUuid(id)) notFound();
  const itemResult = await supabase.from("collateral_list")
    .select("id,customer_id,category,name,description,condition_notes,customer_name,identity_verified_at")
    .eq("organization_id", org.id).eq("id", id).maybeSingle();
  if (itemResult.error) throw new Error("Gagal memuat barang.");
  if (!itemResult.data) notFound();
  const item = itemResult.data as Item;

  const folder = `${org.id}/${item.id}`;
  const bucket = supabase.storage.from(PHOTO_BUCKET);
  const [appraisalResult, financingResult, policyResult, fileResult, requestResult] = await Promise.all([
    supabase.from("appraisals").select("id,market_value,appraised_value,notes,created_at").eq("collateral_id", id).order("created_at", { ascending: false }),
    supabase.from("financing_list").select("*").eq("collateral_id", id).order("created_at", { ascending: false }),
    supabase.from("financing_policies").select("max_percent,max_tenor_days").eq("organization_id", org.id).eq("category", item.category).maybeSingle(),
    bucket.list(folder, { limit: 100 }),
    supabase.from("request_list").select("*").eq("collateral_id", id).eq("status", "open").maybeSingle(),
  ]);
  if (appraisalResult.error || financingResult.error || policyResult.error || requestResult.error) throw new Error("Gagal memuat barang.");
  const appraisals = appraisalResult.data as Appraisal[];
  const financings = financingResult.data as Financing[];
  const policy = policyResult.data as { max_percent: number; max_tenor_days: number } | null;

  const paths = (fileResult.data ?? []).map((f) => `${folder}/${f.name}`);
  const signed = paths.length ? await bucket.createSignedUrls(paths, 600) : { data: [], error: null };
  const photos = (signed.data ?? []).filter((p) => p.signedUrl && p.path);
  const photoError = fileResult.error || signed.error;
  if (photoError) console.error("Foto gagal dimuat:", photoError.message);

  const current = financings.find((f) => ["draft", "active", "due", "auction_process", "redeemed"].includes(f.status));
  const locked = Boolean(current && !(current.status === "draft" && current.approval_status !== "approved"));
  const editable = canAppraise(role) && !locked;
  const latest = appraisals[0];
  const limit = latest && policy ? maxFinancing(latest.appraised_value, policy.max_percent) : 0;
  const blocker = !item.identity_verified_at ? "Identitas nasabah belum diverifikasi."
    : !latest ? "Barang belum ditaksir."
    : !policy ? `Kebijakan pembiayaan untuk kategori ${CATEGORY_LABEL[item.category]} belum diatur oleh pemilik atau admin.` : null;

  return (
    <>
      <Link href={`/org/${org.slug}/nasabah/${item.customer_id}`} className="text-sm font-semibold text-brand-700">{item.customer_name}</Link>
      <h1 className="text-2xl font-bold">{item.name}</h1>
      {locked && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Barang masih dalam penguasaan perusahaan. Data, foto, dan taksirannya terkunci.</p>}

      {requestResult.data && <RequestNotice request={requestResult.data as OnlineRequest} editable={canEditCustomer(role)} />}

      <section className="card mt-5 p-5">
        <h2 className="mb-4 font-bold">Deskripsi dan kondisi</h2>
        {editable ? (
          <ActionForm action={updateCollateral} submit="Simpan perubahan"><input type="hidden" name="id" value={item.id} /><CollateralFields value={item} /></ActionForm>
        ) : (
          <dl className="grid gap-3 text-sm md:grid-cols-3">
            <div><dt className="text-slate-500">Kategori</dt><dd>{CATEGORY_LABEL[item.category]}</dd></div>
            <div><dt className="text-slate-500">Deskripsi</dt><dd className="whitespace-pre-wrap">{item.description || "–"}</dd></div>
            <div><dt className="text-slate-500">Kondisi</dt><dd className="whitespace-pre-wrap">{item.condition_notes || "–"}</dd></div>
          </dl>
        )}
      </section>

      <section className="card mt-5 p-5">
        <h2 className="mb-4 font-bold">Foto</h2>
        {photoError ? <p role="alert" className="mb-4 text-sm text-red-700">Foto tidak dapat dimuat. Muat ulang halaman.</p>
          : !photos.length && <p className="mb-4 text-sm text-slate-500">Belum ada foto.</p>}
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {photos.map((p, i) => (
            <div key={p.path}>
              {/* URL bertanda tangan dan berumur pendek, jadi tidak lewat optimasi gambar Next.js. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <a href={p.signedUrl ?? undefined} target="_blank" rel="noreferrer"><img src={p.signedUrl ?? undefined} alt={`Foto ${i + 1} ${item.name}`} className="aspect-square w-full rounded-xl object-cover" /></a>
              {editable && <ActionForm action={deletePhoto} submit="Hapus" buttonClass="mt-1 text-xs font-semibold text-red-700" className="" confirm="Hapus foto ini?"><input type="hidden" name="path" value={p.path!} /></ActionForm>}
            </div>
          ))}
        </div>
        {editable && <FileUploader bucket={PHOTO_BUCKET} folder={folder} label="Tambah foto" />}
      </section>

      <section className="card mt-5 p-5">
        <h2 className="mb-4 font-bold">Penaksiran</h2>
        <ul className="mb-4 space-y-3 text-sm">
          {appraisals.map((a, i) => (
            <li key={a.id} className={i ? "text-slate-500" : ""}><b>{rupiah(a.appraised_value)}</b> dari harga pasar {rupiah(a.market_value)} · {tanggal(a.created_at)}{a.notes && ` · ${a.notes}`}</li>
          ))}
          {!appraisals.length && <li className="text-slate-500">Belum ada taksiran.</li>}
        </ul>
        {editable && (
          <ActionForm action={recordAppraisal} submit="Catat taksiran" reset>
            <input type="hidden" name="id" value={item.id} />
            <div className="grid gap-4 md:grid-cols-3">
              <label className="label">Harga pasar (Rp)<input className="input" name="market" inputMode="numeric" required /></label>
              <label className="label">Nilai taksiran (Rp)<input className="input" name="appraised" inputMode="numeric" required /></label>
              <label className="label">Dasar penaksiran<input className="input" name="notes" maxLength={500} /></label>
            </div>
          </ActionForm>
        )}
      </section>

      <section className="mt-5 space-y-4">
        <h2 className="font-bold">Pembiayaan</h2>
        {!current && canAppraise(role) && (
          <div className="card p-5">
            {blocker || !policy ? <p className="text-sm text-amber-700">{blocker}</p> : (
              <ActionForm action={proposeFinancing} submit="Ajukan pembiayaan">
                <input type="hidden" name="id" value={item.id} />
                <p className="text-sm">Batas pembiayaan <b>{rupiah(limit)}</b> ({policy.max_percent}% dari taksiran), paling lama {policy.max_tenor_days} hari.</p>
                <div className="grid gap-4 md:grid-cols-3">
                  <label className="label">Nilai pembiayaan (Rp)<input className="input" name="amount" inputMode="numeric" required /></label>
                  <label className="label">Jangka waktu (hari)<input className="input" name="tenor" type="number" min={1} max={policy.max_tenor_days} required /></label>
                  <label className="label">Catatan<input className="input" name="notes" maxLength={500} /></label>
                </div>
              </ActionForm>
            )}
          </div>
        )}
        {financings.map((f) => <FinancingCard key={f.id} item={f} slug={org.slug} role={role} userId={user.id} />)}
        {!financings.length && !canAppraise(role) && <p className="text-sm text-slate-500">Belum ada pembiayaan.</p>}
      </section>
    </>
  );
}
