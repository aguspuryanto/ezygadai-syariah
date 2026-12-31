"use client";
import { useState } from "react";
import { CATEGORY_LABEL, parseRupiah, rupiah, type Category } from "@/lib/domain";
import { MAX_VALUE, simulate, type Rate } from "@/lib/simulation";

export type OrgRate = Rate & { organization_id: string; organization_name: string; category: Category };

export default function Simulator({ rates }: { rates: OrgRate[] }) {
  const orgs = [...new Map(rates.map((r) => [r.organization_id, r.organization_name]))];
  const [org, setOrg] = useState(orgs[0][0]);
  const [category, setCategory] = useState<Category>(rates[0].category);
  const [valueText, setValue] = useState("");
  const [tenorText, setTenor] = useState("30");

  const options = rates.filter((r) => r.organization_id === org);
  const rate = options.find((r) => r.category === category) ?? options[0];
  const value = parseRupiah(valueText), tenor = Number(tenorText);
  const badValue = valueText.trim() !== "" && (value === null || value > MAX_VALUE);
  const badTenor = !Number.isInteger(tenor) || tenor < 1 || tenor > rate.max_tenor_days;
  const result = value && !badValue && !badTenor ? simulate(value, tenor, rate) : null;

  return (
    <>
      <section className="card space-y-4 p-5">
        {orgs.length > 1 && <label className="label">Perusahaan<select className="input" value={org} onChange={(e) => setOrg(e.target.value)}>{orgs.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
        <label className="label">Kategori<select className="input" value={rate.category} onChange={(e) => setCategory(e.target.value as Category)}>{options.map((r) => <option key={r.category} value={r.category}>{CATEGORY_LABEL[r.category]}</option>)}</select></label>
        <label className="label">Perkiraan nilai barang (Rp)<input className="input" inputMode="numeric" autoComplete="off" placeholder="8.000.000" value={valueText} onChange={(e) => setValue(e.target.value)} aria-invalid={badValue} /></label>
        {badValue && <p role="alert" className="text-sm text-red-700">{value === null ? "Tulis nominal tanpa desimal, misalnya 5000000 atau 5.000.000." : `Maksimal ${rupiah(MAX_VALUE)}.`}</p>}
        <label className="label">Jangka waktu (hari, maks. {rate.max_tenor_days})<input className="input" type="number" inputMode="numeric" min={1} max={rate.max_tenor_days} value={tenorText} onChange={(e) => setTenor(e.target.value)} aria-invalid={badTenor} /></label>
        {badTenor && <p role="alert" className="text-sm text-red-700">Jangka waktu harus 1–{rate.max_tenor_days} hari.</p>}
      </section>

      <section aria-live="polite" className="card p-5">
        <h2 className="font-bold">Perkiraan</h2>
        {!result ? <p className="mt-2 text-sm text-slate-500">Isi nilai barang dan jangka waktu untuk melihat hasilnya.</p> : (
          <>
            <p className="mt-3 text-sm text-slate-500">Pinjaman maksimal</p>
            <p className="text-2xl font-bold text-brand-900">{rupiah(result.loan)}</p>
            {result.ujrah ? (
              <>
                <dl className="mt-4 space-y-1 border-t border-slate-100 pt-3 text-sm">
                  <div className="flex justify-between gap-3"><dt>Ujrah per {result.ujrah.periodDays} hari</dt><dd>{rupiah(result.ujrah.perPeriod)}</dd></div>
                  <div className="flex justify-between gap-3 font-bold"><dt>Ujrah sampai jatuh tempo ({result.ujrah.periods} periode)</dt><dd className="whitespace-nowrap">{rupiah(result.ujrah.total)}</dd></div>
                </dl>
                <p className="mt-3 text-xs text-slate-500">Jika dilunasi lebih cepat, Anda hanya membayar periode yang sudah dimulai, minimal satu periode. {rate.ujrah_method === "flat" ? "Ujrah berupa nominal tetap" : "Ujrah dihitung dari nilai barang"}, bukan dari jumlah pinjaman.</p>
              </>
            ) : <p className="mt-3 text-sm text-slate-500">Tarif ujrah untuk kategori ini belum tersedia. Tanyakan kepada petugas.</p>}
          </>
        )}
      </section>
    </>
  );
}
