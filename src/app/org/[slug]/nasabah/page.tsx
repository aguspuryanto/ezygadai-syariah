import Link from "next/link";
import { getOrg } from "@/lib/org";
import { canEditCustomer } from "@/lib/roles";

const LIMIT = 50;

export default async function CustomersPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string | string[] }> }) {
  const { supabase, org, role } = await getOrg((await params).slug);
  const raw = (await searchParams).q;
  const q = (typeof raw === "string" ? raw : "").trim().slice(0, 100);
  let query = supabase.from("customers").select("id,customer_code,full_name,phone,identity_verified_at").eq("organization_id", org.id);
  if (q) query = /^\d+$/.test(q) ? query.like("nik", `${q}%`) : query.ilike("full_name", `%${q.replace(/[\\%_*]/g, "\\$&")}%`);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(LIMIT);
  if (error) throw new Error("Gagal memuat nasabah.");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Nasabah</h1>
        {canEditCustomer(role) && <Link href={`/org/${org.slug}/nasabah/baru`} className="btn-primary">Daftarkan nasabah</Link>}
      </div>
      <form className="mt-5 flex gap-2"><input className="input !mt-0" name="q" defaultValue={q} aria-label="Cari nasabah" placeholder="Cari nama atau NIK" /><button className="btn-secondary">Cari</button></form>
      <div className="card mt-5 divide-y divide-slate-100">
        {data.map((c) => (
          <Link key={c.id} href={`/org/${org.slug}/nasabah/${c.id}`} className="flex flex-wrap items-center justify-between gap-2 p-5 hover:bg-slate-50">
            <div><div className="font-semibold">{c.full_name}</div><div className="text-sm text-slate-500">{c.customer_code} · {c.phone ?? "tanpa telepon"}</div></div>
            <span className={`text-xs font-semibold ${c.identity_verified_at ? "text-brand-700" : "text-amber-700"}`}>{c.identity_verified_at ? "Terverifikasi" : "Belum diverifikasi"}</span>
          </Link>
        ))}
        {!data.length && <p className="p-5 text-sm text-slate-500">{q ? "Tidak ada nasabah yang cocok." : "Belum ada nasabah."}</p>}
      </div>
      {data.length === LIMIT && <p className="mt-3 text-xs text-slate-500">Menampilkan {LIMIT} nasabah terbaru. Gunakan pencarian untuk menemukan yang lain.</p>}
    </>
  );
}
