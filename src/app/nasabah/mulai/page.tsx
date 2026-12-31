import Link from "next/link";
import ActionForm from "@/components/action-form";
import AuthShell from "@/components/auth-shell";
import { logout } from "@/app/auth/actions";
import { redeemCode } from "@/app/nasabah/actions";
import { getProfiles } from "@/lib/customer";

export default async function StartPage() {
  const profiles = await getProfiles();
  return (
    <AuthShell title="Hubungkan akun nasabah" subtitle="Minta kode aktivasi kepada petugas perusahaan gadai Anda.">
      <ActionForm action={redeemCode} submit="Hubungkan">
        <label className="label">Kode aktivasi<input className="input uppercase tracking-widest" name="code" autoComplete="off" placeholder="XXXX-XXXX-XXXX" maxLength={20} required /></label>
      </ActionForm>
      <p className="mt-6 text-sm text-slate-500">Belum pernah menjadi nasabah? Buka tautan pendaftaran dari perusahaan gadai Anda.</p>
      <div className="mt-6 flex justify-between text-sm font-semibold">
        <Link href={profiles.length ? "/nasabah" : "/org"} className="text-brand-700">{profiles.length ? "Kembali ke beranda" : "Saya petugas perusahaan"}</Link>
        <form action={logout}><button className="text-slate-500">Keluar</button></form>
      </div>
    </AuthShell>
  );
}
