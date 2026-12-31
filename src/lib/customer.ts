import { cache } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/org";
import { PHOTO_BUCKET, daysUntil, isOverdue, rupiah, tanggalSaja, type Category } from "@/lib/domain";

// Nasabah hanya membaca lewat fungsi my_* (migrasi 0006), tidak pernah langsung dari tabel.

export type Profile = {
  id: string; organization_id: string; organization_name: string; portal_enabled: boolean; contact_phone: string | null; contact_hours: string | null;
  customer_code: string; full_name: string; nik: string | null; birth_date: string | null; phone: string | null; email: string | null;
  address: string | null; identity_verified_at: string | null; unread: number;
};
export type MyFinancing = {
  id: string; customer_id: string; organization_id: string; organization_name: string; pledge_number: string; collateral_id: string;
  collateral_name: string; category: Category; principal_amount: number; outstanding_principal: number | null; tenor_days: number | null;
  status: string; approval_status: string | null; ujrah_amount: number; ujrah_basis: string | null; start_date: string; due_date: string;
  created_at: string; ujrah_due: number | null;
};
export type MyRequest = {
  id: string; customer_id: string; organization_id: string; organization_name: string; kind: "pledge" | "extension"; collateral_id: string | null;
  pledge_id: string | null; collateral_name: string; amount: number; tenor_days: number; status: string; response: string | null; created_at: string;
};
export type TransferOption = { paid_on: string; principal: number; ujrah: number; total: number; bank_name: string; bank_account: string; bank_holder: string };
export type MyProof = {
  id: string; pledge_id: string; collateral_name: string; paid_on: string; amount: number; sender: string; file_path: string; status: string;
  response: string | null; handled_at: string | null; created_at: string;
};

async function rows<T>(name: string, args?: Record<string, unknown>): Promise<T[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error("Gagal memuat data.");
  return (data ?? []) as T[];
}

export const getProfiles = cache(() => rows<Profile>("my_profiles"));
export const requireProfiles = cache(async () => {
  const profiles = await getProfiles();
  if (!profiles.length) redirect("/nasabah/mulai");
  return profiles;
});
export const getFinancings = cache(() => rows<MyFinancing>("my_financings"));
export const getRequests = cache(() => rows<MyRequest>("my_requests"));
export const getProofs = cache(() => rows<MyProof>("my_payment_proofs"));
export const customerRows = rows;

export const isRunning = (f: MyFinancing) => f.status === "active" || f.status === "due";

export const REQUEST_LABEL: Record<string, string> = { open: "Menunggu petugas", processed: "Diproses", rejected: "Ditolak", cancelled: "Dibatalkan" };

export type Notice = { key: string; text: string; href: string; urgent?: boolean };

export const getNotices = cache(async (): Promise<Notice[]> => {
  const [profiles, financings, requests, proofs] = await Promise.all([getProfiles(), getFinancings(), getRequests(), getProofs()]);
  const notices: Notice[] = [];
  for (const f of financings) {
    const href = `/nasabah/transaksi/${f.id}`;
    if (isOverdue(f)) notices.push({ key: f.id, urgent: true, href, text: `${f.collateral_name}: lewat jatuh tempo sejak ${tanggalSaja(f.due_date)}. Segera hubungi petugas.` });
    else if (isRunning(f) && daysUntil(f.due_date) <= 7) notices.push({ key: f.id, urgent: true, href, text: `${f.collateral_name}: jatuh tempo ${tanggalSaja(f.due_date)}.` });
    else if (f.status === "redeemed") notices.push({ key: f.id, href, text: `${f.collateral_name}: sudah lunas, barang siap diambil di ${f.organization_name}.` });
    else if (f.status === "draft" && f.approval_status === "approved") notices.push({ key: f.id, href, text: `${f.collateral_name}: pembiayaan ${rupiah(f.principal_amount)} disetujui. Datang ke ${f.organization_name} untuk akad dan pencairan.` });
  }
  for (const p of profiles) if (p.unread) notices.push({ key: p.id, href: `/nasabah/bantuan?id=${p.id}`, text: `${p.unread} pesan baru dari ${p.organization_name}.` });
  const recent = Date.now() - 14 * 864e5;
  for (const r of requests) if (r.status === "rejected" && new Date(r.created_at).getTime() > recent) {
    notices.push({ key: r.id, href: `/nasabah/pengajuan/${r.id}`, text: `Pengajuan ${r.collateral_name} ditolak: ${r.response}` });
  }
  // Hanya bukti terakhir tiap pinjaman yang masih berjalan; daftar sudah urut dari yang terbaru.
  for (const f of financings) {
    const last = isRunning(f) && proofs.find((p) => p.pledge_id === f.id);
    if (last && last.status === "rejected") notices.push({ key: last.id, urgent: true, href: `/nasabah/transaksi/${f.id}#transfer`, text: `Bukti transfer ${f.collateral_name} ditolak: ${last.response}` });
  }
  return notices;
});

/** URL foto pertama tiap barang; barang tanpa foto dilewati dan memakai ikon kategori. */
export async function firstPhotos(items: { organization_id: string; collateral_id: string }[]): Promise<Record<string, string>> {
  const { supabase } = await requireUser();
  const bucket = supabase.storage.from(PHOTO_BUCKET);
  const found = await Promise.all(items.map(async (item) => {
    const folder = `${item.organization_id}/${item.collateral_id}`;
    const { data } = await bucket.list(folder, { limit: 1 });
    if (!data?.[0]) return null;
    const signed = await bucket.createSignedUrl(`${folder}/${data[0].name}`, 600);
    return signed.data ? ([item.collateral_id, signed.data.signedUrl] as const) : null;
  }));
  return Object.fromEntries(found.filter((x) => x !== null));
}
