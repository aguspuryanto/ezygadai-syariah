import { PAYMENT_LABEL, todayJakarta, type Category } from "@/lib/domain";

export type Transaction = {
  id: string; pledge_id: string; kind: string; receipt_number: string; occurred_at: string; pledge_number: string; customer_name: string;
  collateral_name: string; category: Category; disbursed: number; principal_in: number; ujrah_in: number;
  method: string; reference: string | null; officer_name: string | null;
};
export type MonthRow = {
  month: string; disbursed_count: number; disbursed: number; settled_count: number; extended_count: number; principal_in: number; ujrah_in: number;
};
export type PortfolioRow = { category: Category; active_count: number; outstanding: number; overdue_count: number; overdue: number };

export const kindLabel = (kind: string) => (kind === "disbursement" ? "Pencairan" : PAYMENT_LABEL[kind] ?? kind);

const day = (year: number, month: number, date: number) => new Date(Date.UTC(year, month, date)).toISOString().slice(0, 10);

export function presets(today = todayJakarta()): { label: string; from: string; to: string }[] {
  const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7)) - 1;
  return [
    { label: "Bulan ini", from: day(year, month, 1), to: day(year, month + 1, 0) },
    { label: "Bulan lalu", from: day(year, month - 1, 1), to: day(year, month, 0) },
    { label: "Tahun ini", from: day(year, 0, 1), to: day(year, 11, 31) },
    { label: "Tahun lalu", from: day(year - 1, 0, 1), to: day(year - 1, 11, 31) },
  ];
}

const validDate = (value: unknown): value is string =>
  typeof value === "string" && /^20\d{2}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

/** Tanpa tanggal: bulan ini. Mengembalikan null bila tanggal salah atau terbalik. */
export function parsePeriod(from: unknown, to: unknown): { from: string; to: string } | null {
  if (!from && !to) return presets()[0];
  return validDate(from) && validDate(to) && from <= to ? { from, to } : null;
}

/** Titik koma dan BOM agar Excel berbahasa Indonesia membacanya sebagai kolom. */
export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (value: string | number | null) => {
    if (typeof value === "number") return String(value).replace(".", ",");
    // Teks yang diawali tanda rumus diberi petik agar tidak dijalankan Excel.
    const text = (value ?? "").replace(/^(?=[=+\-@\t\r])/, "'");
    return /[";\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return "\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n") + "\r\n";
}
