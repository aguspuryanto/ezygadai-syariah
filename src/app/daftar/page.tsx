import Link from "next/link";
import ActionForm from "@/components/action-form";
import AuthShell from "@/components/auth-shell";
import { safePath } from "@/lib/next-path";
import { signup } from "@/app/auth/actions";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ tujuan?: string }> }) {
  const next = safePath((await searchParams).tujuan);
  return (
    <AuthShell title="Buat akun" subtitle={next?.startsWith("/nasabah") ? "Setelah akun aktif, lengkapi data nasabah Anda." : "Setelah akun aktif, daftarkan perusahaan atau terima undangan."}>
      <ActionForm action={signup} submit="Daftar">
        {next && <input type="hidden" name="tujuan" value={next} />}
        <label className="label">Nama lengkap<input className="input" name="full_name" autoComplete="name" maxLength={120} required /></label>
        <label className="label">Email<input className="input" name="email" type="email" autoComplete="email" required /></label>
        <label className="label">Kata sandi (minimal 8 karakter)<input className="input" name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
      </ActionForm>
      <p className="mt-6 text-sm text-slate-500">Sudah punya akun? <Link className="font-semibold text-brand-700" href={next ? `/login?tujuan=${next}` : "/login"}>Masuk</Link></p>
    </AuthShell>
  );
}
