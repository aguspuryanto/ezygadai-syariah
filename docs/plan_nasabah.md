Berikut mockup dashboard khusus nasabah, berbeda dari dashboard admin perusahaan.
Fitur yang ditampilkan
1. Profil nasabah – identitas dan informasi akun.
2. Pinjaman aktif – nominal pembiayaan dan tanggal jatuh tempo.
3. Ajukan gadai baru – pengajuan barang jaminan.
4. Riwayat transaksi – daftar gadai dan status pelunasan.
5. Perpanjangan gadai – pengajuan perpanjangan.
6. Bantuan – komunikasi dengan petugas perusahaan.
7. Informasi syariah – edukasi akad dan biaya.
Rekomendasi arsitektur
EzyGadai Syariah nantinya mempunyai dua portal utama:
Portal	Pengguna
Organization Dashboard	Owner, Admin, Kasir, Penaksir
Customer Portal	Nasabah
Keduanya terhubung ke database yang sama, tetapi hak akses dan tampilan berbeda.

Saran saya: nasabah dapat mengajukan gadai secara online, tetapi pencairan tetap menunggu verifikasi identitas, pemeriksaan barang, penaksiran, dan persetujuan akad oleh perusahaan gadai.