import Link from "next/link";
import { PageTitle } from "@/components/portal-ui";
import { getFinancings, isRunning } from "@/lib/customer";
import { rupiah, tanggalSaja } from "@/lib/domain";

export default async function ExtendPage() {
  const running = (await getFinancings()).filter(isRunning).sort((a, b) => a.due_date.localeCompare(b.due_date));
  return (
    <>
      <PageTitle>Perpanjang pinjaman</PageTitle>
      <div className="space-y-3 p-4">
        {running.length > 0 && <p className="text-sm text-slate-500">Pilih pinjaman yang ingin diperpanjang.</p>}
        {running.map((f) => (
          <Link key={f.id} href={`/nasabah/transaksi/${f.id}#perpanjang`} className="card block p-5"><b>{f.collateral_name}</b><div className="text-sm text-slate-500">Sisa pokok {rupiah(f.outstanding_principal ?? 0)} · jatuh tempo {tanggalSaja(f.due_date)}</div></Link>
        ))}
        {!running.length && <p className="text-sm text-slate-500">Anda tidak memiliki pinjaman aktif.</p>}
      </div>
    </>
  );
}
