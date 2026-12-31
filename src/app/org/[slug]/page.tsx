import { isoDate } from "@/lib/domain";
import { getOrg } from "@/lib/org";

export default async function OrgDashboard({ params }: { params: Promise<{ slug: string }> }) {
  const { supabase, org } = await getOrg((await params).slug);
  const count = (table: string) =>
    supabase.from(table).select("id", { count: "exact", head: true }).eq("organization_id", org.id);
  const now = new Date();
  const results = await Promise.all([
    count("customers"),
    count("collaterals"),
    count("pledges").eq("status", "draft").eq("approval_status", "pending"),
    count("pledges").eq("status", "active"),
    count("pledges").eq("status", "active").gte("due_date", isoDate(now)).lte("due_date", isoDate(new Date(now.getTime() + 7 * 864e5))),
    count("pledges").eq("status", "active").lt("due_date", isoDate(now)),
    count("pledges").eq("status", "redeemed"),
    count("customer_requests").eq("status", "open"),
    count("payment_proofs").eq("status", "open"),
    count("message_threads").gt("unread", 0),
  ]);
  if (results.some((r) => r.error)) throw new Error("Gagal memuat ringkasan.");
  const labels = ["Nasabah terdaftar", "Barang jaminan tercatat", "Menunggu persetujuan", "Akad aktif", "Jatuh tempo 7 hari", "Lewat jatuh tempo", "Barang siap diambil", "Pengajuan online", "Bukti transfer menunggu", "Pesan belum dibalas"];

  return (
    <>
      <h1 className="text-2xl font-bold">Ringkasan usaha</h1>
      <p className="mt-1 text-sm text-slate-500">Data {org.name} saat ini.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {labels.map((label, i) => (
          <div key={label} className="card p-5"><div className="text-sm text-slate-500">{label}</div><div className="mt-3 text-2xl font-bold">{(results[i].count ?? 0).toLocaleString("id-ID")}</div></div>
        ))}
      </div>
    </>
  );
}
