export default function PayFields() {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <label className="label">Metode<select className="input" name="method" defaultValue="cash"><option value="cash">Tunai</option><option value="transfer">Transfer</option></select></label>
      <label className="label">Bank dan nomor referensi (wajib untuk transfer)<input className="input" name="reference" maxLength={200} /></label>
    </div>
  );
}
