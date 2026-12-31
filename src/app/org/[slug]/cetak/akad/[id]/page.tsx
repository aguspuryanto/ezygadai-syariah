import { notFound } from "next/navigation";
import PrintButton from "@/components/print-button";
import { isUuid } from "@/lib/domain";
import { getOrg } from "@/lib/org";

export default async function PrintContractPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const { supabase, org } = await getOrg(slug);
  if (!isUuid(id)) notFound();
  const { data, error } = await supabase.from("contracts").select("contract_text,voided_at,superseded_at").eq("organization_id", org.id).eq("id", id).maybeSingle();
  if (error) throw new Error("Gagal memuat akad.");
  if (!data) notFound();
  return (
    <>
      <PrintButton />
      {data.voided_at && <p className="mt-4 border-2 border-red-700 p-3 text-center font-bold text-red-700">AKAD INI TIDAK BERLAKU</p>}
      {data.superseded_at && <p className="mt-4 text-sm text-amber-800 print:hidden">Akad ini sudah digantikan oleh akad perpanjangan.</p>}
      <article className="mt-5 whitespace-pre-wrap bg-white p-8 text-sm leading-6 print:mt-0 print:p-0">{data.contract_text}</article>
    </>
  );
}
