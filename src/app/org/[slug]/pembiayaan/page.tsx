import FinancingCard from "@/components/financing-card";
import type { Financing } from "@/lib/domain";
import { getOrg } from "@/lib/org";

const LIMIT = 50;

export default async function FinancingPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string | string[] }> }) {
  const { supabase, org, role, user } = await getOrg((await params).slug);
  const raw = (await searchParams).q;
  const q = (typeof raw === "string" ? raw : "").trim().slice(0, 100);
  const base = () => supabase.from("financing_list").select("*").eq("organization_id", org.id);
  const newest = (query: ReturnType<typeof base>) => query.order("created_at", { ascending: false }).limit(LIMIT);

  let sections: [string, Financing[], string][];
  if (q) {
    // Nomor transaksi mengandung angka; nama nasabah tidak.
    const { data, error } = await newest(base().ilike(/\d/.test(q) ? "pledge_number" : "customer_name", `%${q.replace(/[\\%_*]/g, "\\$&")}%`));
    if (error) throw new Error("Gagal memuat pembiayaan.");
    sections = [["Hasil pencarian", data as Financing[], "Tidak ada pembiayaan yang cocok."]];
  } else {
    const [pending, approved, active, redeemed, recent] = await Promise.all([
      base().eq("status", "draft").eq("approval_status", "pending").order("created_at", { ascending: true }).limit(LIMIT),
      base().eq("status", "draft").eq("approval_status", "approved").order("created_at", { ascending: true }).limit(LIMIT),
      base().eq("status", "active").order("due_date", { ascending: true }).limit(LIMIT),
      base().eq("status", "redeemed").order("created_at", { ascending: true }).limit(LIMIT),
      newest(base()),
    ]);
    if ([pending, approved, active, redeemed, recent].some((r) => r.error)) throw new Error("Gagal memuat pembiayaan.");
    sections = [
      ["Menunggu persetujuan", pending.data as Financing[], "Tidak ada pengajuan yang menunggu."],
      ["Menunggu akad dan pencairan", approved.data as Financing[], ""],
      ["Berjalan, jatuh tempo terdekat", active.data as Financing[], ""],
      ["Lunas, barang belum diambil", redeemed.data as Financing[], ""],
      ["Selesai atau dibatalkan", (recent.data as Financing[]).filter((f) => f.status === "closed" || f.status === "cancelled"), ""],
    ];
  }
  return (
    <>
      <h1 className="text-2xl font-bold">Pembiayaan</h1>
      <form className="mt-5 flex gap-2"><input className="input !mt-0" name="q" defaultValue={q} aria-label="Cari pembiayaan" placeholder="Cari nomor transaksi atau nama nasabah" /><button className="btn-secondary">Cari</button></form>
      {sections.map(([title, list, empty]) => (list.length > 0 || empty) && (
        <section key={title} className="mt-7">
          <h2 className="mb-3 font-bold">{title}</h2>
          <div className="space-y-4">
            {list.map((f) => <FinancingCard key={f.id} item={f} slug={org.slug} role={role} userId={user.id} />)}
            {!list.length && <p className="text-sm text-slate-500">{empty}</p>}
          </div>
          {list.length === LIMIT && <p className="mt-3 text-xs text-slate-500">Hanya {LIMIT} yang ditampilkan. Gunakan pencarian untuk menemukan yang lain.</p>}
        </section>
      ))}
    </>
  );
}
