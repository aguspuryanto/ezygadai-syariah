import { notFound } from "next/navigation";
import Receipt from "@/components/receipt";
import { isUuid, tanggal, type Financing } from "@/lib/domain";
import { getOrg } from "@/lib/org";

export default async function PrintReturnPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { supabase, org } = await getOrg(slug);
  if (!isUuid(id)) notFound();
  const { data: ret, error } = await supabase.from("collateral_returns")
    .select("pledge_id,handover_number,received_by,receiver_name,receiver_nik,proxy_letter,condition_notes,returned_by_name,returned_at").eq("organization_id", org.id).eq("id", id).maybeSingle();
  if (error) throw new Error("Gagal memuat berita acara.");
  if (!ret) notFound();
  const { data, error: financingError } = await supabase.from("financing_list").select("*").eq("id", ret.pledge_id).maybeSingle();
  if (financingError || !data) throw new Error("Gagal memuat berita acara.");
  const item = data as Financing;
  const rows: [string, string][] = [
    ["Nomor", ret.handover_number], ["Nomor akad", item.pledge_number], ["Waktu", tanggal(ret.returned_at)],
    ["Nasabah", item.customer_name], ["Barang", item.collateral_name], ["Kondisi", ret.condition_notes], ["Penerima", ret.receiver_name],
  ];
  if (ret.received_by === "proxy") rows.push(["NIK penerima", ret.receiver_nik], ["Surat kuasa", ret.proxy_letter]);
  return (
    <Receipt org={org.name} title="BERITA ACARA SERAH TERIMA BARANG JAMINAN" rows={rows} left={["Yang menyerahkan", ret.returned_by_name]} right={["Yang menerima", ret.receiver_name]}>
      <p className="mt-5">Pembiayaan telah lunas. Barang tersebut telah diserahkan dan diterima dalam kondisi seperti tertulis di atas.</p>
    </Receipt>
  );
}
