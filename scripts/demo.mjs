// npm run dev:demo — aplikasi dengan backend lokal, akun dummy, dan data contoh.
// Data disimpan di .demo-data. npm run demo:reset menghapusnya dan mulai dari data contoh lagi.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { startBackend } from "./demo-backend.mjs";

const APP_PORT = 3001, API_PORT = 54329, PASSWORD = "demo12345";
const DATA_DIR = fileURLToPath(new URL("../.demo-data", import.meta.url));
const ACCOUNTS = [
  ["owner", "pemilik@demo.test", "Pemilik Demo"], ["admin", "admin@demo.test", "Admin Demo"],
  ["appraiser", "penaksir@demo.test", "Penaksir Demo"], ["cashier", "kasir@demo.test", "Kasir Demo"],
  ["viewer", "viewer@demo.test", "Pemantau Demo"],
];
const TEMPLATE = `AKAD RAHN DAN IJARAH (CONTOH DEMO, BUKAN UNTUK DIPAKAI)
Nomor: {{nomor_akad}} · Tanggal: {{tanggal_akad}}

Murtahin: {{nama_perusahaan}}, diwakili {{nama_petugas}}
Rahin: {{nama_nasabah}}, NIK {{nik}}, {{alamat}}

Barang jaminan: {{nama_barang}} ({{deskripsi_barang}}), taksiran {{taksiran}}
Pinjaman: {{pembiayaan}}
Ujrah pemeliharaan: {{ujrah}} ({{dasar_ujrah}})
Jangka waktu: {{jangka_waktu}}, jatuh tempo {{jatuh_tempo}}


Murtahin,                         Rahin,



{{nama_petugas}}                  {{nama_nasabah}}`;

const { as, admin, createUser, putFile, fresh, markReady, close } = await startBackend({
  port: API_PORT, appOrigin: `http://localhost:${APP_PORT}`, dataDir: DATA_DIR, reset: process.argv.includes("--reset"),
}).catch((error) => {
  console.error(error.code === "EADDRINUSE" ? `Port ${API_PORT} sedang dipakai. Demo mungkin sudah berjalan; hentikan dulu yang lama.` : error);
  process.exit(1);
});

