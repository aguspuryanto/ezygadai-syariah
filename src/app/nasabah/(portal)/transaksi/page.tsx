import Link from "next/link";
import { FinancingRow, PageTitle } from "@/components/portal-ui";
import { REQUEST_LABEL, firstPhotos, getFinancings, getRequests } from "@/lib/customer";
import { rupiah, tanggal } from "@/lib/domain";

export default async function TransactionsPage() {
  const [financings, requests] = await Promise.all([getFinancings(), getRequests()]);
  const photos = await firstPhotos(financings.slice(0, 20));
  // Pengajuan yang sudah diproses tampil sebagai transaksi.
  const visible = requests.filter((r) => r.status !== "processed");
  return (
    <>
      <PageTitle>Transaksi</PageTitle>
      <div className="space-y-4 p-4">
        {visible.length > 0 && (
          <section className="card p-5">
            <h2 className="font-bold">Pengajuan online</h2>
            <div className="mt-2 divide-y divide-slate-100">
              {visible.map((r) => (
                <Link key={r.id} href={`/nasabah/pengajuan/${r.id}`} className="block py-3 text-sm">
                  <div className="flex justify-between gap-2"><b>{r.kind === "pledge" ? "Gadai baru" : "Perpanjangan"} · {r.collateral_name}</b><span className="shrink-0 text-amber-800">{REQUEST_LABEL[r.status]}</span></div>
                  <div className="text-slate-500">{r.kind === "pledge" ? rupiah(r.amount) : `${r.tenor_days} hari`} · {tanggal(r.created_at)}</div>
                </Link>
              ))}
            </div>
          </section>
        )}
        <section className="card p-5">
          <h2 className="font-bold">Riwayat gadai</h2>
          <div className="mt-2 divide-y divide-slate-100">{financings.map((f) => <FinancingRow key={f.id} item={f} photo={photos[f.collateral_id]} />)}</div>
          {!financings.length && <p className="mt-3 text-sm text-slate-500">Belum ada transaksi.</p>}
        </section>
      </div>
    </>
  );
}
