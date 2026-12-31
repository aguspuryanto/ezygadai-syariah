/** Isian yang dikenal fungsi publish_contract_template (migrasi 0004). */
export const PLACEHOLDERS: { key: string; label: string; required?: boolean }[] = [
  { key: "nomor_akad", label: "Nomor akad", required: true },
  { key: "nama_perusahaan", label: "Nama perusahaan", required: true },
  { key: "nama_petugas", label: "Petugas yang menyiapkan" },
  { key: "nama_nasabah", label: "Nama nasabah", required: true },
  { key: "nik", label: "NIK" },
  { key: "alamat", label: "Alamat nasabah" },
  { key: "telepon", label: "Telepon nasabah" },
  { key: "nama_barang", label: "Nama barang", required: true },
  { key: "deskripsi_barang", label: "Deskripsi barang" },
  { key: "kondisi_barang", label: "Kondisi barang" },
  { key: "taksiran", label: "Nilai taksiran" },
  { key: "pembiayaan", label: "Nilai pembiayaan", required: true },
  { key: "ujrah", label: "Total ujrah", required: true },
  { key: "dasar_ujrah", label: "Dasar perhitungan ujrah" },
  { key: "jangka_waktu", label: "Jangka waktu" },
  { key: "tanggal_akad", label: "Tanggal akad", required: true },
  { key: "jatuh_tempo", label: "Tanggal jatuh tempo", required: true },
];

/** Kerangka awal untuk disunting; BELUM ditinjau ahli syariah atau penasihat hukum. */
export const DRAFT_TEMPLATE = `AKAD RAHN DAN IJARAH
Nomor: {{nomor_akad}}

Pada tanggal {{tanggal_akad}}, yang bertanda tangan di bawah ini:

1. {{nama_perusahaan}}, diwakili oleh {{nama_petugas}}, selaku penerima barang jaminan (Murtahin).
2. {{nama_nasabah}}, NIK {{nik}}, alamat {{alamat}}, telepon {{telepon}}, selaku pemilik barang jaminan (Rahin).

PASAL 1 - PEMBIAYAAN DAN BARANG JAMINAN
Murtahin memberikan pinjaman sebesar {{pembiayaan}} kepada Rahin. Rahin menyerahkan barang jaminan (Marhun) berupa:
Barang: {{nama_barang}}
Deskripsi: {{deskripsi_barang}}
Kondisi: {{kondisi_barang}}
Nilai taksiran: {{taksiran}}

PASAL 2 - PEMELIHARAAN DAN UJRAH
Rahin membayar ujrah atas jasa pemeliharaan dan penyimpanan Marhun sebesar {{ujrah}}, dengan dasar {{dasar_ujrah}}. Ujrah tidak ditentukan berdasarkan jumlah pinjaman.

PASAL 3 - JANGKA WAKTU
Jangka waktu akad adalah {{jangka_waktu}} dan jatuh tempo pada {{jatuh_tempo}}.

PASAL 4 - PELUNASAN, PERPANJANGAN, DAN WANPRESTASI
[Lengkapi bersama ahli syariah dan penasihat hukum.]

PASAL 5 - PENYELESAIAN SENGKETA
[Lengkapi bersama ahli syariah dan penasihat hukum.]


Murtahin,                                   Rahin,



{{nama_petugas}}                            {{nama_nasabah}}`;

/** Isian tambahan yang hanya tersedia pada akad perpanjangan (migrasi 0005). */
export const EXTENSION_PLACEHOLDERS: typeof PLACEHOLDERS = [
  { key: "jatuh_tempo_lama", label: "Jatuh tempo sebelumnya", required: true },
  { key: "ujrah_dibayar", label: "Ujrah berjalan yang dibayar" },
  { key: "pengurangan_pokok", label: "Pengurangan pokok" },
];

/** Kerangka awal perpanjangan; BELUM ditinjau ahli syariah atau penasihat hukum. */
export const DRAFT_EXTENSION_TEMPLATE = `AKAD PERPANJANGAN RAHN DAN IJARAH
Nomor akad asal: {{nomor_akad}}

Pada tanggal {{tanggal_akad}}, {{nama_perusahaan}} yang diwakili oleh {{nama_petugas}} (Murtahin) dan {{nama_nasabah}}, NIK {{nik}}, alamat {{alamat}} (Rahin) sepakat memperpanjang akad dengan jatuh tempo {{jatuh_tempo_lama}}.

PASAL 1 - PEMBAYARAN SAAT PERPANJANGAN
Rahin membayar ujrah berjalan sebesar {{ujrah_dibayar}} dan pengurangan pokok sebesar {{pengurangan_pokok}}.

PASAL 2 - SISA PINJAMAN DAN BARANG JAMINAN
Sisa pinjaman Rahin adalah {{pembiayaan}}, dengan barang jaminan (Marhun) {{nama_barang}} ({{deskripsi_barang}}).

PASAL 3 - UJRAH DAN JANGKA WAKTU BARU
Ujrah pemeliharaan untuk jangka waktu baru adalah {{ujrah}}, dengan dasar {{dasar_ujrah}}. Jangka waktu {{jangka_waktu}} dan jatuh tempo pada {{jatuh_tempo}}. Ujrah tidak ditentukan berdasarkan jumlah pinjaman.

PASAL 4 - KETENTUAN LAIN
[Lengkapi bersama ahli syariah dan penasihat hukum.]


Murtahin,                                   Rahin,



{{nama_petugas}}                            {{nama_nasabah}}`;
