import Link from "next/link";
import ActionForm from "@/components/action-form";
import { CollateralFields } from "@/components/fields";
import { PageTitle } from "@/components/portal-ui";
import { submitPledge } from "@/app/nasabah/actions";
import { requireProfiles } from "@/lib/customer";

export default async function ApplyPage() {
  const profiles = (await requireProfiles()).filter((p) => p.portal_enabled);
  return (
    <>
      <PageTitle>Ajukan gadai baru</PageTitle>
      <div className="p-4">
        <section className="card p-5">
          {!profiles.length ? <p className="text-sm text-slate-500">Pengajuan online sedang tidak tersedia. Hubungi petugas.</p> : (
            <ActionForm action={submitPledge} submit="Lanjut ke foto barang">
              <p className="text-sm text-slate-500">Nilai akhir ditentukan setelah petugas memeriksa dan menaksir barang. Dana cair setelah identitas diverifikasi dan akad disetujui. <Link href="/nasabah/simulasi" className="font-semibold text-brand-700">Hitung simulasi dulu</Link></p>
              {profiles.length === 1 ? <input type="hidden" name="customer_id" value={profiles[0].id} />
                : <label className="label">Perusahaan<select className="input" name="customer_id">{profiles.map((p) => <option key={p.id} value={p.id}>{p.organization_name}</option>)}</select></label>}
              <CollateralFields />
              <label className="label">Nilai pinjaman yang diinginkan (Rp)<input className="input" name="amount" inputMode="numeric" required /></label>
              <label className="label">Jangka waktu (hari)<input className="input" name="tenor" type="number" min={1} max={3650} defaultValue={30} required /></label>
            </ActionForm>
          )}
        </section>
      </div>
    </>
  );
}
