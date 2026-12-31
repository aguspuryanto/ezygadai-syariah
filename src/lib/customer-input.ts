import { field } from "@/lib/form";

const text = (form: FormData, name: string) => field(form, name).trim();
export const cleanPhone = (value: string) => value.replace(/[\s().-]/g, "");

export type CustomerValues = { full_name: string; nik: string; birth_date: string; phone: string; email: string | null; address: string };

export function customerInput(form: FormData): { error: string } | { values: CustomerValues } {
  const values = {
    full_name: text(form, "full_name"),
    nik: text(form, "nik"),
    birth_date: text(form, "birth_date"),
    phone: cleanPhone(text(form, "phone")),
    email: text(form, "email") || null,
    address: text(form, "address"),
  };
  if (values.full_name.length < 2) return { error: "Nama lengkap wajib diisi." };
  if (!/^\d{16}$/.test(values.nik)) return { error: "NIK harus 16 digit angka." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.birth_date) || !(new Date(values.birth_date) < new Date())) return { error: "Tanggal lahir tidak valid." };
  if (!/^\+?\d{8,15}$/.test(values.phone)) return { error: "Nomor telepon harus 8–15 digit." };
  if (!values.address) return { error: "Alamat wajib diisi." };
  return { values };
}
