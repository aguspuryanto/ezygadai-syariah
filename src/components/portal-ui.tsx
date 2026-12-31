import Link from "next/link";
import type { ReactNode } from "react";
import { Car, ChevronLeft, Gem, Laptop, Package, type LucideIcon } from "lucide-react";
import { financingLabel, isOverdue, rupiah, tanggalSaja, type Category } from "@/lib/domain";
import type { MyFinancing } from "@/lib/customer";

const ICON: Record<Category, LucideIcon> = { gold: Gem, vehicle: Car, electronics: Laptop, other: Package };

export function Skyline({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 120" className={className} fill="currentColor" aria-hidden="true">
      <path d="M150 120V78c0-22 20-34 40-50 20 16 40 28 40 50v42zM188 12h4v18h-4zM70 120V92c0-13 12-20 25-30 13 10 25 17 25 30v28zM260 120V92c0-13 12-20 25-30 13 10 25 17 25 30v28zM128 120V48l6-14 6 14v72zM240 120V48l6-14 6 14v72zM330 120V60l5-12 5 12v60zM40 120V60l5-12 5 12v60zM0 104h400v16H0z" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path d="M5 43V21L24 6l19 15v22h-9V27c0-6-6-8-10-12-4 4-10 6-10 12v16z" fill="currentColor" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
      <path d="M19 43v-9c0-3 3-5 5-7 2 2 5 4 5 7v9z" fill="currentColor" />
      <path d="m24 9 1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.2-2.4 1.2.5-2.6-1.9-1.8 2.6-.4z" className="text-amber-400" fill="currentColor" />
    </svg>
  );
}

/** Kerangka halaman nasabah sebelum beranda: masuk, daftar, dan hubungkan akun. */
export function PortalShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="mx-auto min-h-screen max-w-xl bg-[#f6f8f7] pb-8 shadow-sm">
      <header className="relative overflow-hidden bg-gradient-to-b from-emerald-50 to-emerald-100 px-5 pb-20 pt-10">
        <Skyline className="absolute -right-10 bottom-8 w-72 text-brand-500/20" />
        <div className="relative flex items-center gap-3">
          <Logo className="h-14 w-14 shrink-0 text-brand-700" />
          <div><div className="text-xl font-bold leading-tight text-brand-900">EzyGadai <span className="block text-base text-amber-700">Syariah</span></div><div className="text-xs italic text-brand-900">Amanah, Mudah, Sesuai Syariah</div></div>
        </div>
      </header>
      <div className="relative -mt-12 px-4">
        <section className="card p-6">
          <h1 className="text-xl font-bold">{title}</h1>
          <p className="mb-6 mt-1 text-sm text-slate-500">{subtitle}</p>
          {children}
        </section>
      </div>
    </main>
  );
}

export function PageTitle({ children, back = "/nasabah" }: { children: ReactNode; back?: string }) {
  return (
    <header className="flex items-center gap-2 bg-white px-3 py-4 shadow-sm">
      <Link href={back} aria-label="Kembali" className="rounded-full p-2 text-brand-700"><ChevronLeft size={22} /></Link>
      <h1 className="text-lg font-bold">{children}</h1>
    </header>
  );
}

export function StatusChip({ item }: { item: MyFinancing }) {
  const paid = item.status === "redeemed" || item.status === "closed";
  const label = paid ? "Lunas" : financingLabel(item);
  const color = paid ? "bg-sky-100 text-sky-800" : isOverdue(item) ? "bg-red-100 text-red-800"
    : item.status === "active" ? "bg-brand-100 text-brand-700" : "bg-amber-50 text-amber-800";
  return <span className={`inline-block rounded-full px-3 py-0.5 text-xs font-semibold ${color}`}>{label}</span>;
}

export function Thumb({ url, category, name }: { url?: string; category: Category; name: string }) {
  const Icon = ICON[category];
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt={name} className="h-14 w-14 shrink-0 rounded-xl object-cover" />
    : <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-brand-700"><Icon size={26} /></div>;
}

/** Tanggal akad yang berlaku; sebelum dana cair, tanggal pengajuan. */
const rowDate = (f: MyFinancing) => ["active", "due", "redeemed", "closed"].includes(f.status) ? f.start_date : f.created_at.slice(0, 10);

export function FinancingRow({ item, photo }: { item: MyFinancing; photo?: string }) {
  return (
    <Link href={`/nasabah/transaksi/${item.id}`} className="flex items-center gap-3 py-3">
      <Thumb url={photo} category={item.category} name={item.collateral_name} />
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 break-words font-semibold leading-snug">Gadai {item.collateral_name}</div>
        <div className="truncate text-xs text-slate-500">No. {item.pledge_number}</div>
        <div className="mt-1"><StatusChip item={item} /></div>
      </div>
      <div className="shrink-0 text-right"><div className="text-xs text-slate-500">{tanggalSaja(rowDate(item))}</div><div className="mt-1 font-bold text-brand-900">{rupiah(item.principal_amount)}</div></div>
    </Link>
  );
}
