import { Activity, ArrowDownLeft, ArrowUpRight, Bell, BriefcaseBusiness, CalendarClock, ChevronDown, CircleHelp, Coins, Gem, LayoutDashboard, Plus, Search, Settings, ShieldCheck, Users, Wallet } from "lucide-react";

const stats = [
  {label:"Total pembiayaan aktif",value:"Rp 348.500.000",note:"+8,2% dari bulan lalu",icon:Wallet},
  {label:"Nasabah terdaftar",value:"248",note:"+12 nasabah bulan ini",icon:Users},
  {label:"Barang jaminan aktif",value:"186",note:"Tersebar di 4 kategori",icon:Gem},
  {label:"Jatuh tempo 7 hari",value:"14",note:"Perlu ditindaklanjuti",icon:CalendarClock,warning:true},
];
const transactions = [
  ["EG-2026-00128","Siti Rahmawati","Emas 22K · 15,2 gr","Rp 8.500.000","Aktif"],
  ["EG-2026-00127","Budi Santoso","Sepeda motor · Honda","Rp 12.000.000","Aktif"],
  ["EG-2026-00126","Dewi Anggraini","Laptop · Lenovo","Rp 4.000.000","Menunggu"],
  ["EG-2026-00125","Rizky Pratama","Emas 24K · 8 gr","Rp 5.200.000","Jatuh tempo"],
];
function moneyCard({label,value,note,icon:Icon,warning}:{label:string;value:string;note:string;icon:any;warning?:boolean}) {
 return <div className="card p-5"><div className="flex items-center justify-between"><span className="text-sm text-slate-500">{label}</span><span className={`rounded-xl p-2 ${warning?"bg-amber-50 text-amber-700":"bg-brand-50 text-brand-700"}`}><Icon size={19}/></span></div><div className="mt-4 text-2xl font-bold tracking-tight">{value}</div><div className={`mt-2 text-xs ${warning?"text-amber-700":"text-slate-500"}`}>{note}</div></div>
}
export default function Home() {
 return <main className="min-h-screen md:flex">
  <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white p-5 md:flex md:flex-col">
   <div className="mb-9 flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white"><Gem size={22}/></div><div><div className="font-bold text-brand-900">EzyGadai</div><div className="text-xs text-slate-500">SYARIAH</div></div></div>
   <div className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-400">Menu utama</div>
   <nav className="space-y-1">
    <a className="sidebar-link active" href="#"><LayoutDashboard size={18}/> Dashboard</a>
    <a className="sidebar-link" href="#nasabah"><Users size={18}/> Nasabah</a>
    <a className="sidebar-link" href="#jaminan"><Gem size={18}/> Barang jaminan</a>
    <a className="sidebar-link" href="#transaksi"><BriefcaseBusiness size={18}/> Transaksi gadai</a>
    <a className="sidebar-link" href="#jatuh-tempo"><CalendarClock size={18}/> Jatuh tempo</a>
    <a className="sidebar-link" href="#pembayaran"><Coins size={18}/> Pembayaran</a>
    <a className="sidebar-link" href="#laporan"><Activity size={18}/> Laporan</a>
   </nav>
   <div className="mt-auto space-y-1"><a className="sidebar-link" href="#pengaturan"><Settings size={18}/> Pengaturan</a><a className="sidebar-link" href="#bantuan"><CircleHelp size={18}/> Pusat bantuan</a><div className="mt-4 rounded-2xl bg-brand-50 p-4"><div className="flex items-center gap-2 text-sm font-semibold text-brand-900"><ShieldCheck size={17}/> Data terlindungi</div><p className="mt-2 text-xs leading-5 text-brand-700">Akses berbasis peran dan pemisahan data tiap perusahaan.</p></div></div>
  </aside>
  <section className="min-w-0 flex-1">
   <header className="flex h-[76px] items-center justify-between border-b border-slate-200 bg-white px-5 md:px-9">
    <div><div className="text-xs text-slate-400">Workspace / Overview</div><h1 className="mt-1 text-lg font-bold">Dashboard</h1></div>
    <div className="flex items-center gap-3"><button aria-label="Cari" className="rounded-xl border border-slate-200 p-2.5 text-slate-500"><Search size={18}/></button><button aria-label="Notifikasi" className="relative rounded-xl border border-slate-200 p-2.5 text-slate-500"><Bell size={18}/><span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber-500"/></button><div className="hidden items-center gap-2 border-l border-slate-200 pl-4 sm:flex"><div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-sm font-bold text-brand-700">AD</div><div><div className="text-sm font-semibold">Admin Demo</div><div className="text-xs text-slate-500">Administrator</div></div><ChevronDown size={15}/></div></div>
   </header>
   <div className="mx-auto max-w-7xl p-5 md:p-9">
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm text-slate-500">Selamat datang kembali 👋</p><h2 className="mt-1 text-2xl font-bold">Ringkasan usaha</h2><p className="mt-1 text-sm text-slate-500">Pantau aktivitas pergadaian Anda hari ini.</p></div><button className="flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"><Plus size={17}/> Buat transaksi</button></div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{stats.map((s)=><div key={s.label}>{moneyCard(s)}</div>)}</div>
    <div className="mt-7 grid gap-5 xl:grid-cols-[1.5fr_1fr]">
     <div className="card p-5"><div className="flex items-center justify-between"><div><h3 className="font-bold">Aktivitas pembiayaan</h3><p className="mt-1 text-xs text-slate-500">Ringkasan nominal pembiayaan · data ilustrasi</p></div><button className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600">6 bulan <ChevronDown className="ml-1 inline" size={13}/></button></div><div className="mt-7 flex h-44 items-end gap-3 border-b border-slate-100 px-2">{[38,52,45,70,58,86,67,94,76,100,82,90].map((v,i)=><div key={i} className="flex flex-1 flex-col items-center gap-2"><div className="w-full rounded-t-md bg-brand-500/80" style={{height:`${v}%`}}/><span className="text-[10px] text-slate-400">{["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"][i]}</span></div>)}</div></div>
     <div className="card p-5"><h3 className="font-bold">Perlu perhatian</h3><p className="mt-1 text-xs text-slate-500">Tugas operasional yang perlu ditinjau.</p><div className="mt-5 space-y-4"><div className="flex items-start gap-3"><div className="rounded-xl bg-amber-50 p-2 text-amber-700"><CalendarClock size={18}/></div><div className="flex-1"><div className="text-sm font-semibold">14 transaksi mendekati jatuh tempo</div><p className="mt-1 text-xs text-slate-500">Dalam 7 hari ke depan</p></div><ArrowUpRight size={16} className="text-slate-400"/></div><div className="flex items-start gap-3"><div className="rounded-xl bg-blue-50 p-2 text-blue-700"><ArrowDownLeft size={18}/></div><div className="flex-1"><div className="text-sm font-semibold">3 pembayaran perlu verifikasi</div><p className="mt-1 text-xs text-slate-500">Menunggu pemeriksaan kasir</p></div><ArrowUpRight size={16} className="text-slate-400"/></div><div className="flex items-start gap-3"><div className="rounded-xl bg-brand-50 p-2 text-brand-700"><Gem size={18}/></div><div className="flex-1"><div className="text-sm font-semibold">2 barang perlu pemeriksaan</div><p className="mt-1 text-xs text-slate-500">Pemeriksaan kondisi penyimpanan</p></div><ArrowUpRight size={16} className="text-slate-400"/></div></div></div>
    </div>
    <div className="card mt-7 overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 p-5"><div><h3 className="font-bold">Transaksi terbaru</h3><p className="mt-1 text-xs text-slate-500">Contoh tampilan daftar transaksi</p></div><button className="text-sm font-semibold text-brand-700">Lihat semua</button></div><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{["ID transaksi","Nasabah","Barang jaminan","Pembiayaan","Status"].map(x=><th key={x} className="px-5 py-3 font-semibold">{x}</th>)}</tr></thead><tbody>{transactions.map((r,i)=><tr key={r[0]} className="border-t border-slate-100"><td className="px-5 py-4 font-semibold text-brand-700">{r[0]}</td><td className="px-5 py-4 font-medium">{r[1]}</td><td className="px-5 py-4 text-slate-500">{r[2]}</td><td className="px-5 py-4 font-semibold">{r[3]}</td><td className="px-5 py-4"><span className={`rounded-full px-3 py-1 text-xs font-semibold ${r[4]==="Aktif"?"bg-brand-50 text-brand-700":r[4]==="Jatuh tempo"?"bg-amber-50 text-amber-700":"bg-slate-100 text-slate-600"}`}>{r[4]}</span></td></tr>)}</tbody></table></div></div>
    <p className="mt-6 text-center text-xs text-slate-400">EzyGadai Syariah · Tahap 1 MVP · Data dashboard masih berupa ilustrasi.</p>
   </div>
  </section>
 </main>;
}
