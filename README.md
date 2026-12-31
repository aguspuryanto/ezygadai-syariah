# EzyGadai Syariah — Tahap 5

Fondasi MVP SaaS multi-tenant dengan dashboard responsif, PWA shell, dan skema database awal.

## Isi tahap 1
- Next.js App Router + TypeScript + Tailwind CSS
- Dashboard UI responsif (data contoh/placeholder)
- PWA manifest + service worker dasar
- Skema Supabase PostgreSQL multi-tenant dan RLS awal

## Persyaratan
- Node.js 20.9+
- npm
- Akun Supabase (untuk tahap database)

## Menjalankan lokal
```bash
npm install
cp .env.example .env.local
# Isi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY
npm run dev
```
Buka http://localhost:3000.

Dashboard contoh dengan data ilustrasi tersedia di `/demo`. Dashboard perusahaan (`/org/...`) membaca database.

## Mode demo (tanpa Supabase)
```bash
npm run dev:demo
```
Butuh Node.js 22+. Buka http://localhost:3001 dan masuk dengan salah satu akun berikut. Kata sandi semuanya `demo12345`.

| Email | Peran |
|---|---|
| `pemilik@demo.test` | Pemilik |
| `admin@demo.test` | Admin |
| `penaksir@demo.test` | Penaksir |
| `kasir@demo.test` | Kasir |
| `viewer@demo.test` | Hanya lihat |

Data hanya disimpan di memori dan kembali ke awal setiap kali dijalankan. Akun ini tidak ada di Supabase. Backend demo (`scripts/`) bukan untuk produksi.

## Menyiapkan database
1. Buat project di Supabase.
2. Buka SQL Editor.
3. Jalankan isi `supabase/migrations/0001_initial_schema.sql`, `0002_auth_roles_rls.sql`, `0003_intake_appraisal_financing.sql`, `0004_contract_disbursement.sql`, dan `0005_settlement_extension_return.sql` secara berurutan. Migrasi ini juga membuat bucket privat `collateral-photos` dan `contract-documents`.
4. Simpan URL project dan anon key ke `.env.local`.
5. Di Authentication > URL Configuration, isi Site URL dan tambahkan `http://localhost:3000/auth/callback` (serta domain produksi) ke Redirect URLs.
6. Biarkan **Confirm email** aktif. Undangan dicocokkan dengan email terverifikasi; tanpa konfirmasi, siapa pun dapat mendaftar memakai email orang lain dan menerima undangannya.

## Peran
| Peran | Hak |
|---|---|
| Pemilik (`owner`) | Semua hak, termasuk mengatur admin dan pemilik lain |
| Admin (`admin`) | Mengatur anggota selain admin/pemilik, mengelola data, mengatur kebijakan, ujrah, dan templat akad; menyetujui pembiayaan; akad dan pencairan |
| Penaksir (`appraiser`) | Mengelola nasabah, barang, foto, dan taksiran; mengajukan pembiayaan |
| Kasir (`cashier`) | Mengelola dan memverifikasi nasabah; akad, pencairan, pelunasan, perpanjangan, dan pengembalian barang |
| Hanya lihat (`viewer`) | Membaca data |

Pembayaran tidak dapat diubah atau dihapus melalui aplikasi. Undangan berlaku 7 hari dan belum dikirim lewat email; anggota melihatnya di `/org` setelah masuk.

Jangan pernah menaruh `service_role` key di browser atau repository.

## Alur sampai pembiayaan
1. Pemilik/admin mengatur batas persentase dan jangka waktu per kategori di **Kebijakan**.
2. Petugas mendaftarkan nasabah dan memverifikasi identitas dengan KTP. Mengubah nama, NIK, atau tanggal lahir membatalkan verifikasi.
3. Penaksir menambah barang, foto, dan taksiran. Riwayat taksiran tidak dapat diubah.
4. Penaksir mengajukan pembiayaan. Batasnya diperiksa di database saat pengajuan dan saat persetujuan.
5. Pemilik/admin menyetujui atau menolak. Setelah disetujui, data barang terkunci dan status tetap `draft` sampai dana cair.

## Akad dan pencairan
1. Pemilik/admin mengatur ujrah per kategori: nominal tetap atau persentase nilai taksiran. Persentase dari jumlah pinjaman sengaja tidak tersedia (Fatwa DSN-MUI No. 25/DSN-MUI/III/2002).
2. Pemilik/admin menerbitkan templat akad beserta nama peninjau syariah dan tanggal tinjauan. Kerangka bawaan belum ditinjau dan harus dilengkapi.
3. Kasir/admin menyiapkan akad, mencetaknya, mengunggah pindaian bertanda tangan, lalu mencatat tanda tangan.
4. Kasir/admin mencairkan dana secara utuh dan mencetak bukti. Status menjadi `active`.

Akad, tanda tangan, dan pencairan harus di hari yang sama (WIB). Jika lewat hari, akad disiapkan ulang dan naskah lama tersimpan sebagai tidak berlaku.

Pengaju yang juga pemilik/admin dapat menyetujui pengajuannya sendiri.

## Pelunasan, perpanjangan, dan pengembalian
- **Tagihan** = sisa pokok + ujrah terpakai. Ujrah dihitung per periode yang sudah dimulai (minimal satu) dan tidak pernah melebihi ujrah di akad. Tidak ada denda keterlambatan.
- **Pelunasan** selalu penuh; cicilan di luar perpanjangan belum tersedia. Status menjadi `redeemed`.
- **Perpanjangan** memakai akad baru atas sisa pokok, dengan templat tersendiri. Akad baru berlaku setelah ditandatangani serta ujrah berjalan (dan pengurangan pokok, jika ada) dibayar, semuanya di hari yang sama. Akad lama tetap berlaku sampai saat itu. Sisa pokok dan jangka waktu harus sesuai kebijakan terkini.
- **Pengembalian** hanya bisa setelah lunas, kepada nasabah atau penerima kuasa (nama, NIK, surat kuasa). Status menjadi `closed` dan barang dapat dijaminkan lagi.

Wanprestasi dan lelang belum tersedia.

## PWA
Jalankan `npm run build && npm start`, lalu akses melalui HTTPS (localhost diperbolehkan untuk pengembangan). Browser akan mendaftarkan `public/sw.js`. Gunakan Chrome/Edge menu Install App untuk memasang aplikasi.

Untuk produksi, tambahkan ikon PNG asli ukuran 192x192 dan 512x512 di `public/icons/` (folder disiapkan; ikon belum disertakan). Uji cache dan pembaruan service worker sebelum rilis.

## Model data
- organizations: tenant/perusahaan
- profiles: profil akun
- organization_members: user, tenant, role
- customers: nasabah per tenant
- collaterals: barang jaminan (emas/kendaraan/elektronik/lainnya)
- pledges: akad/transaksi rahn
- payments: pembayaran dan pelunasan

## Catatan keamanan & syariah
RLS adalah lapisan awal isolasi tenant, bukan pengganti audit keamanan. Audit trail dan aturan transisi status akad masih perlu diselesaikan sebelum data produksi.

Nominal ujrah pada skema hanya kolom pencatatan. Rumus biaya, dasar perhitungan, akad, denda/ta'widh, perpanjangan, wanprestasi, dan proses penjualan/lelang harus ditetapkan serta ditinjau oleh ahli syariah dan penasihat hukum sesuai regulasi Indonesia. Jangan mengoperasikan aplikasi sebagai layanan pergadaian publik sebelum perizinan dan kepatuhan OJK dipastikan.
