import Link from "next/link";
import { Bell, Calculator, CalendarClock, CalendarDays, ChevronRight, CirclePlus, Clock, FileText, HandCoins, Headset, History, Scale } from "lucide-react";
import { FinancingRow, Logo, Skyline } from "@/components/portal-ui";
import { firstPhotos, getFinancings, getNotices, getRequests, isRunning, requireProfiles } from "@/lib/customer";
import { daysUntil, rupiah, tanggalSaja } from "@/lib/domain";

const ACTIONS = [
  { href: "/nasabah/ajukan", label: "Ajukan Gadai Baru", icon: CirclePlus },
  { href: "/nasabah/transaksi", label: "Lihat Transaksi", icon: FileText },
  { href: "/nasabah/perpanjang", label: "Perpanjang Pinjaman", icon: CalendarDays },
  { href: "/nasabah/bantuan", label: "Hubungi Kami", icon: Headset },
];

export default async function PortalHome() {
  const [profiles, financings, notices, requests] = await Promise.all([requireProfiles(), getFinancings(), getNotices(), getRequests()]);
  const latest = financings.slice(0, 3);
  const photos = await firstPhotos(latest);
  const running = financings.filter(isRunning).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const next = running[0];
  const total = running.reduce((sum, f) => sum + (f.outstanding_principal ?? 0), 0);
  const left = next ? daysUntil(next.due_date) : 0;
  const span = next?.tenor_days ?? 1;
  const progress = Math.min(100, Math.max(0, Math.round(((span - left) / span) * 100)));
  const open = requests.filter((r) => r.status === "open").length;
  const initials = profiles[0].full_name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  return (
    <>
      <header className="relative overflow-hidden bg-gradient-to-b from-emerald-50 to-emerald-100 px-5 pb-16 pt-6">
        <Skyline className="absolute -right-10 top-8 w-72 text-brand-500/20" />
        <div className="relative flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Logo className="h-14 w-14 shrink-0 text-brand-700" />
            <div><div className="text-xl font-bold leading-tight text-brand-900">EzyGadai <span className="block text-base text-amber-700">Syariah</span></div><div className="text-xs italic text-brand-900">Amanah, Mudah, Sesuai Syariah</div></div>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/nasabah/notifikasi" aria-label={`Notifikasi, ${notices.length} baru`} className="relative p-2 text-brand-900">
              <Bell size={24} />
              {notices.length > 0 && <span className="absolute right-0 top-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">{notices.length}</span>}
            </Link>
            <Link href="/nasabah/pengaturan" aria-label="Profil" className="flex h-11 w-11 items-center justify-center rounded-full bg-white font-bold text-brand-700">{initials}</Link>
          </div>
        </div>
      </header>

      <div className="relative -mt-10 space-y-4 px-4">
        <section className="relative overflow-hidden rounded-3xl border-b-4 border-amber-400 bg-gradient-to-r from-brand-900 to-brand-600 p-5 text-white">
          <Skyline className="absolute -bottom-1 right-0 w-56 text-black/15" />
          <p className="relative text-sm">Assalamu’alaikum,</p>
          <p className="relative text-2xl font-bold">{profiles[0].full_name}</p>
          <p className="relative mt-1 text-sm text-emerald-100">Nasabah {profiles.map((p) => p.organization_name).join(", ")}</p>
        </section>

        <section className="card p-4 sm:p-5">
          {next ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-2.5"><HandCoins size={32} className="shrink-0 text-brand-600" /><div><h2 className="text-sm text-slate-600">Pinjaman Aktif Anda</h2><p className="whitespace-nowrap text-xl font-bold text-brand-900 sm:text-2xl">{rupiah(total)}</p></div></div>
                <div className="rounded-2xl bg-brand-100 px-3 py-2 text-right"><div className="flex items-center gap-1.5 text-xs text-slate-600"><CalendarClock size={15} /> Jatuh Tempo</div><div className="font-bold">{tanggalSaja(next.due_date)}</div></div>
              </div>
              <div role="progressbar" aria-label="Waktu berjalan" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="mt-4 h-1.5 rounded-full bg-slate-200"><div className={`h-full rounded-full ${left < 0 ? "bg-red-600" : "bg-brand-600"}`} style={{ width: `${progress}%` }} /></div>
              <div className="mt-3 flex items-center justify-between text-sm">
                <span className={`flex items-center gap-1.5 ${left < 0 ? "text-red-700" : "text-amber-700"}`}><Clock size={16} /> {left < 0 ? `Lewat ${-left} hari` : left === 0 ? "Jatuh tempo hari ini" : `Sisa Waktu: ${left} hari lagi`}</span>
                <Link href={running.length > 1 ? "/nasabah/transaksi" : `/nasabah/transaksi/${next.id}`} className="flex items-center font-semibold text-brand-700">Lihat Detail <ChevronRight size={17} /></Link>
              </div>
              {running.length > 1 && <p className="mt-2 text-xs text-slate-500">Dari {running.length} pinjaman. Jatuh tempo yang ditampilkan adalah yang terdekat.</p>}
            </>
          ) : <p className="text-sm text-slate-500">Anda tidak memiliki pinjaman aktif.</p>}
          {open > 0 && <Link href="/nasabah/transaksi" className="mt-3 block border-t border-slate-100 pt-3 text-sm font-semibold text-brand-700">{open} pengajuan menunggu petugas</Link>}
        </section>

        <nav aria-label="Aksi cepat" className="grid grid-cols-4 gap-2">
          {ACTIONS.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="flex flex-col items-center gap-2 rounded-2xl bg-brand-100 px-1 py-4 text-center text-xs font-medium text-brand-900"><Icon size={30} className="text-brand-700" />{label}</Link>
          ))}
        </nav>

        <Link href="/nasabah/simulasi" className="card flex items-center gap-3 p-4">
          <Calculator size={28} className="shrink-0 text-brand-600" />
          <div className="flex-1"><div className="font-bold">Simulasi pinjaman</div><div className="text-sm text-slate-500">Perkirakan pinjaman dan ujrah barang Anda</div></div>
          <ChevronRight size={18} className="text-brand-700" />
        </Link>

        <section className="card p-5">
          <div className="flex items-center justify-between"><h2 className="flex items-center gap-2 font-bold"><History size={22} className="text-brand-600" /> Riwayat Transaksi</h2><Link href="/nasabah/transaksi" className="flex items-center text-sm font-semibold text-brand-700">Lihat Semua <ChevronRight size={17} /></Link></div>
          <div className="mt-2 divide-y divide-slate-100">{latest.map((f) => <FinancingRow key={f.id} item={f} photo={photos[f.collateral_id]} />)}</div>
          {!latest.length && <p className="mt-3 text-sm text-slate-500">Belum ada transaksi.</p>}
        </section>

        <section className="flex items-center justify-between gap-4 rounded-3xl bg-gradient-to-r from-amber-50 to-amber-100 p-5">
          <div><h2 className="text-lg font-bold leading-snug text-brand-900">Gadai dengan Prinsip <span className="text-amber-700">Syariah</span> yang Amanah</h2><p className="mt-1 text-sm">Kenali akad dan biayanya.</p><Link href="/nasabah/info" className="mt-3 inline-flex items-center rounded-full bg-brand-700 px-4 py-2 text-sm font-semibold text-white">Pelajari Lebih Lanjut <ChevronRight size={16} /></Link></div>
          <Scale size={76} strokeWidth={1.3} className="shrink-0 text-amber-600" aria-hidden="true" />
        </section>
      </div>
    </>
  );
}
