import Link from "next/link";
import { MessageCircle, Phone } from "lucide-react";
import ActionForm from "@/components/action-form";
import MarkRead from "@/components/mark-read";
import MessageList, { type Message } from "@/components/message-list";
import { PageTitle } from "@/components/portal-ui";
import { sendMessage } from "@/app/nasabah/actions";
import { customerRows, requireProfiles } from "@/lib/customer";
import { whatsappLink } from "@/lib/domain";

export default async function HelpPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const profiles = await requireProfiles();
  const { id } = await searchParams;
  const current = profiles.find((p) => p.id === id) ?? profiles[0];
  const messages = await customerRows<Message>("my_messages", { target_customer: current.id });
  const whatsapp = whatsappLink(current.contact_phone, `Assalamu'alaikum, saya ${current.full_name} (nomor nasabah ${current.customer_code}). `);
  return (
    <>
      <PageTitle>Bantuan</PageTitle>
      <div className="space-y-4 p-4">
        {profiles.length > 1 && (
          <nav className="flex flex-wrap gap-2">{profiles.map((p) => <Link key={p.id} href={`/nasabah/bantuan?id=${p.id}`} className={`rounded-full px-4 py-2 text-sm font-semibold ${p.id === current.id ? "bg-brand-700 text-white" : "bg-white"}`}>{p.organization_name}{p.unread > 0 && ` (${p.unread})`}</Link>)}</nav>
        )}
        <section className="card p-5">
          <h2 className="font-bold">{current.organization_name}</h2>
          {current.contact_phone && <a href={`tel:${current.contact_phone}`} className="mt-2 inline-flex items-center gap-2 font-semibold text-brand-700"><Phone size={17} /> {current.contact_phone}</a>}
          {current.contact_hours && <p className="mt-1 text-sm text-slate-500">Jam layanan: {current.contact_hours}</p>}
          {whatsapp && <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="btn-primary mt-4 flex items-center justify-center gap-2"><MessageCircle size={18} /> Chat lewat WhatsApp</a>}
        </section>
        <section className="card p-5">
          <h2 className="mb-4 font-bold">Pesan</h2>
          <MessageList messages={messages} mine={(m) => m.from_customer} />
          <ActionForm key={current.id} action={sendMessage} submit="Kirim" reset className="mt-5 space-y-3">
            <input type="hidden" name="id" value={current.id} />
            <label className="label">Tulis pesan<textarea className="input" name="message" rows={3} maxLength={2000} required /></label>
          </ActionForm>
        </section>
      </div>
      {current.unread > 0 && <MarkRead customerId={current.id} />}
    </>
  );
}
