import Link from "next/link";
import { SignupForm } from "@/components/auth-forms";
import AuthShell from "@/components/auth-shell";
import { safePath } from "@/lib/next-path";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ tujuan?: string }> }) {
  const next = safePath((await searchParams).tujuan);
  return (
    <AuthShell title="Buat akun" subtitle="Setelah akun aktif, daftarkan perusahaan atau terima undangan.">
      <SignupForm next={next} />
      <p className="mt-6 text-sm text-slate-500">Sudah punya akun? <Link className="font-semibold text-brand-700" href={next ? `/login?tujuan=${next}` : "/login"}>Masuk</Link></p>
    </AuthShell>
  );
}
