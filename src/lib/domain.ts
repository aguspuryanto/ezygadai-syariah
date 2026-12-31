export const CATEGORY_LABEL = { gold: "Emas", vehicle: "Kendaraan", electronics: "Elektronik", other: "Lainnya" } as const;
export type Category = keyof typeof CATEGORY_LABEL;
export const CATEGORIES = Object.keys(CATEGORY_LABEL) as Category[];

export const PHOTO_BUCKET = "collateral-photos";
export const CONTRACT_BUCKET = "contract-documents";
export const PROOF_BUCKET = "payment-proofs";

export type Financing = {
  id: string; customer_id: string; collateral_id: string; pledge_number: string;
  principal_amount: number; appraisal_value: number; tenor_days: number | null;
  status: string; approval_status: string | null; decision_notes: string | null; notes: string | null;
  created_by: string | null; created_at: string; customer_name: string; collateral_name: string; category: Category;
  ujrah_amount: number; ujrah_basis: string | null; start_date: string; due_date: string; outstanding_principal: number | null;
};

const STATUS_LABEL: Record<string, string> = {
  active: "Aktif", due: "Jatuh tempo", redeemed: "Lunas, barang belum diambil", auction_process: "Proses lelang", closed: "Selesai",
};
export function financingLabel({ status, approval_status, due_date }: Pick<Financing, "status" | "approval_status" | "due_date">): string {
  if (approval_status === "rejected") return "Ditolak";
  if (status === "cancelled") return "Dibatalkan";
  if (status === "draft") return approval_status === "approved" ? "Disetujui, menunggu akad" : "Menunggu persetujuan";
  if (isOverdue({ status, due_date })) return "Lewat jatuh tempo";
  return STATUS_LABEL[status] ?? status;
}

export const rupiah = (value: number) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);

export const tanggal = (value: string) =>
  new Date(value).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });

/** Untuk kolom date (tanpa jam), agar tidak bergeser karena zona waktu. */
export const tanggalSaja = (value: string) =>
  new Date(`${value}T00:00:00Z`).toLocaleDateString("id-ID", { timeZone: "UTC", dateStyle: "medium" });

export const isoDate = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(date);
export const todayJakarta = () => isoDate(new Date());
/** Selisih hari kalender dari hari ini (WIB); negatif berarti sudah lewat. */
export const daysUntil = (date: string) => Math.round((Date.parse(date) - Date.parse(todayJakarta())) / 864e5);

export const isOverdue = ({ status, due_date }: Pick<Financing, "status" | "due_date">) =>
  (status === "active" || status === "due") && due_date < todayJakarta();

export const PAYMENT_LABEL: Record<string, string> = {
  settlement: "Pelunasan", extension: "Perpanjangan", ujrah: "Ujrah", principal: "Pokok", other: "Lainnya",
};

export const PROOF_LABEL: Record<string, string> = { open: "Menunggu diperiksa", confirmed: "Diterima", rejected: "Ditolak", cancelled: "Dibatalkan nasabah" };

export const metode = (method: string, reference: string | null) =>
  method === "cash" ? "Tunai" : `Transfer${reference ? ` (${reference})` : ""}`;

/** Status fisik barang, diturunkan dari pembiayaan terakhirnya. */
export function custodyLabel(pledgeStatus: string | null): string {
  if (pledgeStatus === null) return "Belum dijaminkan";
  if (pledgeStatus === "draft") return "Dalam pengajuan";
  if (pledgeStatus === "redeemed") return "Siap diambil";
  if (pledgeStatus === "closed") return "Sudah dikembalikan";
  return "Dijaminkan";
}

/** Menerima "8500000" atau "8.500.000"; format lain ditolak agar nominal tidak salah tafsir. */
export function parseRupiah(input: string): number | null {
  const text = input.replace(/^\s*rp\.?/i, "").trim();
  if (!/^(\d{1,15}|\d{1,3}(\.\d{3}){1,4})$/.test(text)) return null;
  return Number(text.replaceAll(".", ""));
}

export const maxFinancing = (appraised: number, percent: number) => Math.floor((appraised * Math.round(percent * 100)) / 10000);

/** Tautan WhatsApp untuk nomor ponsel Indonesia; null untuk telepon kantor atau nomor luar negeri. */
export function whatsappLink(phone: string | null, message: string): string | null {
  const number = (phone ?? "").replace(/\D/g, "").replace(/^0/, "62");
  return /^628\d{7,11}$/.test(number) ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : null;
}

export const isUuid = (value: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
