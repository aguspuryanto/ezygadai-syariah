"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { customerInput } from "@/lib/customer-input";
import { requireUser } from "@/lib/org";
import { CATEGORIES, CONTRACT_BUCKET, PHOTO_BUCKET, parseRupiah, type Category } from "@/lib/domain";
import { field, rpcError, type FormState } from "@/lib/form";

// Izin dan aturan bisnis ditegakkan di database (migrasi 0002–0006).

const refresh = () => revalidatePath("/org/[slug]", "layout");
const text = (form: FormData, name: string) => field(form, name).trim();
const NOT_ALLOWED = "Data tidak ditemukan atau Anda tidak berwenang.";
const BAD_AMOUNT = "Tulis nominal tanpa desimal, misalnya 8500000 atau 8.500.000.";

// Untuk tulis langsung ke tabel: pesan asli Postgres tidak ditampilkan ke pengguna.
function tableError(error: { code?: string; message: string }): FormState {
  if (error.code === "23505") return { error: "NIK ini sudah terdaftar di perusahaan Anda." };
  if (error.code === "42501") return { error: NOT_ALLOWED };
  if (error.code === "22023") return { error: error.message };
  console.error("Simpan gagal:", error.code, error.message);
  return { error: "Data tidak dapat disimpan. Periksa isian lalu coba lagi." };
}

export async function createCustomer(_: FormState, form: FormData): Promise<FormState> {
  const input = customerInput(form);
  if ("error" in input) return input;
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("customers")
    .insert({ ...input.values, organization_id: field(form, "org_id") }).select("id").single();
  if (error) return tableError(error);
  refresh();
  redirect(`/org/${encodeURIComponent(field(form, "slug"))}/nasabah/${data.id}`);
}

export async function updateCustomer(_: FormState, form: FormData): Promise<FormState> {
  const input = customerInput(form);
  if ("error" in input) return input;
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("customers").update(input.values).eq("id", field(form, "id")).select("id");
  if (error) return tableError(error);
  if (!data.length) return { error: NOT_ALLOWED };
  refresh();
  return { success: "Data nasabah tersimpan." };
}

export async function verifyCustomer(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("verify_customer_identity", { target_customer: field(form, "id") });
  if (error) return { error: rpcError(error) };
  refresh();
  return {};
}

function collateralInput(form: FormData): { error: string } | { values: Record<string, string> } {
  const values = {
    category: field(form, "category"),
    name: text(form, "name"),
    description: text(form, "description"),
    condition_notes: text(form, "condition_notes"),
  };
  if (!CATEGORIES.includes(values.category as Category)) return { error: "Kategori tidak valid." };
  if (!values.name || !values.description || !values.condition_notes) return { error: "Nama, deskripsi, dan kondisi wajib diisi." };
  return { values };
}

export async function createCollateral(_: FormState, form: FormData): Promise<FormState> {
  const input = collateralInput(form);
  if ("error" in input) return input;
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("collaterals")
    .insert({ ...input.values, organization_id: field(form, "org_id"), customer_id: field(form, "customer_id") }).select("id").single();
  if (error) return tableError(error);
  refresh();
  redirect(`/org/${encodeURIComponent(field(form, "slug"))}/jaminan/${data.id}`);
}

export async function updateCollateral(_: FormState, form: FormData): Promise<FormState> {
  const input = collateralInput(form);
  if ("error" in input) return input;
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("collaterals").update(input.values).eq("id", field(form, "id")).select("id");
  if (error) return tableError(error);
  if (!data.length) return { error: NOT_ALLOWED };
  refresh();
  return { success: "Data barang tersimpan." };
}

export async function deletePhoto(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).remove([field(form, "path")]);
  if (error || !data.length) return { error: "Foto tidak dapat dihapus." };
  refresh();
  return {};
}

export async function recordAppraisal(_: FormState, form: FormData): Promise<FormState> {
  const market = parseRupiah(field(form, "market"));
  const appraised = parseRupiah(field(form, "appraised"));
  if (market === null || appraised === null) return { error: BAD_AMOUNT };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("record_appraisal", {
    target_collateral: field(form, "id"), market, appraised, appraisal_notes: field(form, "notes"),
  });
  if (error) return { error: rpcError(error) };
  refresh();
  return { success: "Taksiran dicatat." };
}

export async function savePolicy(_: FormState, form: FormData): Promise<FormState> {
  const percent = text(form, "percent").replace(",", ".");
  const tenor = text(form, "tenor");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(percent) || !/^\d{1,4}$/.test(tenor)) return { error: "Isi persentase dan jumlah hari dengan benar." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("set_financing_policy", {
    org_id: field(form, "org_id"), policy_category: field(form, "category"), percent: Number(percent), tenor: Number(tenor),
  });
  if (error) return { error: rpcError(error) };
  refresh();
  return { success: "Tersimpan." };
}

