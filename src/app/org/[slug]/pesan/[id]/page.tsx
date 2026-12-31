import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import MessageList, { type Message } from "@/components/message-list";
import { replyCustomer } from "@/app/org/operations";
import { isUuid } from "@/lib/domain";
import { getOrg } from "@/lib/org";
import { canEditCustomer } from "@/lib/roles";

export default async function ThreadPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { supabase, org, role } = await getOrg(slug);
  if (!isUuid(id)) notFound();
  const [customer, messages] = await Promise.all([
    supabase.from("customers").select("id,full_name").eq("organization_id", org.id).eq("id", id).maybeSingle(),
    supabase.from("customer_messages").select("id,from_customer,body,sender_name,created_at").eq("organization_id", org.id).eq("customer_id", id).order("created_at", { ascending: false }).limit(100),
  ]);
  if (customer.error || messages.error) throw new Error("Gagal memuat pesan.");
  if (!customer.data) notFound();
  return (
    <>
      <h1 className="text-2xl font-bold"><Link href={`/org/${org.slug}/nasabah/${id}`}>{customer.data.full_name}</Link></h1>
      <section className="card mt-5 p-5">
        <MessageList messages={(messages.data as Message[]).reverse()} mine={(m) => !m.from_customer} />
        {canEditCustomer(role) && (
          <ActionForm action={replyCustomer} submit="Balas" reset className="mt-5 space-y-3">
            <input type="hidden" name="id" value={id} />
            <label className="label">Balasan<textarea className="input" name="message" rows={3} maxLength={2000} required /></label>
          </ActionForm>
        )}
      </section>
    </>
  );
}
