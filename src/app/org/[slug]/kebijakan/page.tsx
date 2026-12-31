import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import UjrahForm, { type Ujrah } from "@/components/ujrah-form";
import { savePolicy } from "@/app/org/operations";
import { CATEGORIES, CATEGORY_LABEL, type Category } from "@/lib/domain";
import { getOrg } from "@/lib/org";
import { isManager } from "@/lib/roles";

type Policy = { category: Category; max_percent: number; max_tenor_days: number } & Ujrah;

export default async function PolicyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { supabase, org, role } = await getOrg((await params).slug);
  if (!isManager(role)) notFound();
  const { data, error } = await supabase.from("financing_policies").select("category,max_percent,max_tenor_days,ujrah_method,ujrah_rate,ujrah_period_days").eq("organization_id", org.id);
  if (error) throw new Error("Gagal memuat kebijakan.");
  const policies = data as Policy[];
  return (
    <>
      <h1 className="text-2xl font-bold">Kebijakan pembiayaan</h1>
      <p className="mt-1 text-sm text-slate-500">Kategori tanpa kebijakan tidak dapat dibiayai. Batas berlaku untuk pengajuan yang belum disetujui; ujrah berlaku untuk akad yang belum disiapkan. Ujrah tidak boleh dihitung dari jumlah pinjaman.</p>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {CATEGORIES.map((c) => {
          const p = policies.find((x) => x.category === c);
          return (
            <section key={c} className="card p-5">
              <h2 className="mb-3 font-bold">{CATEGORY_LABEL[c]}{!p && <span className="ml-2 text-xs font-semibold text-amber-700">Belum diatur</span>}</h2>
              <ActionForm action={savePolicy} submit="Simpan" buttonClass="btn-secondary">
                <input type="hidden" name="org_id" value={org.id} /><input type="hidden" name="category" value={c} />
                <div className="grid grid-cols-2 gap-3">
                  <label className="label">Maks. % taksiran<input className="input" name="percent" inputMode="decimal" defaultValue={p?.max_percent} required /></label>
                  <label className="label">Maks. hari<input className="input" name="tenor" type="number" min={1} max={3650} defaultValue={p?.max_tenor_days} required /></label>
                </div>
              </ActionForm>
              {p && <UjrahForm orgId={org.id} category={c} value={p} />}
            </section>
          );
        })}
      </div>
    </>
  );
}
