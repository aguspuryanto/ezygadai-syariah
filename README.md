# EzyGadai Syariah — Tahap 6

SaaS multi-tenant untuk pergadaian syariah (rahn): dashboard petugas dari pendaftaran nasabah sampai pengembalian barang, dan portal untuk nasabah.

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
| `nasabah@demo.test` | Nasabah (masuk di `/nasabah/masuk`) |

Data tersimpan di folder `.demo-data` (database, akun, foto, dan dokumen) dan tetap ada saat demo dijalankan lagi. Migrasi baru diterapkan otomatis ke data itu. Untuk menghapus semuanya dan kembali ke data contoh, hentikan demo lalu jalankan `npm run demo:reset`.

Folder ini tidak terenkripsi dan tidak ikut ke Git, jadi jangan isi dengan data nasabah asli. Akun dan datanya tidak pindah ke Supabase. Setelah Supabase siap, ikuti bagian Supabase di bawah dan jalankan `npm run dev`. Backend demo (`scripts/`) bukan untuk produksi.

## Menyiapkan database
1. Buat project di Supabase.
2. Buka SQL Editor.
3. Jalankan isi `supabase/migrations/0001_initial_schema.sql`, `0002_auth_roles_rls.sql`, `0003_intake_appraisal_financing.sql`, `0004_contract_disbursement.sql`, `0005_settlement_extension_return.sql`, `0006_customer_portal.sql`, `0007_separate_approval.sql`, `0008_reports.sql`, `0009_simulation.sql`, `0010_payment_proofs.sql`, dan `0011_activity_log.sql` secara berurutan. Migrasi ini juga membuat bucket privat `collateral-photos`, `contract-documents`, dan `payment-proofs`.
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
5. Pemilik/admin selain pengaju menyetujui atau menolak. Pengaju tidak dapat menyetujui pengajuannya sendiri, jadi jika pemilik/admin ikut mengajukan, perusahaan memerlukan minimal dua pemilik/admin. Setelah disetujui, data barang terkunci dan status tetap `draft` sampai dana cair.

## Akad dan pencairan
1. Pemilik/admin mengatur ujrah per kategori: nominal tetap atau persentase nilai taksiran. Persentase dari jumlah pinjaman sengaja tidak tersedia (Fatwa DSN-MUI No. 25/DSN-MUI/III/2002).
2. Pemilik/admin menerbitkan templat akad beserta nama peninjau syariah dan tanggal tinjauan. Kerangka bawaan belum ditinjau dan harus dilengkapi.
3. Kasir/admin menyiapkan akad, mencetaknya, mengunggah pindaian bertanda tangan, lalu mencatat tanda tangan.
4. Kasir/admin mencairkan dana secara utuh dan mencetak bukti. Status menjadi `active`.

Akad, tanda tangan, dan pencairan harus di hari yang sama (WIB). Jika lewat hari, akad disiapkan ulang dan naskah lama tersimpan sebagai tidak berlaku.

## Pelunasan, perpanjangan, dan pengembalian
- **Tagihan** = sisa pokok + ujrah terpakai. Ujrah dihitung per periode yang sudah dimulai (minimal satu) dan tidak pernah melebihi ujrah di akad. Tidak ada denda keterlambatan.
- **Pelunasan** selalu penuh; cicilan di luar perpanjangan belum tersedia. Status menjadi `redeemed`.
- **Perpanjangan** memakai akad baru atas sisa pokok, dengan templat tersendiri. Akad baru berlaku setelah ditandatangani serta ujrah berjalan (dan pengurangan pokok, jika ada) dibayar, semuanya di hari yang sama. Akad lama tetap berlaku sampai saat itu. Sisa pokok dan jangka waktu harus sesuai kebijakan terkini.
- **Pengembalian** hanya bisa setelah lunas, kepada nasabah atau penerima kuasa (nama, NIK, surat kuasa). Status menjadi `closed` dan barang dapat dijaminkan lagi.

Wanprestasi dan lelang belum tersedia.

## Laporan
Menu **Laporan** dapat dibuka semua petugas perusahaan. Isinya untuk periode yang dipilih (tanggal WIB):
- Dana dicairkan, pokok diterima, dan ujrah diterima.
- Rekap per bulan, termasuk jumlah gadai yang cair.
- Posisi pinjaman berjalan dan yang lewat jatuh tempo. Bagian ini selalu posisi hari ini.
- Daftar transaksi. Halaman menampilkan 100 terbaru; **Unduh CSV** memuat semuanya dan dapat dibuka di Excel.

Laporan ini mencatat uang masuk dan keluar dari transaksi gadai, bukan pembukuan akuntansi lengkap.

## Log aktivitas
Menu **Log aktivitas** hanya untuk pemilik dan admin. Isinya siapa melakukan apa dan kapan: data nasabah dan barang, taksiran, persetujuan, akad, uang masuk dan keluar, pengaturan (termasuk rekening tujuan, dengan nilai lama dan baru), serta anggota. Perubahan yang dilakukan nasabah dari portal pada data ini juga tercatat, dengan tanda "Nasabah".

- Trigger di database mencatatnya dalam transaksi yang sama, jadi perubahan lewat API juga tercatat dan tindakan yang gagal tidak tercatat.
- Tidak ada akun aplikasi yang dapat mengubah atau menghapusnya. Pengelola database (termasuk `service_role`) tetap bisa.
- Perubahan NIK, telepon, email, dan alamat nasabah dicatat tanpa nilainya.
- Belum dicatat: login, melihat data, unduh laporan, pesan, serta unggah atau hapus foto dan pindaian. Kejadian sebelum migrasi `0011` tidak ada di log.

