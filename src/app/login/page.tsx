import Link from "next/link";
import { LoginForm } from "@/components/auth-forms";
import AuthShell from "@/components/auth-shell";
import { safePath } from "@/lib/next-path";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ konfirmasi?: string; tujuan?: string }> }) {
  const { konfirmasi, tujuan } = await searchParams;
  const next = safePath(tujuan);
  return (
    <AuthShell title="Masuk" subtitle="Untuk pemilik dan petugas perusahaan.">
      <LoginForm next={next} failed={konfirmasi === "gagal"} />
      <p className="mt-6 text-sm text-slate-500">Belum punya akun? <Link className="font-semibold text-brand-700" href={next ? `/daftar?tujuan=${next}` : "/daftar"}>Daftar</Link></p>
      <p className="mt-2 text-sm text-slate-500">Anda nasabah? <Link className="font-semibold text-brand-700" href="/nasabah/masuk">Masuk ke portal nasabah</Link></p>
    </AuthShell>
  );
}
