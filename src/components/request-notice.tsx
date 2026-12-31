import ActionForm from "@/components/action-form";
import { rejectRequest } from "@/app/org/operations";
import { rupiah, tanggal } from "@/lib/domain";

export type OnlineRequest = {
  id: string; customer_id: string; kind: "pledge" | "extension"; collateral_id: string | null; pledge_id: string | null; amount: number; tenor_days: number;
  notes: string | null; created_at: string; customer_name: string; collateral_name: string; pledge_number: string | null; identity_verified_at: string | null;
};

export default function RequestNotice({ request, editable }: { request: OnlineRequest; editable: boolean }) {
  return (
    <section className="card mt-5 border-l-4 !border-l-amber-500 p-5">
      <h2 className="font-bold">Pengajuan online {request.kind === "pledge" ? "gadai baru" : "perpanjangan"}</h2>
      <p className="mt-1 text-sm">{request.kind === "pledge" ? <>Nasabah menginginkan <b>{rupiah(request.amount)}</b></> : <>Pengurangan pokok <b>{rupiah(request.amount)}</b></>} selama <b>{request.tenor_days} hari</b>. Diajukan {tanggal(request.created_at)}.</p>
      {request.notes && <p className="mt-1 text-sm">Catatan: {request.notes}</p>}
      <p className="mt-2 text-xs text-slate-500">{request.kind === "pledge" ? "Selesai otomatis saat pembiayaan diajukan." : "Selesai otomatis saat perpanjangan berlaku."}</p>
      {editable && (
        <ActionForm action={rejectRequest} submit="Tolak" buttonClass="btn-secondary text-red-700" className="mt-3 flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={request.id} />
          <input className="input !mt-0 !w-72" name="reason" aria-label="Alasan penolakan" placeholder="Alasan (terlihat oleh nasabah)" maxLength={500} required />
        </ActionForm>
      )}
    </section>
  );
}