## Portal nasabah
Alamatnya `/nasabah`, dengan halaman masuk `/nasabah/masuk` dan pendaftaran akun `/nasabah/daftar`. Petugas masuk di `/login`. Nasabah melihat pinjaman, tagihan hari ini, akad, dan riwayat pembayaran; mengajukan gadai baru beserta foto; mengajukan perpanjangan; mengirim pesan; dan mengubah kontaknya. Pembayaran online belum tersedia.

### Menghubungkan akun
Ada dua cara:
- **Nasabah yang sudah terdaftar:** petugas membuat kode aktivasi di halaman data nasabah. Identitas nasabah harus sudah diverifikasi. Kode berlaku 7 hari, sekali pakai, dan dimasukkan nasabah di `/nasabah/mulai`.
- **Nasabah baru:** pemilik/admin mengaktifkan pendaftaran online di menu **Portal nasabah**, lalu membagikan tautan `/nasabah/gabung/<slug-perusahaan>`. Identitas tetap harus diverifikasi petugas dengan KTP.

Petugas dapat mencabut akses portal dari halaman data nasabah. Satu akun dapat terhubung ke beberapa perusahaan.

### Menangani pengajuan dan pesan
- Pengajuan masuk ke menu **Pengajuan online**. Pengajuan hanya permintaan: taksiran, persetujuan, akad, dan pembayaran tetap melalui alur petugas.
- Status berubah menjadi "Diproses" saat pembiayaan diajukan petugas atau akad perpanjangan berlaku. Petugas dapat menolak dengan alasan.
- Pesan nasabah dibalas di menu **Pesan nasabah**. Notifikasi hanya tampil di dalam portal, belum dikirim lewat email atau WhatsApp.
- Batas per nasabah: 5 pengajuan gadai yang menunggu, 10 foto per barang, dan 20 pesan per jam.

### WhatsApp dan simulasi
- Halaman **Bantuan** menampilkan tombol WhatsApp jika telepon layanan di menu **Portal nasabah** berupa nomor ponsel Indonesia (08… atau +628…). Telepon kantor hanya tampil sebagai nomor telepon.
- **Simulasi pinjaman** (`/nasabah/simulasi`) memakai batas pembiayaan dan tarif ujrah dari menu **Kebijakan**. Hasilnya perkiraan, karena nilai barang diisi nasabah sendiri. Rumusnya ada di `src/lib/simulation.ts` dan harus sama dengan migrasi `0003` dan `0004`.

### Pelunasan lewat transfer
1. Pemilik mengisi rekening tujuan di menu **Portal nasabah**. Tanpa rekening, pilihan ini tidak muncul.
2. Nasabah membuka detail transaksi, mentransfer jumlah yang tertera, lalu mengirim foto atau PDF buktinya.
3. Bukti muncul di **Pengajuan online**. Pemilik, admin, atau kasir mencocokkannya dengan mutasi rekening, lalu mengonfirmasi atau menolak dengan alasan.
4. Setelah dikonfirmasi, pinjaman lunas dan kuitansi dibuat.

Ujrah dihitung pada tanggal transfer, bukan tanggal pemeriksaan. Tanggal transfer yang diterima adalah 7 hari terakhir. Selama ada bukti yang belum diperiksa, pembayaran lain untuk pinjaman itu ditolak agar tidak tercatat dua kali. Fitur ini hanya untuk pelunasan penuh; perpanjangan tetap memerlukan tanda tangan akad baru di tempat.

Jika pendaftaran online dimatikan, pendaftaran, pengajuan baru, dan pengiriman bukti transfer ditutup. Nasabah yang sudah terhubung tetap dapat melihat datanya.

Akun nasabah tidak membaca tabel secara langsung, hanya melalui fungsi `my_*` yang dibatasi ke datanya sendiri.

## PWA
Jalankan `npm run build && npm start`, lalu akses melalui HTTPS (localhost diperbolehkan untuk pengembangan). Browser akan mendaftarkan `public/sw.js`. Gunakan Chrome/Edge menu Install App untuk memasang aplikasi.

Ada dua manifest: `public/manifest.webmanifest` untuk web admin dan `public/nasabah.webmanifest` untuk portal nasabah, yang langsung membuka `/nasabah` dan menjadi dasar aplikasi Android.

Service worker hanya menyimpan aset statis; halaman dan data tidak di-cache. Ikon di `public/icons/` (192x192 dan 512x512) masih sederhana; ganti dengan logo resmi sebelum rilis.

## Model data
- organizations: tenant/perusahaan
- profiles: profil akun
- organization_members: user, tenant, role
- customers: nasabah per tenant
- collaterals: barang jaminan (emas/kendaraan/elektronik/lainnya)
- pledges: akad/transaksi rahn
- payments: pembayaran dan pelunasan
- customer_requests: pengajuan online (gadai baru dan perpanjangan)
- customer_messages: pesan antara nasabah dan petugas
- portal_codes: hash kode aktivasi portal
- activity_logs: log aktivitas, hanya ditulis oleh trigger

## Catatan keamanan & syariah
RLS adalah lapisan awal isolasi tenant, bukan pengganti audit keamanan. Aturan transisi status akad masih perlu diselesaikan sebelum data produksi.

Nominal ujrah pada skema hanya kolom pencatatan. Rumus biaya, dasar perhitungan, akad, denda/ta'widh, perpanjangan, wanprestasi, dan proses penjualan/lelang harus ditetapkan serta ditinjau oleh ahli syariah dan penasihat hukum sesuai regulasi Indonesia. Jangan mengoperasikan aplikasi sebagai layanan pergadaian publik sebelum perizinan dan kepatuhan OJK dipastikan.
