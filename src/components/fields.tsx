import { CATEGORIES, CATEGORY_LABEL, type Category } from "@/lib/domain";

export type Customer = {
  id: string; customer_code: string; full_name: string; nik: string | null; birth_date: string | null;
  phone: string | null; email: string | null; address: string | null; identity_verified_at: string | null;
};

export function CustomerFields({ value }: { value?: Customer }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <label className="label">Nama lengkap (sesuai KTP)<input className="input" name="full_name" defaultValue={value?.full_name} minLength={2} maxLength={120} required /></label>
      <label className="label">NIK<input className="input" name="nik" defaultValue={value?.nik ?? ""} inputMode="numeric" pattern="[0-9]{16}" title="16 digit angka" required /></label>
      <label className="label">Tanggal lahir<input className="input" name="birth_date" type="date" defaultValue={value?.birth_date ?? ""} required /></label>
      <label className="label">Nomor telepon<input className="input" name="phone" type="tel" defaultValue={value?.phone ?? ""} required /></label>
      <label className="label">Email (opsional)<input className="input" name="email" type="email" defaultValue={value?.email ?? ""} /></label>
      <label className="label">Alamat<textarea className="input" name="address" rows={2} defaultValue={value?.address ?? ""} required /></label>
    </div>
  );
}

export type CollateralDetails = { category: Category; name: string; description: string | null; condition_notes: string | null };

export function CollateralFields({ value }: { value?: CollateralDetails }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <label className="label">Kategori<select className="input" name="category" defaultValue={value?.category ?? "gold"}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></label>
      <label className="label">Nama barang<input className="input" name="name" defaultValue={value?.name} maxLength={150} placeholder="Cincin emas" required /></label>
      <label className="label">Deskripsi<textarea className="input" name="description" rows={3} defaultValue={value?.description ?? ""} placeholder="Kadar, berat, merek, nomor seri/rangka, kelengkapan" required /></label>
      <label className="label">Kondisi<textarea className="input" name="condition_notes" rows={3} defaultValue={value?.condition_notes ?? ""} placeholder="Goresan, kerusakan, fungsi" required /></label>
    </div>
  );
}
