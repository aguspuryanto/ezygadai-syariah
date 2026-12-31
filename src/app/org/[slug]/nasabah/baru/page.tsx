import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import { CustomerFields } from "@/components/fields";
import { createCustomer } from "@/app/org/operations";
import { getOrg } from "@/lib/org";
import { canEditCustomer } from "@/lib/roles";

export default async function NewCustomerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { org, role } = await getOrg((await params).slug);
  if (!canEditCustomer(role)) notFound();
  return (
    <>
      <h1 className="text-2xl font-bold">Daftarkan nasabah</h1>
      <div className="card mt-5 p-5">
        <ActionForm action={createCustomer} submit="Simpan nasabah">
          <input type="hidden" name="org_id" value={org.id} /><input type="hidden" name="slug" value={org.slug} />
          <CustomerFields />
        </ActionForm>
      </div>
    </>
  );
}
