import Link from "next/link";
import { PageTitle } from "@/components/portal-ui";
import Simulator, { type OrgRate } from "@/components/simulator";
import { customerRows } from "@/lib/customer";

export default async function SimulationPage() {
  const rates = await customerRows<OrgRate>("my_simulation_rates");
  return (
    <>
      <PageTitle>Simulasi pinjaman</PageTitle>
      <div className="space-y-4 p-4">
        {!rates.length ? <p className="text-sm text-slate-500">Simulasi belum tersedia. Hubungi petugas.</p> : (
          <>
            <Simulator rates={rates} />
            <p className="text-xs text-slate-500">Hasil ini hanya perkiraan, bukan persetujuan. Pinjaman dan ujrah sebenarnya mengikuti taksiran petugas dan akad.</p>
            <Link href="/nasabah/ajukan" className="btn-primary block text-center">Ajukan gadai</Link>
          </>
        )}
      </div>
    </>
  );
}
