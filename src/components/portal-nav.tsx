"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, Headset, House, Settings } from "lucide-react";

const TABS = [
  { href: "/nasabah", label: "Beranda", icon: House, match: /^\/nasabah$/ },
  { href: "/nasabah/transaksi", label: "Transaksi", icon: FileText, match: /^\/nasabah\/(transaksi|pengajuan|ajukan|perpanjang|simulasi)/ },
  { href: "/nasabah/bantuan", label: "Bantuan", icon: Headset, match: /^\/nasabah\/bantuan/ },
  { href: "/nasabah/pengaturan", label: "Pengaturan", icon: Settings, match: /^\/nasabah\/pengaturan/ },
];

export default function PortalNav() {
  const path = usePathname();
  return (
    <nav aria-label="Menu utama" className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-xl border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]">
      {TABS.map(({ href, label, icon: Icon, match }) => {
        const active = match.test(path);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={`flex flex-1 flex-col items-center gap-1 border-b-2 py-2.5 text-xs ${active ? "border-brand-600 font-bold text-brand-700" : "border-transparent text-slate-500"}`}>
            <Icon size={22} />{label}
          </Link>
        );
      })}
    </nav>
  );
}
