import ActionForm from "@/components/action-form";
import { saveUjrah } from "@/app/org/operations";
import type { Category } from "@/lib/domain";

export type Ujrah = { ujrah_method: "flat" | "appraisal" | null; ujrah_rate: number | null; ujrah_period_days: number | null };

export default function UjrahForm({ orgId, category, value }: { orgId: string; category: Category; value: Ujrah }) {
  return (
    <div className="mt-5 border-t border-slate-100 pt-4">
      <h3 className="mb-3 text-sm font-bold">Ujrah pemeliharaan{!value.ujrah_method && <span className="ml-2 text-xs font-semibold text-amber-700">Belum diatur</span>}</h3>
      <ActionForm action={saveUjrah} submit="Simpan ujrah" buttonClass="btn-secondary">
        <input type="hidden" name="org_id" value={orgId} /><input type="hidden" name="category" value={category} />
        <label className="label">Dasar
          <select key={value.ujrah_method} className="input" name="method" defaultValue={value.ujrah_method ?? "flat"}>
            <option value="flat">Nominal tetap (Rp per periode)</option>
            <option value="appraisal">Persentase nilai taksiran (% per periode)</option>
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="label">Tarif<input className="input" name="rate" inputMode="decimal" defaultValue={value.ujrah_rate === null ? "" : String(value.ujrah_rate).replace(".", ",")} required /></label>
          <label className="label">Hari per periode<input className="input" name="period" type="number" min={1} max={3650} defaultValue={value.ujrah_period_days ?? ""} required /></label>
        </div>
      </ActionForm>
    </div>
  );
}
