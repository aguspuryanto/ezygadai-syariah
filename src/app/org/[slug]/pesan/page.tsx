import Link from "next/link";
import { tanggal } from "@/lib/domain";
import { getOrg } from "@/lib/org";

type Thread = { id: string; customer_name: string; last_body: string; last_from_customer: boolean; last_at: string; unread: number };

export default async function InboxPage({ params }: { params: Promise<{ slug: string }> }) {
  const { supabase, org } = await getOrg((await params).slug);
  const { data, error } = await supabase.from("message_threads").select("*").eq("organization_id", org.id).order("last_at", { ascending: false }).limit(100);
  if (error) throw new Error("Gagal memuat pesan.");
  const threads = data as Thread[];
  return (
    <>
      <h1 className="text-2xl font-bold">Pesan nasabah</h1>
      <div className="card mt-5 divide-y divide-slate-100">
        {threads.map((t) => (
          <Link key={t.id} href={`/org/${org.slug}/pesan/${t.id}`} className="flex items-center justify-between gap-3 p-5 hover:bg-slate-50">
            <div className="min-w-0"><b>{t.customer_name}</b><div className="truncate text-sm text-slate-500">{!t.last_from_customer && "Petugas: "}{t.last_body}</div></div>
            <div className="shrink-0 text-right text-xs text-slate-500">{tanggal(t.last_at)}{t.unread > 0 && <div className="mt-1 font-bold text-amber-700">{t.unread} belum dibalas</div>}</div>
          </Link>
        ))}
        {!threads.length && <p className="p-5 text-sm text-slate-500">Belum ada pesan.</p>}
      </div>
    </>
  );
}
