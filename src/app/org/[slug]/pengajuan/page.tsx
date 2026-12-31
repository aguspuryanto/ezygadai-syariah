import Link from "next/link";
import type { OnlineRequest } from "@/components/request-notice";
import type { PaymentProof } from "@/components/payment-proof";
import { rupiah, tanggal, tanggalSaja } from "@/lib/domain";
import { getOrg } from "@/lib/org";

const LIMIT = 100;

export default async function RequestsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { supabase, org } = await getOrg((await params).slug);
  const waiting = (view: string) => supabase.from(view).select("*").eq("organization_id", org.id).eq("status", "open").order("created_at", { ascending: true }).limit(LIMIT);
  const [{ data, error }, proofResult] = await Promise.all([waiting("request_list"), waiting("payment_proof_list")]);
  if (error || proofResult.error) throw new Error("Gagal memuat pengajuan.");
  const requests = data as OnlineRequest[];
  const proofs = proofResult.data as PaymentProof[];
  return (
    <>
      <h1 className="text-2xl font-bold">Pengajuan online</h1>
      <p className="mt-1 text-sm text-slate-500">Dari portal nasabah, yang terlama lebih dulu.</p>
      <h2 className="mt-6 font-bold">Bukti transfer</h2>
      <div className="card mt-3 divide-y divide-slate-100">
        {proofs.map((p) => (
          <Link key={p.id} href={`/org/${org.slug}/pembiayaan/${p.pledge_id}`} className="flex flex-wrap justify-between gap-2 p-5 hover:bg-slate-50">
            <div><b>{p.customer_name}</b> · Pelunasan {p.pledge_number}<div className="text-sm text-slate-500">{p.collateral_name} · transfer {tanggalSaja(p.paid_on)}</div></div>
            <span className="text-sm">{rupiah(p.amount)}</span>
          </Link>
        ))}
        {!proofs.length && <p className="p-5 text-sm text-slate-500">Tidak ada bukti transfer yang menunggu.</p>}
      </div>
      {proofs.length === LIMIT && <p className="mt-3 text-xs text-slate-500">Hanya {LIMIT} bukti terlama yang ditampilkan.</p>}
      <h2 className="mt-6 font-bold">Gadai dan perpanjangan</h2>
      <div className="card mt-3 divide-y divide-slate-100">
        {requests.map((r) => (
          <Link key={r.id} href={`/org/${org.slug}/${r.kind === "pledge" ? `jaminan/${r.collateral_id}` : `pembiayaan/${r.pledge_id}`}`} className="flex flex-wrap justify-between gap-2 p-5 hover:bg-slate-50">
            <div><b>{r.customer_name}</b> · {r.kind === "pledge" ? "Gadai baru" : `Perpanjangan ${r.pledge_number}`}<div className="text-sm text-slate-500">{r.collateral_name} · {tanggal(r.created_at)}{!r.identity_verified_at && " · identitas belum diverifikasi"}</div></div>
            <span className="text-sm">{r.kind === "pledge" ? rupiah(r.amount) : ""} {r.tenor_days} hari</span>
          </Link>
        ))}
        {!requests.length && <p className="p-5 text-sm text-slate-500">Tidak ada pengajuan yang menunggu.</p>}
      </div>
      {requests.length === LIMIT && <p className="mt-3 text-xs text-slate-500">Hanya {LIMIT} pengajuan terlama yang ditampilkan.</p>}
    </>
  );
}