async function seed() {
  const id = {};
  for (const [role, email, full_name] of ACCOUNTS) id[role] = (await createUser(email, PASSWORD, { full_name })).id;
  const call = async (role, sql, params) => Object.values((await as(id[role], sql, params)).rows[0] ?? {})[0];

  const slug = await call("owner", "select public.create_organization('Demo Gadai Syariah')");
  const org = (await admin("select id from public.organizations where slug = $1", [slug])).rows[0].id;
  for (const role of ["admin", "appraiser", "cashier", "viewer"]) {
    await admin("insert into public.organization_members (organization_id, user_id, role) values ($1, $2, $3)", [org, id[role], role]);
  }
  for (const [category, percent, tenor, method, rate] of [["gold", 85, 120, "appraisal", 0.7], ["vehicle", 70, 120, "flat", 50000], ["electronics", 60, 60, "flat", 15000]]) {
    await call("owner", "select public.set_financing_policy($1, $2, $3, $4)", [org, category, percent, tenor]);
    await call("owner", "select public.set_ujrah_policy($1, $2, $3, $4, 10)", [org, category, method, rate]);
  }
  await call("owner", "select public.publish_contract_template($1, 'new', $2, 'CONTOH DEMO (belum ditinjau)', '2026-01-01')", [org, TEMPLATE]);
  await call("owner", "select public.publish_contract_template($1, 'extension', $2, 'CONTOH DEMO (belum ditinjau)', '2026-01-01')",
    [org, TEMPLATE.replace("AKAD RAHN DAN IJARAH", "PERPANJANGAN AKAD").replace("Pinjaman:", "Jatuh tempo lama: {{jatuh_tempo_lama}}, ujrah dibayar {{ujrah_dibayar}}, pokok dikurangi {{pengurangan_pokok}}\nSisa pinjaman:")]);

  const SAMPLES = [
    ["Siti Rahmawati", "3201010101900001", "gold", "Cincin emas", "22K, 15,2 gram", 14000000, 12500000, 8500000, "approved"],
    ["Budi Santoso", "3201010101850002", "vehicle", "Sepeda motor", "Honda, 2022, BPKB dan STNK", 18000000, 16000000, 10000000, "pending"],
    ["Dewi Anggraini", "3201010101950003", "electronics", "Laptop", "Lenovo, RAM 16 GB, dengan pengisi daya", 8000000, 7000000, null, null],
    // Angka terakhir: berapa hari lalu dana dicairkan (tenor 60 hari).
    ["Rizky Pratama", "3201010101880004", "gold", "Kalung emas", "24K, 8 gram", 9000000, 8000000, 5000000, "approved", 25],
    ["Nur Aisyah", "3201010101920005", "gold", "Gelang emas", "22K, 10 gram", 10000000, 9000000, 6000000, "approved", 63],
    // Sudah dilunasi hari ini; barangnya belum diambil.
    ["Hendra Wijaya", "3201010101870006", "electronics", "Tablet", "Layar 11 inci, dengan pengisi daya", 7000000, 6000000, 3000000, "approved", 35, true],
  ];
  for (const [name, nik, category, item, description, market, appraised, amount, decision, daysAgo, settled] of SAMPLES) {
    const customer = await call("cashier", "insert into public.customers (organization_id, full_name, nik, phone, birth_date, address) values ($1, $2, $3, '081200000000', '1990-01-01', 'Alamat contoh') returning id", [org, name, nik]);
    await call("cashier", "select public.verify_customer_identity($1)", [customer]);
    const collateral = await call("appraiser", "insert into public.collaterals (organization_id, customer_id, category, name, description, condition_notes) values ($1, $2, $3, $4, $5, 'Baik') returning id", [org, customer, category, item, description]);
    await call("appraiser", "select public.record_appraisal($1, $2, $3, 'Data contoh')", [collateral, market, appraised]);
    if (!amount) continue;
    const pledge = await call("appraiser", "select public.propose_financing($1, $2, 60, '')", [collateral, amount]);
    if (decision === "approved") await call("owner", "select public.decide_financing($1, 'approved', '')", [pledge]);
    if (daysAgo === undefined) continue;
    const contract = await call("cashier", "select public.prepare_contract($1)", [pledge]);
    await putFile(id.cashier, "contract-documents", `${org}/${contract}/contoh.png`, fs.readFileSync(new URL("../public/icons/icon-512.png", import.meta.url)), "image/png");
    await call("cashier", "select public.record_contract_signed($1)", [contract]);
    await call("cashier", "select public.disburse_financing($1, 'cash', '')", [pledge]);
    await admin("update public.contracts set start_date = start_date - $2::int, due_date = due_date - $2::int where id = $1", [contract, daysAgo]);
    await admin("update public.pledges set start_date = start_date - $2::int, due_date = due_date - $2::int where id = $1", [pledge, daysAgo]);
    await admin("update public.disbursements set disbursed_at = disbursed_at - make_interval(days => $2::int) where pledge_id = $1", [pledge, daysAgo]);
    if (settled) await call("cashier", "select public.settle_financing($1, (select q.total from public.financing_quote($1) q), 'cash', '')", [pledge]);
  }

  // Nasabah demo: terhubung ke data Rizky Pratama lewat kode aktivasi, seperti alur aslinya.
  await call("owner", "select public.set_portal_settings($1, true, '081200000000', 'Senin–Jumat 08.00–16.00')", [org]);
  await call("owner", "select public.set_payment_account($1, 'Bank Contoh', '0000000000', 'CONTOH DEMO, JANGAN TRANSFER')", [org]);
  const rizky = (await admin("select id from public.customers where full_name = 'Rizky Pratama'")).rows[0].id;
  id.customer = (await createUser("nasabah@demo.test", PASSWORD, { full_name: "Rizky Pratama" })).id;
  await call("customer", "select public.redeem_portal_code($1)", [await call("cashier", "select public.create_portal_code($1)", [rizky])]);
  await call("customer", "select public.submit_pledge_request($1, 'electronics', 'Kamera', 'Mirrorless, dengan lensa', 'Baik, ada goresan kecil', 3000000, 30)", [rizky]);
  await call("customer", "select public.send_my_message($1, 'Apakah hari Sabtu buka?')", [rizky]);
  await call("cashier", "select public.reply_customer($1, 'Kami buka Senin sampai Jumat, pukul 08.00–16.00.')", [rizky]);
}

if (fresh) { await seed(); markReady(); }

console.log(`\nMODE DEMO — ${fresh ? "data contoh baru dibuat" : "melanjutkan data tersimpan"} di ${DATA_DIR}\nKata sandi akun demo: ${PASSWORD}`);
for (const [role, email] of ACCOUNTS) console.log(`  ${email.padEnd(22)} ${role}`);
console.log("  nasabah@demo.test      nasabah (portal)\n");

const next = fileURLToPath(new URL("../node_modules/next/dist/bin/next", import.meta.url));
const app = spawn(process.execPath, [next, "dev", "-p", String(APP_PORT)], {
  stdio: "inherit",
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${API_PORT}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: "demo", NEXT_DIST_DIR: ".next-demo" },
});
app.on("exit", async (code) => { await close(); process.exit(code ?? 0); });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => app.kill());
