import Link from "next/link";
import { SignupForm } from "@/components/auth-forms";
import { PortalShell } from "@/components/portal-ui";
import { portalPath } from "@/lib/next-path";

export default async function CustomerSignupPage({ searchParams }: { searchParams: Promise<{ tujuan?: string }> }) {
  const next = portalPath((await searchParams).tujuan);
  return (
    <PortalShell title="Buat akun nasabah" subtitle="Setelah akun aktif, hubungkan dengan perusahaan gadai Anda.">
      <SignupForm next={next ?? "/nasabah"} />
      <p className="mt-6 text-sm text-slate-500">Sudah punya akun? <Link className="font-semibold text-brand-700" href={next ? `/nasabah/masuk?tujuan=${next}` : "/nasabah/masuk"}>Masuk</Link></p>
    </PortalShell>
  );
}
