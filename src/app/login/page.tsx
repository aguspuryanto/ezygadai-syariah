import Link from "next/link";
import ActionForm from "@/components/action-form";
import AuthShell from "@/components/auth-shell";
import { safePath } from "@/lib/next-path";
import { login } from "@/app/auth/actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ konfirmasi?: string; tujuan?: string }> }) {
  const { konfirmasi, tujuan } = await searchParams;
  const next = safePath(tujuan);
  return (
    <AuthShell title="Masuk" subtitle="Untuk nasabah dan petugas perusahaan.">
      {konfirmasi === "gagal" && (
        <p role="status" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          Tautan tidak dapat diproses otomatis. Coba masuk; bila email belum aktif, buka tautan di browser tempat Anda mendaftar.
        </p>
      )}
      <ActionForm action={login} submit="Masuk">
        {next && <input type="hidden" name="tujuan" value={next} />}
        <label className="label">Email<input className="input" name="email" type="email" autoComplete="email" required /></label>
        <label className="label">Kata sandi<input className="input" name="password" type="password" autoComplete="current-password" required /></label>
      </ActionForm>
      <p className="mt-6 text-sm text-slate-500">Belum punya akun? <Link className="font-semibold text-brand-700" href={next ? `/daftar?tujuan=${next}` : "/daftar"}>Daftar</Link></p>
    </AuthShell>
  );
}
