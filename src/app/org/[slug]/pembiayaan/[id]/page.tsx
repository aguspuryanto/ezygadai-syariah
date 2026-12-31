import Link from "next/link";
import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import { ContractSigning, ContractSummary, type Contract } from "@/components/contract-signing";
import FinancingCard from "@/components/financing-card";
import RequestNotice, { type OnlineRequest } from "@/components/request-notice";
import PayFields from "@/components/pay-fields";
import PaymentProofs, { type PaymentProof } from "@/components/payment-proof";
import { cancelExtension, completeExtension, disburse, prepareContract, prepareExtension, returnCollateral, settle } from "@/app/org/operations";
import { PAYMENT_LABEL, isOverdue, isUuid, rupiah, tanggal, tanggalSaja, todayJakarta, type Financing } from "@/lib/domain";
import { getOrg } from "@/lib/org";
import { canDisburse, canEditCustomer } from "@/lib/roles";

type Disbursement = { id: string; receipt_number: string; amount: number; method: string; disbursed_by_name: string; disbursed_at: string };
type Payment = { id: string; receipt_number: string; payment_type: string; amount: number; principal_part: number; ujrah_part: number; paid_at: string };
type Return = { id: string; handover_number: string; receiver_name: string; returned_at: string };
type Quote = { outstanding_principal: number; ujrah_due: number; total: number; days_used: number };

const Expired = () => <p className="my-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Tanggal akad sudah lewat. Siapkan ulang akad dan tanda tangani kembali.</p>;

