import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import { PageTitle, StatusChip } from "@/components/portal-ui";
import TransferForm from "@/components/transfer-form";
import { cancelPaymentProof, submitExtension } from "@/app/nasabah/actions";
import { customerRows, getFinancings, getProfiles, getProofs, getRequests, isRunning, type TransferOption } from "@/lib/customer";
import { PAYMENT_LABEL, daysUntil, rupiah, tanggal, tanggalSaja } from "@/lib/domain";

type Contract = { id: string; kind: string; contract_text: string; start_date: string; superseded_at: string | null; effective_at: string | null };
type Payment = { id: string; kind: string; receipt_number: string; amount: number; principal_part: number; ujrah_part: number; paid_at: string };

export default async function TransactionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [financings, requests, profiles, proofs] = await Promise.all([getFinancings(), getRequests(), getProfiles(), getProofs()]);
  const item = financings.find((f) => f.id === id);
  if (!item) notFound();
  const [contracts, payments, transfer] = await Promise.all([
    customerRows<Contract>("my_contracts", { target_pledge: id }), customerRows<Payment>("my_payments", { target_pledge: id }),
    customerRows<TransferOption>("my_transfer_options", { target_pledge: id }),
  ]);
  const running = isRunning(item);
  const pending = requests.find((r) => r.pledge_id === id && r.status === "open");
  const proof = proofs.find((p) => p.pledge_id === id);
  const portalOpen = profiles.find((p) => p.id === item.customer_id)?.portal_enabled;
  const left = daysUntil(item.due_date);
  return (
    <>
      <PageTitle back="/nasabah/transaksi">Detail transaksi</PageTitle>
      <div className="space-y-4 p-4">
        <section className="card p-5">
          <div className="flex items-start justify-between gap-2"><div><h2 className="font-bold">Gadai {item.collateral_name}</h2><p className="text-sm text-slate-500">No. {item.pledge_number} · {item.organization_name}</p></div><StatusChip item={item} /></div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-slate-500">Pinjaman</dt><dd className="font-bold">{rupiah(item.principal_amount)}</dd></div>
            <div><dt className="text-slate-500">Jangka waktu</dt><dd>{item.tenor_days ?? "–"} hari</dd></div>
            {running && <><div><dt className="text-slate-500">Jatuh tempo</dt><dd>{tanggalSaja(item.due_date)}</dd></div><div><dt className="text-slate-500">Ujrah sampai jatuh tempo</dt><dd>{rupiah(item.ujrah_amount)}</dd></div></>}
          </dl>
          {item.status === "draft" && item.approval_status === "approved" && <p className="mt-4 rounded-xl bg-brand-50 p-3 text-sm text-brand-900">Datang ke {item.organization_name} dengan KTP asli untuk akad dan pencairan.</p>}
          {item.status === "redeemed" && <p className="mt-4 rounded-xl bg-brand-50 p-3 text-sm text-brand-900">Barang siap diambil. Bawa KTP asli Anda.</p>}
        </section>

        {running && (
          <section className="card p-5">
            <h2 className="font-bold">Tagihan jika dilunasi hari ini</h2>
            {left < 0 && <p className="mt-2 text-sm text-red-700">Lewat jatuh tempo {-left} hari. Segera hubungi petugas.</p>}
            <dl className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between"><dt>Sisa pokok</dt><dd>{rupiah(item.outstanding_principal ?? 0)}</dd></div>
              <div className="flex justify-between"><dt>Ujrah terpakai</dt><dd>{rupiah(item.ujrah_due ?? 0)}</dd></div>
              <div className="flex justify-between border-t border-slate-100 pt-2 text-base font-bold"><dt>Total</dt><dd>{rupiah((item.outstanding_principal ?? 0) + (item.ujrah_due ?? 0))}</dd></div>
            </dl>
            <p className="mt-3 text-xs text-slate-500">Ujrah di akad: {rupiah(item.ujrah_amount)} ({item.ujrah_basis}). Yang ditagih hanya periode yang sudah dimulai. Pelunasan dapat dilakukan di {item.organization_name}{transfer.length > 0 && " atau lewat transfer di bawah"}.</p>
          </section>
        )}

        {running && (transfer.length > 0 || proof?.status === "open") && (
          <section id="transfer" className="card p-5">
            <h2 className="mb-3 font-bold">Lunasi lewat transfer</h2>
            {proof?.status === "open" ? (
              <>
                <p className="text-sm">Bukti transfer <b>{rupiah(proof.amount)}</b> tanggal {tanggalSaja(proof.paid_on)} sudah dikirim dan menunggu diperiksa petugas.</p>
                <ActionForm action={cancelPaymentProof} submit="Batalkan bukti ini" buttonClass="btn-secondary text-red-700" className="mt-3 space-y-2" confirm="Batalkan hanya jika bukti ini salah kirim. Lanjutkan?"><input type="hidden" name="id" value={proof.id} /></ActionForm>
              </>
            ) : (
              <>
                {proof?.status === "rejected" && <p className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Bukti sebelumnya ditolak: {proof.response}</p>}
                <TransferForm pledgeId={item.id} folder={`${item.organization_id}/${item.id}`} options={transfer} />
                <p className="mt-3 text-xs text-slate-500">Pinjaman menjadi lunas setelah petugas memastikan dana masuk. Pembayaran di sini hanya untuk pelunasan penuh; jika jumlah transfer Anda berbeda, hubungi petugas.</p>
              </>
            )}
          </section>
        )}

        {running && (
          <section id="perpanjang" className="card p-5">
            <h2 className="mb-3 font-bold">Perpanjangan</h2>
            {pending ? <p className="text-sm">Pengajuan perpanjangan {pending.tenor_days} hari menunggu petugas. <Link className="font-semibold text-brand-700" href={`/nasabah/pengajuan/${pending.id}`}>Lihat</Link></p>
              : !portalOpen ? <p className="text-sm text-slate-500">Pengajuan online sedang tidak tersedia. Hubungi petugas.</p> : (
                <ActionForm action={submitExtension} submit="Ajukan perpanjangan">
                  <input type="hidden" name="id" value={item.id} />
                  <p className="text-sm text-slate-500">Perpanjangan berlaku setelah Anda datang untuk menandatangani akad baru dan membayar ujrah berjalan.</p>
                  <label className="label">Tambahan waktu (hari)<input className="input" name="tenor" type="number" min={1} max={3650} defaultValue={item.tenor_days ?? 30} required /></label>
                  <label className="label">Pengurangan pokok (Rp, boleh 0)<input className="input" name="reduction" inputMode="numeric" defaultValue="0" required /></label>
                  <label className="label">Catatan<input className="input" name="notes" maxLength={500} /></label>
                </ActionForm>
              )}
          </section>
        )}

        {payments.length > 0 && (
          <section className="card p-5">
            <h2 className="font-bold">Riwayat pembayaran</h2>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {payments.map((p) => (
                <li key={p.id} className="flex justify-between gap-3 py-3">
                  <div><b>{p.kind === "disbursement" ? "Dana dicairkan" : PAYMENT_LABEL[p.kind] ?? p.kind}</b><div className="text-slate-500">{tanggal(p.paid_at)}<br />{p.receipt_number}</div></div>
                  <div className="text-right"><b>{rupiah(p.amount)}</b>{p.kind !== "disbursement" && <div className="text-slate-500">pokok {rupiah(p.principal_part)}<br />ujrah {rupiah(p.ujrah_part)}</div>}</div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {contracts.map((c) => (
          <details key={c.id} className="card p-5"><summary className="cursor-pointer font-bold">{c.kind === "new" ? "Akad gadai" : "Akad perpanjangan"} {tanggalSaja(c.start_date)}<span className="font-normal text-slate-500">{c.superseded_at ? " (sudah digantikan)" : !c.effective_at ? " (belum berlaku)" : ""}</span></summary><div className="mt-4 whitespace-pre-wrap text-sm">{c.contract_text}</div></details>
        ))}
      </div>
    </>
  );
}