export async function proposeFinancing(_: FormState, form: FormData): Promise<FormState> {
  const amount = parseRupiah(field(form, "amount"));
  const tenor = text(form, "tenor");
  if (amount === null) return { error: BAD_AMOUNT };
  if (!/^\d{1,4}$/.test(tenor)) return { error: "Jangka waktu tidak valid." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("propose_financing", {
    target_collateral: field(form, "id"), amount, tenor: Number(tenor), proposal_notes: field(form, "notes"),
  });
  if (error) return { error: rpcError(error) };
  refresh();
  return {};
}

export async function decideFinancing(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("decide_financing", {
    target_pledge: field(form, "id"), decision: field(form, "decision"), reason: field(form, "reason"),
  });
  if (error) return { error: rpcError(error) };
  refresh();
  return {};
}

export async function saveUjrah(_: FormState, form: FormData): Promise<FormState> {
  const method = field(form, "method");
  const raw = text(form, "rate");
  // Nominal memakai titik ribuan; persentase memakai koma atau titik desimal.
  const rate = method === "flat" ? parseRupiah(raw) : /^\d{1,3}([.,]\d{1,4})?$/.test(raw) ? Number(raw.replace(",", ".")) : null;
  const period = text(form, "period");
  if (rate === null) return { error: method === "flat" ? BAD_AMOUNT : "Isi persentase, misalnya 0,75." };
  if (!/^\d{1,4}$/.test(period)) return { error: "Jumlah hari per periode tidak valid." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("set_ujrah_policy", {
    org_id: field(form, "org_id"), policy_category: field(form, "category"), method, rate, period_days: Number(period),
  });
  if (error) return { error: rpcError(error) };
  refresh();
  return { success: "Ujrah tersimpan." };
}

export async function publishTemplate(_: FormState, form: FormData): Promise<FormState> {
  const date = field(form, "reviewed_on");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Isi tanggal tinjauan." };
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("publish_contract_template", {
    org_id: field(form, "org_id"), template_kind: field(form, "kind"), template_body: field(form, "body").replace(/\r\n/g, "\n"), reviewer: field(form, "reviewer"), review_date: date,
  });
  if (error) return { error: rpcError(error) };
  refresh();
  return { success: "Templat diterbitkan." };
}

export async function prepareContract(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("prepare_contract", { target_pledge: field(form, "id") });
  if (error) return { error: rpcError(error) };
  refresh();
  return {};
}

export async function deleteContractDocument(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.storage.from(CONTRACT_BUCKET).remove([field(form, "path")]);
  if (error || !data.length) return { error: "Dokumen tidak dapat dihapus." };
  refresh();
  return {};
}

export async function signContract(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("record_contract_signed", { target_contract: field(form, "id") });
  if (error) return { error: rpcError(error) };
  refresh();
  return {};
}

export async function disburse(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("disburse_financing", {
    target_pledge: field(form, "id"), pay_method: field(form, "method"), pay_reference: field(form, "reference"),
  });
  if (error) return { error: rpcError(error) };
  refresh();
  return {};
}

async function runRpc(name: string, args: Record<string, unknown>): Promise<FormState> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc(name, args);
  if (error) return { error: rpcError(error) };
  refresh();
  return {};
}

// Nominal yang dilihat petugas; database menolak bila tagihannya sudah berubah.
const payment = (form: FormData) => ({
  target_pledge: field(form, "id"), expected_total: Number(field(form, "expected")),
  pay_method: field(form, "method"), pay_reference: field(form, "reference"),
});

export async function settle(_: FormState, form: FormData): Promise<FormState> {
  return runRpc("settle_financing", payment(form));
}

export async function confirmProof(_: FormState, form: FormData): Promise<FormState> {
  return runRpc("confirm_payment_proof", { target_proof: field(form, "id") });
}

export async function rejectProof(_: FormState, form: FormData): Promise<FormState> {
  return runRpc("reject_payment_proof", { target_proof: field(form, "id"), reason: field(form, "reason") });
}

export async function savePaymentAccount(_: FormState, form: FormData): Promise<FormState> {
  const result = await runRpc("set_payment_account", {
    org_id: field(form, "org_id"), bank: field(form, "bank"), account: field(form, "account"), holder: field(form, "holder"),
  });
  return result.error ? result : { success: "Rekening tersimpan." };
}

export async function prepareExtension(_: FormState, form: FormData): Promise<FormState> {
  const reduction = parseRupiah(field(form, "reduction"));
  const tenor = text(form, "tenor");
  if (reduction === null) return { error: BAD_AMOUNT };
  if (!/^\d{1,4}$/.test(tenor)) return { error: "Jangka waktu tidak valid." };
  return runRpc("prepare_extension", { target_pledge: field(form, "id"), tenor: Number(tenor), reduction });
}

export async function cancelExtension(_: FormState, form: FormData): Promise<FormState> {
  return runRpc("cancel_extension", { target_pledge: field(form, "id") });
}

export async function completeExtension(_: FormState, form: FormData): Promise<FormState> {
  return runRpc("complete_extension", payment(form));
}

export async function returnCollateral(_: FormState, form: FormData): Promise<FormState> {
  return runRpc("return_collateral", {
    target_pledge: field(form, "id"), receiver: field(form, "receiver"), proxy_name: field(form, "proxy_name"),
    proxy_nik: field(form, "proxy_nik"), letter: field(form, "letter"), item_condition: field(form, "condition"),
  });
}

export async function savePortal(_: FormState, form: FormData): Promise<FormState> {
  const result = await runRpc("set_portal_settings", {
    org_id: field(form, "org_id"), enabled: form.get("enabled") === "on", phone: field(form, "phone"), hours: field(form, "hours"),
  });
  return result.error ? result : { success: "Pengaturan tersimpan." };
}

export async function createPortalCode(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("create_portal_code", { target_customer: field(form, "id") });
  if (error) return { error: rpcError(error) };
  return { success: `Kode: ${data}. Berlaku 7 hari, sekali pakai, dan hanya ditampilkan sekarang. Serahkan langsung kepada nasabah.` };
}

export async function revokePortal(_: FormState, form: FormData): Promise<FormState> {
  return runRpc("revoke_portal_access", { target_customer: field(form, "id") });
}

export async function rejectRequest(_: FormState, form: FormData): Promise<FormState> {
  return runRpc("reject_request", { target_request: field(form, "id"), reason: field(form, "reason") });
}

export async function replyCustomer(_: FormState, form: FormData): Promise<FormState> {
  const result = await runRpc("reply_customer", { target_customer: field(form, "id"), message: field(form, "message") });
  return result.error ? result : { success: "Terkirim." };
}