export default async function FinancingDetailPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { supabase, org, role, user } = await getOrg(slug);
  if (!isUuid(id)) notFound();
  const own = (table: string, columns: string) => supabase.from(table).select(columns).eq("organization_id", org.id).eq("pledge_id", id);
  const [financingResult, contractResult, disbursementResult, paymentResult, returnResult, quoteResult, policyResult, requestResult, proofResult] = await Promise.all([
    supabase.from("financing_list").select("*").eq("organization_id", org.id).eq("id", id).maybeSingle(),
    own("contracts", "id,kind,contract_text,principal_amount,principal_reduction,ujrah_settled,ujrah_amount,ujrah_basis,start_date,due_date,prepared_by_name,prepared_at,signed_at,voided_at,effective_at,superseded_at").order("prepared_at", { ascending: false }),
    own("disbursements", "id,receipt_number,amount,method,disbursed_by_name,disbursed_at").maybeSingle(),
    own("payments", "id,receipt_number,payment_type,amount,principal_part,ujrah_part,paid_at").order("paid_at", { ascending: true }),
    own("collateral_returns", "id,handover_number,receiver_name,returned_at").maybeSingle(),
    supabase.rpc("financing_quote", { target_pledge: id }),
    supabase.from("financing_policies").select("category,max_tenor_days").eq("organization_id", org.id),
    supabase.from("request_list").select("*").eq("pledge_id", id).eq("status", "open").maybeSingle(),
    own("payment_proof_list", "*").order("created_at", { ascending: false }),
  ]);
  if ([financingResult, contractResult, disbursementResult, paymentResult, returnResult, quoteResult, policyResult, requestResult, proofResult].some((r) => r.error)) throw new Error("Gagal memuat pembiayaan.");
  if (!financingResult.data) notFound();
  const item = financingResult.data as Financing;
  const contracts = ((contractResult.data ?? []) as unknown as Contract[]).filter((c) => !c.voided_at);
  const first = contracts.find((c) => c.kind === "new");
  const pendingExtension = contracts.find((c) => c.kind === "extension" && !c.effective_at);
  const extensions = contracts.filter((c) => c.kind === "extension" && c.effective_at);
  const paid = disbursementResult.data as unknown as Disbursement | null;
  const payments = (paymentResult.data ?? []) as unknown as Payment[];
  const returned = returnResult.data as unknown as Return | null;
  const quote = (quoteResult.data as Quote[] | null)?.[0];
  const maxTenor = policyResult.data?.find((p) => p.category === item.category)?.max_tenor_days as number | undefined;

  const request = requestResult.data as OnlineRequest | null;
  const cashier = canDisburse(role);
  const proofs = (proofResult.data ?? []) as unknown as PaymentProof[];
  const waiting = proofs.some((p) => p.status === "open");
  const ready = item.status === "draft" && item.approval_status === "approved";
  const today = todayJakarta();
  const expired = Boolean(first && ready && first.start_date !== today);
  const extensionExpired = Boolean(pendingExtension && pendingExtension.start_date !== today);
  const pledgeId = <input type="hidden" name="id" value={item.id} />;

  const prepareForm = (label: string, confirm?: string) => (
    <ActionForm action={prepareContract} submit={label} buttonClass={first ? "btn-secondary" : "btn-primary"} confirm={confirm}>{pledgeId}</ActionForm>
  );

  return (
    <>
      <h1 className="mb-5 text-2xl font-bold">Akad dan pembayaran</h1>
      <FinancingCard item={item} slug={org.slug} role={role} userId={user.id} />

      {request && <RequestNotice request={request} editable={canEditCustomer(role)} />}
      <PaymentProofs proofs={proofs} editable={cashier} />

      {quote && (
        <section className="card mt-5 p-5">
          <h2 className="mb-3 font-bold">Tagihan jika dilunasi hari ini</h2>
          {isOverdue(item) && <p className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Lewat jatuh tempo sejak {tanggalSaja(item.due_date)}. Tidak ada denda atau tambahan ujrah.</p>}
          <dl className="mb-4 grid gap-3 text-sm md:grid-cols-3">
            <div><dt className="text-slate-500">Sisa pokok</dt><dd>{rupiah(quote.outstanding_principal)}</dd></div>
            <div><dt className="text-slate-500">Ujrah terpakai ({quote.days_used} hari)</dt><dd>{rupiah(quote.ujrah_due)}</dd></div>
            <div><dt className="text-slate-500">Total</dt><dd className="text-lg font-bold">{rupiah(quote.total)}</dd></div>
          </dl>
          {cashier && waiting && <p className="text-sm text-slate-500">Periksa bukti transfer di atas lebih dulu.</p>}
          {cashier && !waiting && (
            <ActionForm action={settle} submit={`Terima pelunasan ${rupiah(quote.total)}`} confirm={`Pembayaran ${rupiah(quote.total)} sudah diterima? Pencatatan ini tidak dapat dibatalkan.`}>
              {pledgeId}<input type="hidden" name="expected" value={quote.total} /><PayFields />
            </ActionForm>
          )}
        </section>
      )}

      {quote && (cashier || pendingExtension) && (
        <section className="card mt-5 p-5">
          <h2 className="mb-3 font-bold">Perpanjangan</h2>
          {!pendingExtension ? (
            <ActionForm action={prepareExtension} submit="Siapkan akad perpanjangan">
              {pledgeId}
              <p className="text-sm text-slate-500">Akad baru dimulai hari ini atas sisa pokok. Ujrah terpakai {rupiah(quote.ujrah_due)} dibayar saat perpanjangan.</p>
              <div className="grid gap-4 md:grid-cols-2">
                <label className="label">Jangka waktu baru (hari{maxTenor ? `, maks. ${maxTenor}` : ""})<input className="input" name="tenor" type="number" min={1} max={maxTenor} defaultValue={request?.tenor_days} required /></label>
                <label className="label">Pengurangan pokok (Rp, boleh 0)<input className="input" name="reduction" inputMode="numeric" defaultValue={request?.amount ?? 0} required /></label>
              </div>
            </ActionForm>
          ) : (
            <>
              <ContractSummary contract={pendingExtension} slug={org.slug} />
              {extensionExpired && <Expired />}
              <h3 className="mb-3 mt-5 text-sm font-bold">Tanda tangan kedua pihak</h3>
              <ContractSigning contract={pendingExtension} orgId={org.id} editable={cashier && !extensionExpired} />
              {cashier && !waiting && pendingExtension.signed_at && !extensionExpired && (() => {
                const total = pendingExtension.ujrah_settled + pendingExtension.principal_reduction;
                return (
                  <ActionForm action={completeExtension} submit={`Terima ${rupiah(total)} dan perpanjang`} className="mt-5 space-y-4" confirm={`Pembayaran ${rupiah(total)} sudah diterima? Akad perpanjangan langsung berlaku.`}>
                    {pledgeId}<input type="hidden" name="expected" value={total} />
                    <p className="text-sm">Ujrah {rupiah(pendingExtension.ujrah_settled)} + pengurangan pokok {rupiah(pendingExtension.principal_reduction)}.</p>
                    <PayFields />
                  </ActionForm>
                );
              })()}
              {cashier && <ActionForm action={cancelExtension} submit="Batalkan perpanjangan" buttonClass="btn-secondary" className="mt-5 space-y-2" confirm="Akad perpanjangan ini akan dibatalkan. Akad berjalan tetap berlaku. Lanjutkan?">{pledgeId}</ActionForm>}
            </>
          )}
        </section>
      )}

      {(item.status === "redeemed" || returned) && (
        <section className="card mt-5 p-5">
          <h2 className="mb-3 font-bold">Pengembalian barang</h2>
          {returned ? (
            <>
              <p className="mb-3 text-sm">Diserahkan kepada <b>{returned.receiver_name}</b> pada {tanggal(returned.returned_at)}. Nomor {returned.handover_number}.</p>
              <Link className="btn-secondary inline-block" href={`/org/${org.slug}/cetak/serah-terima/${returned.id}`}>Cetak berita acara</Link>
            </>
          ) : !cashier ? <p className="text-sm text-slate-500">Lunas. Menunggu barang diserahkan kepada nasabah.</p> : (
            <ActionForm action={returnCollateral} submit="Catat barang diserahkan" confirm="Barang sudah diserahkan dan identitas penerima sudah dicocokkan?">
              {pledgeId}
              <div className="grid gap-4 md:grid-cols-2">
                <label className="label">Penerima<select className="input" name="receiver" defaultValue="customer"><option value="customer">{item.customer_name} (nasabah)</option><option value="proxy">Penerima kuasa</option></select></label>
                <label className="label">Kondisi barang saat diserahkan<input className="input" name="condition" maxLength={500} required /></label>
              </div>
              <fieldset className="grid gap-4 rounded-xl border border-slate-200 p-4 md:grid-cols-3">
                <legend className="px-1 text-sm text-slate-500">Hanya untuk penerima kuasa</legend>
                <label className="label">Nama<input className="input" name="proxy_name" maxLength={120} /></label>
                <label className="label">NIK<input className="input" name="proxy_nik" inputMode="numeric" pattern="[0-9]{16}" title="16 digit angka" /></label>
                <label className="label">Nomor/tanggal surat kuasa<input className="input" name="letter" maxLength={200} /></label>
              </fieldset>
            </ActionForm>
          )}
        </section>
      )}

      {payments.length > 0 && (
        <section className="card mt-5 divide-y divide-slate-100">
          <h2 className="p-5 font-bold">Riwayat pembayaran</h2>
          {payments.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-5 text-sm">
              <div><b>{rupiah(p.amount)}</b> · {PAYMENT_LABEL[p.payment_type] ?? p.payment_type}<div className="text-slate-500">{p.receipt_number} · {tanggal(p.paid_at)} · pokok {rupiah(p.principal_part)}, ujrah {rupiah(p.ujrah_part)}</div></div>
              <Link className="btn-secondary" href={`/org/${org.slug}/cetak/bayar/${p.id}`}>Cetak kuitansi</Link>
            </div>
          ))}
        </section>
      )}

      {extensions.map((c) => (
        <section key={c.id} className="card mt-5 p-5">
          <h2 className="mb-3 font-bold">Akad perpanjangan {tanggalSaja(c.start_date)}{c.superseded_at && " (sudah digantikan)"}</h2>
          <ContractSummary contract={c} slug={org.slug} />
          <div className="mt-4"><ContractSigning contract={c} orgId={org.id} editable={false} /></div>
        </section>
      ))}

      <section className="card mt-5 p-5">
        <h2 className="mb-3 font-bold">1. Naskah akad</h2>
        {!first && !ready && <p className="text-sm text-slate-500">{item.status === "draft" ? "Akad dapat disiapkan setelah pembiayaan disetujui." : "Tidak ada akad yang berlaku."}</p>}
        {!first && ready && (cashier
          ? <><p className="mb-3 text-sm text-slate-500">Tanggal akad mengikuti hari ini. Tanda tangan dan pencairan harus selesai di hari yang sama.</p>{prepareForm("Siapkan akad")}</>
          : <p className="text-sm text-slate-500">Menunggu kasir atau admin menyiapkan akad.</p>)}
        {first && (
          <>
            <ContractSummary contract={first} slug={org.slug} />
            {expired && <Expired />}
            {cashier && ready && <div className="mt-3">{prepareForm("Siapkan ulang", first.signed_at ? "Akad yang sudah ditandatangani akan dibatalkan. Lanjutkan?" : "Naskah saat ini akan dibatalkan. Lanjutkan?")}</div>}
          </>
        )}
      </section>

      {first && (
        <section className="card mt-5 p-5">
          <h2 className="mb-3 font-bold">2. Tanda tangan kedua pihak</h2>
          <ContractSigning contract={first} orgId={org.id} editable={cashier && ready && !expired} />
        </section>
      )}

      {first && (
        <section className="card mt-5 p-5">
          <h2 className="mb-3 font-bold">3. Pencairan</h2>
          {paid ? (
            <>
              <p className="mb-3 text-sm"><b>{rupiah(paid.amount)}</b> dicairkan {tanggal(paid.disbursed_at)} oleh {paid.disbursed_by_name} ({paid.method === "cash" ? "tunai" : "transfer"}). Bukti {paid.receipt_number}.</p>
              <Link className="btn-secondary inline-block" href={`/org/${org.slug}/cetak/bukti/${paid.id}`}>Cetak bukti</Link>
            </>
          ) : !first.signed_at || expired ? <p className="text-sm text-slate-500">Menunggu akad yang berlaku dan sudah ditandatangani.</p>
            : !cashier || !ready ? <p className="text-sm text-slate-500">Menunggu kasir mencairkan dana.</p> : (
              <ActionForm action={disburse} submit={`Cairkan ${rupiah(item.principal_amount)}`} confirm={`Dana ${rupiah(item.principal_amount)} sudah diserahkan kepada ${item.customer_name}? Pencatatan ini tidak dapat dibatalkan.`}>
                {pledgeId}
                <p className="text-sm text-slate-500">Dana dicairkan utuh. Ujrah tidak dipotong dari pinjaman.</p>
                <PayFields />
              </ActionForm>
            )}
        </section>
      )}
    </>
  );
}
