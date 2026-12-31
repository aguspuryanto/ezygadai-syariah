import { PageTitle } from "@/components/portal-ui";

const TOPICS: [string, string][] = [
  ["Apa itu rahn?", "Rahn adalah menyerahkan barang sebagai jaminan atas pinjaman. Barang tetap milik Anda dan dikembalikan setelah pinjaman lunas."],
  ["Apa itu ujrah?", "Ujrah adalah biaya jasa pemeliharaan dan penyimpanan barang. Besarnya ditetapkan sebagai nominal tetap atau berdasarkan nilai taksiran barang, bukan berdasarkan jumlah pinjaman."],
  ["Bagaimana ujrah dihitung?", "Ujrah dihitung per periode yang sudah dimulai, minimal satu periode. Jika Anda melunasi lebih cepat, Anda hanya membayar periode yang terpakai. Rinciannya tertulis di akad dan di halaman transaksi."],
  ["Bagaimana jika terlambat?", "Tagihan di aplikasi ini tidak bertambah melebihi ujrah yang disepakati di akad. Tetap hubungi petugas sebelum jatuh tempo, karena ketentuan bila pinjaman tidak dilunasi mengikuti akad Anda."],
  ["Bagaimana cara memperpanjang?", "Ajukan lewat aplikasi, lalu datang untuk menandatangani akad baru dan membayar ujrah berjalan. Anda juga boleh mengurangi pokok pinjaman."],
  ["Bagaimana alur gadai?", "Ajukan barang, verifikasi KTP, penaksiran, persetujuan, akad, lalu pencairan. Pinjaman cair utuh tanpa dipotong ujrah."],
];

export default function InfoPage() {
  return (
    <>
      <PageTitle>Informasi syariah</PageTitle>
      <div className="space-y-3 p-4">
        {TOPICS.map(([title, body]) => <section key={title} className="card p-5"><h2 className="font-bold text-brand-900">{title}</h2><p className="mt-2 text-sm leading-6">{body}</p></section>)}
        <p className="text-xs text-slate-500">Penjelasan ini bersifat umum. Hak dan kewajiban Anda mengikuti akad yang ditandatangani.</p>
      </div>
    </>
  );
}
