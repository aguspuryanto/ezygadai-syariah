import Link from "next/link";
import ActionForm from "@/components/action-form";
import { PageTitle } from "@/components/portal-ui";
import { logoutCustomer } from "@/app/auth/actions";
import { updateContact } from "@/app/nasabah/actions";
import { requireProfiles } from "@/lib/customer";
import { tanggalSaja } from "@/lib/domain";
import { requireUser } from "@/lib/org";

export default async function SettingsPage() {
  const [profiles, { user }] = await Promise.all([requireProfiles(), requireUser()]);
  return (
    <>
      <PageTitle>Profil dan pengaturan</PageTitle>
      <div className="space-y-4 p-4">
        {profiles.map((p) => (
          <section key={p.id} className="card p-5">
            <h2 className="font-bold">{p.organization_name}</h2>
            <p className={`text-sm ${p.identity_verified_at ? "text-brand-700" : "text-amber-700"}`}>{p.identity_verified_at ? "Identitas terverifikasi" : "Identitas belum diverifikasi. Tunjukkan KTP asli kepada petugas."}</p>
            <dl className="my-4 space-y-1 text-sm">
              {[["Nomor nasabah", p.customer_code], ["Nama", p.full_name], ["NIK", p.nik ? `••••••••••••${p.nik.slice(-4)}` : "–"], ["Tanggal lahir", p.birth_date ? tanggalSaja(p.birth_date) : "–"]].map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-slate-500">{k}</dt><dd>{v}</dd></div>)}
            </dl>
            <ActionForm action={updateContact} submit="Simpan kontak" buttonClass="btn-secondary">
              <input type="hidden" name="id" value={p.id} />
              <label className="label">Telepon<input className="input" name="phone" type="tel" defaultValue={p.phone ?? ""} required /></label>
              <label className="label">Email kontak<input className="input" name="email" type="email" defaultValue={p.email ?? ""} /></label>
              <label className="label">Alamat<textarea className="input" name="address" rows={2} maxLength={500} defaultValue={p.address ?? ""} required /></label>
            </ActionForm>
          </section>
        ))}
        <section className="card space-y-3 p-5 text-sm">
          <p className="text-slate-500">Masuk sebagai {user.email}. Untuk mengubah nama atau NIK, hubungi petugas.</p>
          <Link href="/nasabah/mulai" className="block font-semibold text-brand-700">Hubungkan perusahaan lain</Link>
          <form action={logoutCustomer}><button className="font-semibold text-red-700">Keluar</button></form>
        </section>
      </div>
    </>
  );
}
