import Link from "next/link";
import PrintButton from "@/components/print-button";
import { CATEGORY_LABEL, rupiah, tanggal, tanggalSaja } from "@/lib/domain";
import { getOrg } from "@/lib/org";
import { kindLabel, parsePeriod, presets, type MonthRow, type PortfolioRow, type Transaction } from "@/lib/report";

const LIMIT = 100;
const bulan = (month: string) => new Date(`${month}T00:00:00Z`).toLocaleDateString("id-ID", { timeZone: "UTC", month: "long", year: "numeric" });
const number = "px-4 py-3 text-right whitespace-nowrap";

export default async function ReportPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ dari?: string; sampai?: string }> }) {
  const { supabase, org } = await getOrg((await params).slug);
  const { dari, sampai } = await searchParams;
  const parsed = parsePeriod(dari, sampai);
  const period = parsed ?? presets()[0];
  const base = `/org/${org.slug}/laporan`;

  const [monthly, portfolio, latest] = await Promise.all([
    supabase.rpc("monthly_report", { org_id: org.id, from_date: period.from, to_date: period.to }),
    supabase.rpc("portfolio_report", { org_id: org.id }),
    supabase.from("transaction_list").select("*").eq("organization_id", org.id).gte("occurred_on", period.from).lte("occurred_on", period.to)
      .order("occurred_at", { ascending: false }).order("id", { ascending: false }).limit(LIMIT),
  ]);
  if (monthly.error || portfolio.error || latest.error) throw new Error("Gagal memuat laporan.");
  const months = monthly.data as MonthRow[], positions = portfolio.data as PortfolioRow[], transactions = latest.data as Transaction[];
  const sum = <T,>(rows: T[], pick: (row: T) => number) => rows.reduce((total, row) => total + pick(row), 0);
  const total = {
    disbursed_count: sum(months, (m) => m.disbursed_count), disbursed: sum(months, (m) => m.disbursed), settled_count: sum(months, (m) => m.settled_count),
    extended_count: sum(months, (m) => m.extended_count), principal_in: sum(months, (m) => m.principal_in), ujrah_in: sum(months, (m) => m.ujrah_in),
  };
  const cards: [string, string, string][] = [
    ["Dana dicairkan", rupiah(total.disbursed), `${total.disbursed_count} gadai baru`],
    ["Pokok diterima", rupiah(total.principal_in), `${total.settled_count} pelunasan, ${total.extended_count} perpanjangan`],
    ["Ujrah diterima", rupiah(total.ujrah_in), "Dari pelunasan dan perpanjangan"],
  ];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Laporan</h1><p className="mt-1 text-sm text-slate-500">{org.name} · {tanggalSaja(period.from)} – {tanggalSaja(period.to)}</p></div>
        <div className="flex gap-2 print:hidden"><a className="btn-secondary flex items-center" href={`${base}/unduh?dari=${period.from}&sampai=${period.to}`}>Unduh CSV</a><PrintButton /></div>
      </div>

      <section className="card mt-5 p-5 print:hidden">
        <div className="mb-4 flex flex-wrap gap-2">
          {presets().map((p) => (
            <Link key={p.label} href={`${base}?dari=${p.from}&sampai=${p.to}`} aria-current={p.from === period.from && p.to === period.to ? "page" : undefined}
              className="rounded-full border border-slate-300 px-4 py-1.5 text-sm aria-[current]:border-brand-600 aria-[current]:bg-brand-50 aria-[current]:font-semibold aria-[current]:text-brand-700">{p.label}</Link>
          ))}
        </div>
        <form className="flex flex-wrap items-end gap-3">
          <label className="label">Dari<input className="input" type="date" name="dari" defaultValue={period.from} required /></label>
          <label className="label">Sampai<input className="input" type="date" name="sampai" defaultValue={period.to} required /></label>
          <button className="btn-primary">Tampilkan</button>
        </form>
        {!parsed && <p role="alert" className="mt-3 text-sm text-red-700">Periode tidak valid. Tanggal awal harus sebelum tanggal akhir. Yang tampil adalah bulan ini.</p>}
      </section>

      <div className="mt-5 grid gap-4 md:grid-cols-3">
        {cards.map(([label, value, note]) => <div key={label} className="card p-5"><div className="text-sm text-slate-500">{label}</div><div className="mt-2 text-xl font-bold">{value}</div><div className="mt-1 text-xs text-slate-500">{note}</div></div>)}
      </div>

      <section className="card mt-5 overflow-x-auto">
        <h2 className="p-5 pb-3 font-bold">Rekap per bulan</h2>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-3 text-left">Bulan</th><th className={number}>Gadai cair</th><th className={number}>Dana dicairkan</th><th className={number}>Pelunasan</th><th className={number}>Perpanjangan</th><th className={number}>Pokok diterima</th><th className={number}>Ujrah diterima</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {months.map((m) => <tr key={m.month}><td className="whitespace-nowrap px-4 py-3">{bulan(m.month)}</td><td className={number}>{m.disbursed_count}</td><td className={number}>{rupiah(m.disbursed)}</td><td className={number}>{m.settled_count}</td><td className={number}>{m.extended_count}</td><td className={number}>{rupiah(m.principal_in)}</td><td className={number}>{rupiah(m.ujrah_in)}</td></tr>)}
          </tbody>
          {months.length > 1 && <tfoot className="border-t border-slate-300 font-bold"><tr><td className="px-4 py-3">Total</td><td className={number}>{total.disbursed_count}</td><td className={number}>{rupiah(total.disbursed)}</td><td className={number}>{total.settled_count}</td><td className={number}>{total.extended_count}</td><td className={number}>{rupiah(total.principal_in)}</td><td className={number}>{rupiah(total.ujrah_in)}</td></tr></tfoot>}
        </table>
      </section>

      <section className="card mt-5 overflow-x-auto">
        <h2 className="px-5 pt-5 font-bold">Pinjaman berjalan saat ini</h2>
        <p className="px-5 pb-3 text-sm text-slate-500">Posisi hari ini, tidak mengikuti periode di atas.</p>
        {!positions.length ? <p className="px-5 pb-5 text-sm">Tidak ada pinjaman berjalan.</p> : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-3 text-left">Kategori</th><th className={number}>Akad</th><th className={number}>Sisa pokok</th><th className={number}>Lewat jatuh tempo</th><th className={number}>Sisa pokok lewat</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{positions.map((p) => <tr key={p.category}><td className="px-4 py-3">{CATEGORY_LABEL[p.category]}</td><td className={number}>{p.active_count}</td><td className={number}>{rupiah(p.outstanding)}</td><td className={number}>{p.overdue_count}</td><td className={number}>{rupiah(p.overdue)}</td></tr>)}</tbody>
            <tfoot className="border-t border-slate-300 font-bold"><tr><td className="px-4 py-3">Total</td><td className={number}>{sum(positions, (p) => p.active_count)}</td><td className={number}>{rupiah(sum(positions, (p) => p.outstanding))}</td><td className={number}>{sum(positions, (p) => p.overdue_count)}</td><td className={number}>{rupiah(sum(positions, (p) => p.overdue))}</td></tr></tfoot>
          </table>
        )}
      </section>

      <section className="card mt-5 overflow-x-auto">
        <h2 className="p-5 pb-3 font-bold">Transaksi</h2>
        {!transactions.length ? <p className="px-5 pb-5 text-sm text-slate-500">Tidak ada transaksi pada periode ini.</p> : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-3 text-left">Waktu</th><th className="px-4 py-3 text-left">Transaksi</th><th className="px-4 py-3 text-left">Nasabah</th><th className={number}>Keluar</th><th className={number}>Pokok masuk</th><th className={number}>Ujrah masuk</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map((t) => (
                <tr key={t.id}>
                  <td className="whitespace-nowrap px-4 py-3">{tanggal(t.occurred_at)}</td>
                  <td className="px-4 py-3"><Link className="font-semibold text-brand-700" href={`/org/${org.slug}/pembiayaan/${t.pledge_id}`}>{kindLabel(t.kind)}</Link><div className="whitespace-nowrap text-xs text-slate-500">{t.receipt_number} · {t.pledge_number}</div></td>
                  <td className="px-4 py-3">{t.customer_name}<div className="text-xs text-slate-500">{t.collateral_name}</div></td>
                  <td className={number}>{t.disbursed ? rupiah(t.disbursed) : "–"}</td><td className={number}>{t.principal_in ? rupiah(t.principal_in) : "–"}</td><td className={number}>{t.ujrah_in ? rupiah(t.ujrah_in) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {transactions.length === LIMIT && <p className="p-5 text-xs text-slate-500">Hanya {LIMIT} transaksi terbaru yang tampil. Unduh CSV untuk daftar lengkap; rekap di atas sudah menghitung semuanya.</p>}
      </section>
    </>
  );
}
