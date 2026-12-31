import Link from "next/link";
import { notFound } from "next/navigation";
import { ACTION_LABEL, AREA_LABEL, LINK_PATH, type Activity } from "@/lib/activity";
import { isUuid, tanggal } from "@/lib/domain";
import { getOrg } from "@/lib/org";
import { parsePeriod } from "@/lib/report";
import { ROLE_LABEL, isManager } from "@/lib/roles";

const LIMIT = 50;
type Search = { bagian?: string; pelaku?: string; dari?: string; sampai?: string; sebelum?: string };

export default async function ActivityPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Search> }) {
  const { supabase, org, role } = await getOrg((await params).slug);
  if (!isManager(role)) notFound();
  const { bagian, pelaku, dari, sampai, sebelum } = await searchParams;
  const area = typeof bagian === "string" && Object.hasOwn(AREA_LABEL, bagian) ? bagian : "";
  const actor = typeof pelaku === "string" && isUuid(pelaku) ? pelaku : "";
  const before = typeof sebelum === "string" && /^\d{1,15}$/.test(sebelum) ? sebelum : "";
  // Tanpa tanggal: semua waktu.
  const period = dari || sampai ? parsePeriod(dari, sampai) : null;
  const badPeriod = Boolean(dari || sampai) && !period;

  let query = supabase.from("activity_logs").select("id,actor_id,actor_name,actor_role,action,subject,link_kind,link_id,detail,created_at").eq("organization_id", org.id);
  if (area) query = query.eq("area", area);
  if (actor) query = query.eq("actor_id", actor);
  if (period) query = query.gte("created_at", `${period.from}T00:00:00+07:00`).lte("created_at", `${period.to}T23:59:59.999999+07:00`);
  if (before) query = query.lt("id", before);
  const [logs, actors] = await Promise.all([
    query.order("id", { ascending: false }).limit(LIMIT + 1),
    supabase.rpc("activity_actors", { org_id: org.id }),
  ]);
  if (logs.error || actors.error) throw new Error("Gagal memuat log aktivitas.");
  const rows = (logs.data as Activity[]).slice(0, LIMIT);
  const people = actors.data as { actor_id: string; actor_name: string }[];

  const base = `/org/${org.slug}/aktivitas`;
  const filters = { ...(area && { bagian: area }), ...(actor && { pelaku: actor }), ...(period && { dari: period.from, sampai: period.to }) };
  const href = (extra: Record<string, string> = {}) => {
    const search = new URLSearchParams({ ...filters, ...extra }).toString();
    return search ? `${base}?${search}` : base;
  };

  return (
    <>
      <h1 className="text-2xl font-bold">Log aktivitas</h1>
      <p className="mt-1 text-sm text-slate-500">Siapa melakukan apa dan kapan (WIB), yang terbaru lebih dulu. Catatan ini tidak dapat diubah atau dihapus dari aplikasi.</p>

      <section className="card mt-5 p-5">
        <form key={href()} className="flex flex-wrap items-end gap-3">
          <label className="label">Bagian<select className="input" name="bagian" defaultValue={area}><option value="">Semua</option>{Object.entries(AREA_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <label className="label">Pelaku<select className="input" name="pelaku" defaultValue={actor}><option value="">Semua</option>{people.map((p) => <option key={p.actor_id} value={p.actor_id}>{p.actor_name}</option>)}</select></label>
          <label className="label">Dari<input className="input" type="date" name="dari" defaultValue={period?.from} /></label>
          <label className="label">Sampai<input className="input" type="date" name="sampai" defaultValue={period?.to} /></label>
          <button className="btn-primary">Tampilkan</button>
          {Object.keys(filters).length > 0 && <Link className="btn-secondary" href={base}>Hapus saringan</Link>}
        </form>
        {badPeriod && <p role="alert" className="mt-3 text-sm text-red-700">Isi kedua tanggal, dengan tanggal awal sebelum tanggal akhir. Yang tampil adalah semua tanggal.</p>}
      </section>

      <div className="card mt-5 divide-y divide-slate-100">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 p-5">
            <div className="min-w-0 flex-1 basis-72 break-words">
              <b>{ACTION_LABEL[r.action] ?? r.action}</b> · {r.link_kind && r.link_id
                ? <Link className="text-brand-700" href={`/org/${org.slug}/${LINK_PATH[r.link_kind]}/${r.link_id}`}>{r.subject}</Link> : r.subject}
              {r.detail && <div className="text-sm text-slate-500">{r.detail}</div>}
            </div>
            <div className="text-sm sm:text-right">{r.actor_name}<span className="text-slate-500">{r.actor_role ? ` (${ROLE_LABEL[r.actor_role]})` : r.actor_id ? " (Nasabah)" : ""}</span><div className="text-slate-500">{tanggal(r.created_at)}</div></div>
          </div>
        ))}
        {!rows.length && <p className="p-5 text-sm text-slate-500">{before || Object.keys(filters).length ? "Tidak ada aktivitas yang cocok." : "Belum ada aktivitas tercatat."}</p>}
      </div>
      <div className="mt-4 flex gap-2">
        {before && <Link className="btn-secondary" href={href()}>Ke terbaru</Link>}
        {logs.data.length > LIMIT && <Link className="btn-secondary" href={href({ sebelum: String(rows[LIMIT - 1].id) })}>Lebih lama</Link>}
      </div>
    </>
  );
}
