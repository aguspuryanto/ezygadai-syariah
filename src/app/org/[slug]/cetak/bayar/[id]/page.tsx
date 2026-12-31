import { notFound } from "next/navigation";
import Receipt from "@/components/receipt";
import { PAYMENT_LABEL, isUuid, metode, rupiah, tanggal, tanggalSaja, type Financing } from "@/lib/domain";
import { getOrg } from "@/lib/org";

export default async function PrintPaymentPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { supabase, org } = await getOrg(slug);
  if (!isUuid(id)) notFound();
  const { data: paid, error } = await supabase.from("payments")
    .select("pledge_id,contract_id,receipt_number,payment_type,amount,principal_part,ujrah_part,method,reference,recorded_by_name,paid_at").eq("organization_id", org.id).eq("id", id).maybeSingle();
  if (error) throw new Error("Gagal memuat kuitansi.");
  if (!paid) notFound();
  const { data, error: financingError } = await supabase.from("financing_list").select("*").eq("id", paid.pledge_id).maybeSingle();
  if (financingError || !data) throw new Error("Gagal memuat kuitansi.");
  const item = data as Financing;
  const rows: [string, string][] = [
    ["Nomor kuitansi", paid.receipt_number], ["Nomor akad", item.pledge_number], ["Waktu", tanggal(paid.paid_at)],
    ["Nasabah", item.customer_name], ["Barang jaminan", item.collateral_name], ["Pembayaran", PAYMENT_LABEL[paid.payment_type] ?? paid.payment_type],
    ["Pokok", rupiah(paid.principal_part)], ["Ujrah", rupiah(paid.ujrah_part)], ["Total dibayar", rupiah(paid.amount)], ["Metode", metode(paid.method, paid.reference)],
  ];
  if (paid.payment_type === "extension" && paid.contract_id) {
    const { data: contract } = await supabase.from("contracts").select("principal_amount,due_date").eq("id", paid.contract_id).maybeSingle();
    if (!contract) throw new Error("Gagal memuat kuitansi.");
    rows.push(["Sisa pokok", rupiah(contract.principal_amount)], ["Jatuh tempo baru", tanggalSaja(contract.due_date)]);
  }
  return <Receipt org={org.name} title="KUITANSI PEMBAYARAN" rows={rows} left={["Petugas", paid.recorded_by_name ?? ""]} right={["Pembayar", item.customer_name]} />;
}
