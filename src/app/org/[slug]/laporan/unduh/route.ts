import type { NextRequest } from "next/server";
import { CATEGORY_LABEL, isoDate } from "@/lib/domain";
import { getOrg } from "@/lib/org";
import { kindLabel, parsePeriod, toCsv, type Transaction } from "@/lib/report";

const PAGE = 1000;

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { supabase, org } = await getOrg((await params).slug);
  const query = request.nextUrl.searchParams;
  const period = parsePeriod(query.get("dari"), query.get("sampai"));
  if (!period) return new Response("Periode tidak valid.", { status: 400 });

  // Supabase membatasi jumlah baris per permintaan, jadi diambil bertahap sampai habis.
  const all: Transaction[] = [];
  for (;;) {
    const { data, error } = await supabase.from("transaction_list").select("*").eq("organization_id", org.id)
      .gte("occurred_on", period.from).lte("occurred_on", period.to)
      .order("occurred_at", { ascending: true }).order("id", { ascending: true }).range(all.length, all.length + PAGE - 1);
    if (error) {
      console.error("Unduh laporan gagal:", error.code, error.message);
      return new Response("Gagal memuat laporan.", { status: 500 });
    }
    if (!data.length) break;
    all.push(...(data as Transaction[]));
  }

  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });
  const csv = toCsv([
    ["Tanggal", "Jam (WIB)", "Jenis", "Nomor bukti", "Nomor akad", "Nasabah", "Barang", "Kategori", "Dana dicairkan", "Pokok diterima", "Ujrah diterima", "Metode", "Referensi", "Petugas"],
    ...all.map((t) => {
      const at = new Date(t.occurred_at);
      return [isoDate(at), time.format(at), kindLabel(t.kind), t.receipt_number, t.pledge_number, t.customer_name, t.collateral_name, CATEGORY_LABEL[t.category],
        t.disbursed, t.principal_in, t.ujrah_in, t.method === "cash" ? "Tunai" : "Transfer", t.reference, t.officer_name];
    }),
  ]);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8", "cache-control": "private, no-store",
      "content-disposition": `attachment; filename="laporan-${org.slug}-${period.from}-${period.to}.csv"`,
    },
  });
}
