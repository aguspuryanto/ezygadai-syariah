import Link from "next/link";
import ActionForm from "@/components/action-form";
import { decideFinancing } from "@/app/org/operations";
import { CATEGORY_LABEL, financingLabel, rupiah, tanggal, tanggalSaja, type Financing } from "@/lib/domain";
import { isManager, type Role } from "@/lib/roles";

export default function FinancingCard({ item, slug, role, userId }: { item: Financing; slug: string; role: Role; userId: string }) {
  const open = item.status === "draft";
  const pending = open && item.approval_status === "pending";
  const manager = isManager(role);
  // Database juga menolak persetujuan oleh pengajunya sendiri.
  const canDecide = pending && manager && item.created_by !== userId;
  const canCancel = open && (manager || (pending && role === "appraiser" && item.created_by === userId));
  return (
    <article className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href={`/org/${slug}/jaminan/${item.collateral_id}`} className="font-bold text-brand-700">{item.pledge_number}</Link>
          <p className="text-sm text-slate-500">{item.customer_name} · {item.collateral_name} ({CATEGORY_LABEL[item.category]})</p>
        </div>
        <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">{financingLabel(item)}</span>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
        <div><dt className="text-slate-500">Pembiayaan</dt><dd className="font-bold">{rupiah(item.principal_amount)}</dd></div>
        <div><dt className="text-slate-500">Taksiran</dt><dd>{rupiah(item.appraisal_value)}</dd></div>
        <div><dt className="text-slate-500">Jangka waktu</dt><dd>{item.tenor_days ?? "–"} hari</dd></div>
        <div><dt className="text-slate-500">Diajukan</dt><dd>{tanggal(item.created_at)}</dd></div>
      </dl>
      {item.status !== "draft" && item.status !== "cancelled" && <p className="mt-3 text-sm">Ujrah {rupiah(item.ujrah_amount)} · jatuh tempo {tanggalSaja(item.due_date)}{item.outstanding_principal !== null && item.outstanding_principal !== item.principal_amount && ` · sisa pokok ${rupiah(item.outstanding_principal)}`}</p>}
      {(item.status !== "draft" || item.approval_status === "approved") && item.approval_status !== "rejected" && <Link href={`/org/${slug}/pembiayaan/${item.id}`} className="mt-3 inline-block text-sm font-semibold text-brand-700">Akad dan pembayaran</Link>}
      {item.notes && <p className="mt-3 text-sm">Catatan: {item.notes}</p>}
      {item.decision_notes && <p className="mt-3 text-sm">Catatan keputusan: {item.decision_notes}</p>}
      {pending && manager && !canDecide && <p className="mt-3 text-sm text-amber-800">Anda yang mengajukan. Persetujuan harus dari pemilik atau admin lain.</p>}
      {(canCancel || canDecide) && (
        <div className="mt-4 flex flex-wrap items-start gap-3 border-t border-slate-100 pt-4">
          {canDecide && (
            <>
              <ActionForm action={decideFinancing} submit="Setujui" className="space-y-2" confirm={`Setujui ${item.pledge_number} sebesar ${rupiah(item.principal_amount)}?`}>
                <input type="hidden" name="id" value={item.id} /><input type="hidden" name="decision" value="approved" />
              </ActionForm>
              <ActionForm action={decideFinancing} submit="Tolak" buttonClass="btn-secondary text-red-700" className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={item.id} /><input type="hidden" name="decision" value="rejected" />
                <input className="input !mt-0 !w-56" name="reason" aria-label="Alasan penolakan" placeholder="Alasan penolakan" maxLength={500} required />
              </ActionForm>
            </>
          )}
          {canCancel && (
            <ActionForm action={decideFinancing} submit="Batalkan" buttonClass="btn-secondary" className="space-y-2" confirm={`Batalkan ${item.pledge_number}?`}>
              <input type="hidden" name="id" value={item.id} /><input type="hidden" name="decision" value="cancelled" />
            </ActionForm>
          )}
        </div>
      )}
    </article>
  );
}
