import Link from "next/link";
import type { ReactNode } from "react";
import { BarChart3, Building2, Coins, FileText, Gem, History, Inbox, LayoutDashboard, LogOut, MessageSquare, Smartphone, SlidersHorizontal, UserCog, Users } from "lucide-react";
import { logout } from "@/app/auth/actions";
import { getOrg } from "@/lib/org";
import { ROLE_LABEL, isManager } from "@/lib/roles";

export default async function OrgLayout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  const { org, role, user } = await getOrg((await params).slug);
  return (
    <div className="min-h-screen md:flex">
      <aside className="print:!hidden border-b border-slate-200 bg-white p-4 md:flex md:w-64 md:shrink-0 md:flex-col md:border-b-0 md:border-r md:p-5">
        <div className="mb-3 flex items-center gap-3 md:mb-8">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white"><Gem size={22} /></div>
          <div className="min-w-0"><div className="truncate font-bold text-brand-900">{org.name}</div><div className="text-xs text-slate-500">{ROLE_LABEL[role]}</div></div>
        </div>
        <nav className="flex flex-wrap gap-1 md:flex-col">
          <Link className="sidebar-link" href={`/org/${org.slug}`}><LayoutDashboard size={18} /> Dashboard</Link>
          <Link className="sidebar-link" href={`/org/${org.slug}/nasabah`}><Users size={18} /> Nasabah</Link>
          <Link className="sidebar-link" href={`/org/${org.slug}/jaminan`}><Gem size={18} /> Barang jaminan</Link>
          <Link className="sidebar-link" href={`/org/${org.slug}/pembiayaan`}><Coins size={18} /> Pembiayaan</Link>
          <Link className="sidebar-link" href={`/org/${org.slug}/laporan`}><BarChart3 size={18} /> Laporan</Link>
          <Link className="sidebar-link" href={`/org/${org.slug}/pengajuan`}><Inbox size={18} /> Pengajuan online</Link>
          <Link className="sidebar-link" href={`/org/${org.slug}/pesan`}><MessageSquare size={18} /> Pesan nasabah</Link>
          {isManager(role) && <Link className="sidebar-link" href={`/org/${org.slug}/portal`}><Smartphone size={18} /> Portal nasabah</Link>}
          {isManager(role) && <Link className="sidebar-link" href={`/org/${org.slug}/kebijakan`}><SlidersHorizontal size={18} /> Kebijakan</Link>}
          {isManager(role) && <Link className="sidebar-link" href={`/org/${org.slug}/akad`}><FileText size={18} /> Templat akad</Link>}
          {isManager(role) && <Link className="sidebar-link" href={`/org/${org.slug}/anggota`}><UserCog size={18} /> Anggota</Link>}
          {isManager(role) && <Link className="sidebar-link" href={`/org/${org.slug}/aktivitas`}><History size={18} /> Log aktivitas</Link>}
          <Link className="sidebar-link" href="/org"><Building2 size={18} /> Ganti perusahaan</Link>
        </nav>
        <div className="mt-2 md:mt-auto">
          <p className="hidden truncate px-3 text-xs text-slate-500 md:block">{user.email}</p>
          <form action={logout}><button className="sidebar-link"><LogOut size={18} /> Keluar</button></form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-5 md:p-9 print:p-0">{children}</main>
    </div>
  );
}
