import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import { publishTemplate } from "@/app/org/operations";
import { DRAFT_EXTENSION_TEMPLATE, DRAFT_TEMPLATE, EXTENSION_PLACEHOLDERS, PLACEHOLDERS } from "@/lib/contract";
import { tanggalSaja, todayJakarta } from "@/lib/domain";
import { getOrg } from "@/lib/org";
import { isManager } from "@/lib/roles";

export default async function TemplatePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ jenis?: string }> }) {
  const { supabase, org, role } = await getOrg((await params).slug);
  if (!isManager(role)) notFound();
  const kind = (await searchParams).jenis === "perpanjangan" ? "extension" : "new";
  const { data, error } = await supabase.from("contract_templates").select("version,body,reviewed_by,reviewed_on")
    .eq("organization_id", org.id).eq("kind", kind).order("version", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("Gagal memuat templat akad.");
  const placeholders = kind === "extension" ? [...PLACEHOLDERS, ...EXTENSION_PLACEHOLDERS] : PLACEHOLDERS;
  const tab = (active: boolean) => `sidebar-link ${active ? "active" : ""}`;
  return (
    <>
      <h1 className="text-2xl font-bold">Templat akad</h1>
      <nav className="mt-4 flex gap-2">
        <Link className={tab(kind === "new")} href={`/org/${org.slug}/akad`}>Akad baru</Link>
        <Link className={tab(kind === "extension")} href={`/org/${org.slug}/akad?jenis=perpanjangan`}>Perpanjangan</Link>
      </nav>
      {data
        ? <p className="mt-3 text-sm text-slate-500">Versi {data.version} berlaku, ditinjau oleh {data.reviewed_by} pada {tanggalSaja(data.reviewed_on)}. Akad yang sudah dibuat tidak ikut berubah.</p>
        : <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Teks di bawah hanya kerangka dan belum ditinjau. Lengkapi bersama ahli syariah dan penasihat hukum sebelum diterbitkan.</p>}
      <section className="card mt-5 p-5">
        <ActionForm key={`${kind}-${data?.version ?? 0}`} action={publishTemplate} submit="Terbitkan versi baru" confirm="Terbitkan? Akad berikutnya memakai versi ini.">
          <input type="hidden" name="org_id" value={org.id} /><input type="hidden" name="kind" value={kind} />
          <label className="label">Isi akad<textarea className="input font-mono text-sm" name="body" rows={28} defaultValue={data?.body ?? (kind === "new" ? DRAFT_TEMPLATE : DRAFT_EXTENSION_TEMPLATE)} maxLength={50000} required /></label>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="label">Ditinjau oleh (ahli syariah/DPS)<input className="input" name="reviewer" minLength={3} maxLength={150} required /></label>
            <label className="label">Tanggal tinjauan<input className="input" name="reviewed_on" type="date" max={todayJakarta()} required /></label>
          </div>
        </ActionForm>
      </section>
      <section className="card mt-5 p-5">
        <h2 className="mb-3 font-bold">Isian otomatis</h2>
        <ul className="grid gap-2 text-sm md:grid-cols-2">
          {placeholders.map((p) => <li key={p.key}><code className="rounded bg-slate-100 px-1.5 py-0.5">{`{{${p.key}}}`}</code> {p.label}{p.required && <b> (wajib)</b>}</li>)}
        </ul>
      </section>
    </>
  );
}
