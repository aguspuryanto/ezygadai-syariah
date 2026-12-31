import Link from "next/link";
import { LoginForm } from "@/components/auth-forms";
import { PortalShell } from "@/components/portal-ui";
import { portalPath } from "@/lib/next-path";

export default async function CustomerLoginPage({ searchParams }: { searchParams: Promise<{ konfirmasi?: string; tujuan?: string }> }) {
  const { konfirmasi, tujuan } = await searchParams;
  const next = portalPath(tujuan);
  return (
    <PortalShell title="Masuk" subtitle="Lihat pinjaman, tagihan, dan jatuh tempo Anda.">
      <LoginForm next={next ?? "/nasabah"} failed={konfirmasi === "gagal"} />
      <p className="mt-6 text-sm text-slate-500">Belum punya akun? <Link className="font-semibold text-brand-700" href={next ? `/nasabah/daftar?tujuan=${next}` : "/nasabah/daftar"}>Daftar</Link></p>
    </PortalShell>
  );
}
