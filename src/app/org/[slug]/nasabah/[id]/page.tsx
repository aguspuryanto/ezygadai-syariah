import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import { CollateralFields, CustomerFields, type Customer } from "@/components/fields";
import { createCollateral, createPortalCode, revokePortal, updateCustomer, verifyCustomer } from "@/app/org/operations";
import { CATEGORY_LABEL, isUuid, rupiah, tanggal, type Category } from "@/lib/domain";
import { getOrg } from "@/lib/org";
import { canAppraise, canEditCustomer } from "@/lib/roles";

type Item = { id: string; name: string; category: Category; estimated_value: number };

export default async function CustomerPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { supabase, org, role } = await getOrg(slug);
  if (!isUuid(id)) notFound();
  const [customerResult, itemResult] = await Promise.all([
    supabase.from("customers").select("id,customer_code,full_name,nik,birth_date,phone,email,address,identity_verified_at,user_id").eq("organization_id", org.id).eq("id", id).maybeSingle(),
    supabase.from("collaterals").select("id,name,category,estimated_value").eq("organization_id", org.id).eq("customer_id", id).order("created_at", { ascending: false }),
  ]);
  if (customerResult.error || itemResult.error) throw new Error("Gagal memuat nasabah.");
  if (!customerResult.data) notFound();
  const customer = customerResult.data as Customer & { user_id: string | null };
  const items = itemResult.data as Item[];
  const editable = canEditCustomer(role);

  return (
    <>
      <p className="text-sm text-slate-500">{customer.customer_code}</p>
      <h1 className="text-2xl font-bold">{customer.full_name}</h1>

      <section className="card mt-5 p-5">
        {customer.identity_verified_at
          ? <p className="text-sm text-brand-700">Identitas diverifikasi {tanggal(customer.identity_verified_at)}.</p>
          : <><p className="mb-3 text-sm text-amber-700">Identitas belum diverifikasi. Pembiayaan belum dapat diajukan.</p>
              {editable && <ActionForm action={verifyCustomer} submit="Tandai sesuai KTP" buttonClass="btn-secondary" confirm="Data sudah dicocokkan dengan KTP asli?"><input type="hidden" name="id" value={customer.id} /></ActionForm>}</>}
      </section>

      <section className="card mt-5 p-5">
        <h2 className="mb-3 font-bold">Akses portal nasabah</h2>
        {customer.user_id ? (
          <><p className="mb-3 text-sm text-brand-700">Terhubung dengan akun nasabah.</p>
            {editable && <ActionForm action={revokePortal} submit="Cabut akses" buttonClass="btn-secondary text-red-700" confirm="Akun nasabah tidak akan bisa melihat data ini lagi. Lanjutkan?"><input type="hidden" name="id" value={customer.id} /></ActionForm>}</>
        ) : !customer.identity_verified_at ? <p className="text-sm text-slate-500">Tersedia setelah identitas diverifikasi.</p>
          : editable ? <ActionForm action={createPortalCode} submit="Buat kode aktivasi" buttonClass="btn-secondary"><input type="hidden" name="id" value={customer.id} /></ActionForm>
          : <p className="text-sm text-slate-500">Belum terhubung.</p>}
        <Link href={`/org/${org.slug}/pesan/${customer.id}`} className="mt-3 inline-block text-sm font-semibold text-brand-700">Pesan</Link>
      </section>

      <section className="card mt-5 p-5">
        <h2 className="mb-4 font-bold">Identitas dan kontak</h2>
        {editable ? (
          <ActionForm action={updateCustomer} submit="Simpan perubahan">
            <input type="hidden" name="id" value={customer.id} />
            <CustomerFields value={customer} />
            <p className="text-xs text-slate-500">Mengubah nama, NIK, atau tanggal lahir membatalkan verifikasi identitas.</p>
          </ActionForm>
        ) : (
          <dl className="grid gap-3 text-sm md:grid-cols-2">
            {[["NIK", customer.nik], ["Tanggal lahir", customer.birth_date], ["Telepon", customer.phone], ["Email", customer.email], ["Alamat", customer.address]].map(([k, v]) => (
              <div key={k}><dt className="text-slate-500">{k}</dt><dd>{v || "–"}</dd></div>
            ))}
          </dl>
        )}
      </section>

      <section className="card mt-5">
        <h2 className="p-5 font-bold">Barang jaminan</h2>
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {items.map((g) => (
            <Link key={g.id} href={`/org/${org.slug}/jaminan/${g.id}`} className="flex flex-wrap justify-between gap-2 p-5 hover:bg-slate-50">
              <span className="font-semibold">{g.name} <span className="font-normal text-slate-500">· {CATEGORY_LABEL[g.category]}</span></span>
              <span className="text-sm">{g.estimated_value > 0 ? rupiah(g.estimated_value) : "Belum ditaksir"}</span>
            </Link>
          ))}
          {!items.length && <p className="p-5 text-sm text-slate-500">Belum ada barang.</p>}
        </div>
      </section>

      {canAppraise(role) && (
        <section className="card mt-5 p-5">
          <h2 className="mb-4 font-bold">Tambah barang jaminan</h2>
          <ActionForm action={createCollateral} submit="Simpan dan lanjut ke foto">
            <input type="hidden" name="org_id" value={org.id} /><input type="hidden" name="slug" value={org.slug} /><input type="hidden" name="customer_id" value={customer.id} />
            <CollateralFields />
          </ActionForm>
        </section>
      )}
    </>
  );
}
