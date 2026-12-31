import { tanggal } from "@/lib/domain";

export type Message = { id: string; from_customer: boolean; body: string; sender_name: string; created_at: string };

export default function MessageList({ messages, mine }: { messages: Message[]; mine: (m: Message) => boolean }) {
  return (
    <ol className="space-y-3">
      {messages.map((m) => (
        <li key={m.id} className={`max-w-[85%] rounded-2xl p-3 text-sm ${mine(m) ? "ml-auto bg-brand-100" : "bg-slate-100"}`}>
          <p className="whitespace-pre-wrap break-words">{m.body}</p>
          <p className="mt-1 text-xs text-slate-500">{m.sender_name} · {tanggal(m.created_at)}</p>
        </li>
      ))}
      {!messages.length && <li className="text-sm text-slate-500">Belum ada pesan.</li>}
    </ol>
  );
}
