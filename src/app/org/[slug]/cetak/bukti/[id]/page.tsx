import { notFound } from "next/navigation";
import Receipt from "@/components/receipt";
import { isUuid, metode, rupiah, tanggal, tanggalSaja, type Financing } from "@/lib/domain";
import { getOrg } from "@/lib/org";

export default async function PrintDisbursementPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { supabase, org } = await getOrg(slug);
  if (!isUuid(id)) notFound();
  const { data: paid, error } = await supabase.from("disbursements")
    .select("pledge_id,contract_id,receipt_number,amount,method,reference,disbursed_by_name,disbursed_at").eq("organization_id", org.id).eq("id", id).maybeSingle();
  if (error) throw new Error("Gagal memuat bukti.");
  if (!paid) notFound();
  // Ujrah dan jatuh tempo diambil dari akad saat pencairan, bukan dari akad perpanjangan.
  const [financing, contract] = await Promise.all([
    supabase.from("financing_list").select("*").eq("id", paid.pledge_id).maybeSingle(),
    supabase.from("contracts").select("ujrah_amount,ujrah_basis,due_date").eq("id", paid.contract_id).maybeSingle(),
  ]);
  if (!financing.data || !contract.data) throw new Error("Gagal memuat bukti.");
  const item = financing.data as Financing;
  return <Receipt org={org.name} title="BUKTI PENCAIRAN PEMBIAYAAN" left={["Petugas", paid.disbursed_by_name]} right={["Penerima", item.customer_name]} rows={[
    ["Nomor bukti", paid.receipt_number], ["Nomor akad", item.pledge_number], ["Waktu", tanggal(paid.disbursed_at)],
    ["Nasabah", item.customer_name], ["Barang jaminan", item.collateral_name], ["Dana dicairkan", rupiah(paid.amount)],
    ["Metode", metode(paid.method, paid.reference)],
    ["Ujrah", `${rupiah(contract.data.ujrah_amount)} (${contract.data.ujrah_basis})`], ["Jatuh tempo", tanggalSaja(contract.data.due_date)],
  ]} />;
}
