import { headers } from "next/headers";
import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import { savePaymentAccount, savePortal } from "@/app/org/operations";
import { getOrg } from "@/lib/org";
import { isManager } from "@/lib/roles";

export default async function PortalSettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { supabase, org, role } = await getOrg((await params).slug);
  if (!isManager(role)) notFound();
  const { data, error } = await supabase.from("organizations").select("portal_enabled,contact_phone,contact_hours,bank_name,bank_account,bank_holder").eq("id", org.id).single();
  if (error) throw new Error("Gagal memuat pengaturan portal.");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const link = `${h.get("x-forwarded-proto") ?? "http"}://${host}/nasabah/gabung/${org.slug}`;
  return (
    <>
      <h1 className="text-2xl font-bold">Portal nasabah</h1>
      <section className="card mt-5 p-5">
        <ActionForm action={savePortal} submit="Simpan">
          <input type="hidden" name="org_id" value={org.id} />
          <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" name="enabled" defaultChecked={data.portal_enabled} className="h-5 w-5" /> Terima pendaftaran dan pengajuan online</label>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="label">Telepon layanan<input className="input" name="phone" type="tel" defaultValue={data.contact_phone ?? ""} /><span className="mt-1 block text-xs font-normal text-slate-500">Nomor ponsel (08…) juga menjadi tombol WhatsApp di portal nasabah.</span></label>
            <label className="label">Jam layanan<input className="input" name="hours" maxLength={150} defaultValue={data.contact_hours ?? ""} placeholder="Senin–Jumat 08.00–16.00" /></label>
          </div>
        </ActionForm>
      </section>
      <section className="card mt-5 p-5">
        <h2 className="font-bold">Rekening untuk pelunasan</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500">Ditampilkan kepada nasabah yang melunasi lewat transfer. Kosongkan semuanya untuk menutup pembayaran lewat transfer. Hanya pemilik yang dapat mengubahnya.</p>
        {role === "owner" ? (
          <ActionForm action={savePaymentAccount} submit="Simpan rekening" confirm="Nasabah akan mentransfer ke rekening yang Anda simpan. Isinya sudah benar?">
            <input type="hidden" name="org_id" value={org.id} />
            <div className="grid gap-4 md:grid-cols-3">
              <label className="label">Bank<input className="input" name="bank" maxLength={60} defaultValue={data.bank_name ?? ""} placeholder="BSI" /></label>
              <label className="label">Nomor rekening<input className="input" name="account" inputMode="numeric" maxLength={30} defaultValue={data.bank_account ?? ""} /></label>
              <label className="label">Nama pemilik rekening<input className="input" name="holder" maxLength={100} defaultValue={data.bank_holder ?? ""} /></label>
            </div>
          </ActionForm>
        ) : <p className="text-sm">{data.bank_account ? `${data.bank_name} ${data.bank_account} a.n. ${data.bank_holder}` : "Belum diatur."}</p>}
      </section>
      {data.portal_enabled && (
        <section className="card mt-5 p-5 text-sm">
          <h2 className="mb-2 font-bold">Tautan pendaftaran nasabah baru</h2>
          <code className="block select-all break-all rounded-xl bg-slate-100 p-3">{link}</code>
          <p className="mt-3 text-slate-500">Nasabah yang sudah terdaftar memakai kode aktivasi dari halaman datanya, bukan tautan ini.</p>
        </section>
      )}
    </>
  );
}
