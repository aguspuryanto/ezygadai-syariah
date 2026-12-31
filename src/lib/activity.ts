import type { Role } from "@/lib/roles";

export type Activity = {
  id: number; actor_id: string | null; actor_name: string; actor_role: Role | null; action: string;
  subject: string; link_kind: "customer" | "collateral" | "pledge" | null; link_id: string | null; detail: string | null; created_at: string;
};

export const AREA_LABEL: Record<string, string> = {
  customer: "Nasabah", collateral: "Barang jaminan", financing: "Pembiayaan dan akad", payment: "Uang masuk dan keluar",
  settings: "Pengaturan", member: "Anggota",
};

/** Kode aksi ditulis oleh trigger di migrasi 0011. */
export const ACTION_LABEL: Record<string, string> = {
  "customer.created": "Mendaftarkan nasabah", "customer.updated": "Mengubah data nasabah", "customer.verified": "Memverifikasi identitas",
  "customer.deleted": "Menghapus nasabah", "customer.portal_code": "Membuat kode aktivasi portal", "customer.portal_code_removed": "Membatalkan kode aktivasi portal",
  "customer.portal_linked": "Menghubungkan akun portal", "customer.portal_revoked": "Mencabut akses portal",
  "collateral.created": "Menambah barang", "collateral.updated": "Mengubah data barang", "collateral.deleted": "Menghapus barang", "collateral.appraised": "Menaksir barang",
  "financing.proposed": "Mengajukan pembiayaan", "financing.approved": "Menyetujui pembiayaan", "financing.rejected": "Menolak pembiayaan",
  "financing.cancelled": "Membatalkan pembiayaan", "financing.returned": "Menyerahkan barang", "request.rejected": "Menolak pengajuan online",
  "contract.prepared": "Menyiapkan akad", "contract.signed": "Mencatat tanda tangan akad", "contract.voided": "Akad tidak dipakai",
  "contract.extension_prepared": "Menyiapkan perpanjangan", "contract.extension_signed": "Mencatat tanda tangan perpanjangan",
  "contract.extension_voided": "Akad perpanjangan tidak dipakai", "contract.extended": "Memberlakukan perpanjangan",
  "payment.disbursed": "Mencairkan dana", "payment.settled": "Menerima pelunasan", "payment.extension": "Menerima pembayaran perpanjangan",
  "payment.received": "Menerima pembayaran", "payment.proof_confirmed": "Mengonfirmasi bukti transfer", "payment.proof_rejected": "Menolak bukti transfer",
  "settings.policy": "Mengubah batas pembiayaan", "settings.ujrah": "Mengubah tarif ujrah", "settings.template": "Menerbitkan templat akad",
  "settings.name": "Mengubah nama perusahaan", "settings.portal": "Mengubah pengaturan portal", "settings.bank": "Mengubah rekening tujuan",
  "member.joined": "Anggota bergabung", "member.role": "Mengubah peran", "member.removed": "Mengeluarkan anggota",
  "member.invited": "Mengundang anggota", "member.invitation_cancelled": "Membatalkan undangan",
};

export const LINK_PATH = { customer: "nasabah", collateral: "jaminan", pledge: "pembiayaan" } as const;
