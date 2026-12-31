import Link from "next/link";
import { PageTitle } from "@/components/portal-ui";
import { getNotices } from "@/lib/customer";

export default async function NoticesPage() {
  const notices = await getNotices();
  return (
    <>
      <PageTitle>Notifikasi</PageTitle>
      <div className="space-y-3 p-4">
        {notices.map((n) => <Link key={n.key} href={n.href} className={`card block p-4 text-sm ${n.urgent ? "border-l-4 !border-l-amber-500" : ""}`}>{n.text}</Link>)}
        {!notices.length && <p className="text-sm text-slate-500">Tidak ada notifikasi.</p>}
      </div>
    </>
  );
}
