import Link from "next/link";
import { CATEGORY_LABEL, custodyLabel, rupiah, type Category } from "@/lib/domain";
import { getOrg } from "@/lib/org";

const LIMIT = 50;
type Item = { id: string; name: string; category: Category; estimated_value: number; customer_name: string; pledge_status: string | null };

export default async function CollateralsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { supabase, org } = await getOrg((await params).slug);
  const { data, error } = await supabase.from("collateral_list").select("id,name,category,estimated_value,customer_name,pledge_status")
    .eq("organization_id", org.id).order("created_at", { ascending: false }).limit(LIMIT);
  if (error) throw new Error("Gagal memuat barang jaminan.");
  const items = data as Item[];
  return (
    <>
      <h1 className="text-2xl font-bold">Barang jaminan</h1>
      <p className="mt-1 text-sm text-slate-500">Barang baru ditambahkan dari halaman nasabah.</p>
      <div className="card mt-5 divide-y divide-slate-100">
        {items.map((g) => (
          <Link key={g.id} href={`/org/${org.slug}/jaminan/${g.id}`} className="flex flex-wrap justify-between gap-2 p-5 hover:bg-slate-50">
            <div><div className="font-semibold">{g.name}</div><div className="text-sm text-slate-500">{g.customer_name} · {CATEGORY_LABEL[g.category]} · {custodyLabel(g.pledge_status)}</div></div>
            <span className="text-sm">{g.estimated_value > 0 ? rupiah(g.estimated_value) : "Belum ditaksir"}</span>
          </Link>
        ))}
        {!items.length && <p className="p-5 text-sm text-slate-500">Belum ada barang.</p>}
      </div>
      {items.length === LIMIT && <p className="mt-3 text-xs text-slate-500">Menampilkan {LIMIT} barang terbaru. Barang lain dapat dibuka dari halaman nasabahnya.</p>}
    </>
  );
}
