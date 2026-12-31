"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cleanPhone, customerInput } from "@/lib/customer-input";
import { CATEGORIES, parseRupiah, type Category } from "@/lib/domain";
import { field, rpcError, type FormState } from "@/lib/form";
import { requireUser } from "@/lib/org";

// Kepemilikan data dan aturan pengajuan ditegakkan di database (migrasi 0006).

const refresh = () => revalidatePath("/nasabah", "layout");
const BAD_AMOUNT = "Tulis nominal tanpa desimal, misalnya 5000000 atau 5.000.000.";

async function call(name: string, args: Record<string, unknown>): Promise<{ error: string } | { data: unknown }> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc(name, args);
  if (error) return { error: rpcError(error) };
  refresh();
  return { data };
}

export async function redeemCode(_: FormState, form: FormData): Promise<FormState> {
  const result = await call("redeem_portal_code", { code: field(form, "code") });
  if ("error" in result) return result;
  redirect("/nasabah");
}

export async function joinOrganization(_: FormState, form: FormData): Promise<FormState> {
  const input = customerInput(form);
  if ("error" in input) return input;
  const result = await call("join_organization", { org_slug: field(form, "slug"), ...input.values, email: input.values.email ?? "" });
  if ("error" in result) return result;
  redirect("/nasabah");
}

export async function submitPledge(_: FormState, form: FormData): Promise<FormState> {
  const amount = parseRupiah(field(form, "amount"));
  const category = field(form, "category"), tenor = field(form, "tenor").trim();
  if (amount === null) return { error: BAD_AMOUNT };
  if (!CATEGORIES.includes(category as Category)) return { error: "Kategori tidak valid." };
  if (!/^\d{1,4}$/.test(tenor)) return { error: "Jangka waktu tidak valid." };
  const result = await call("submit_pledge_request", {
    target_customer: field(form, "customer_id"), item_category: category, item_name: field(form, "name"), item_description: field(form, "description"),
    item_condition: field(form, "condition_notes"), wanted_amount: amount, tenor: Number(tenor),
  });
  if ("error" in result) return result;
  redirect(`/nasabah/pengajuan/${result.data}`);
}

export async function submitExtension(_: FormState, form: FormData): Promise<FormState> {
  const reduction = parseRupiah(field(form, "reduction")), tenor = field(form, "tenor").trim();
  if (reduction === null) return { error: BAD_AMOUNT };
  if (!/^\d{1,4}$/.test(tenor)) return { error: "Jangka waktu tidak valid." };
  const result = await call("submit_extension_request", { target_pledge: field(form, "id"), tenor: Number(tenor), reduction, request_notes: field(form, "notes") });
  return "error" in result ? result : {};
}

export async function cancelRequest(_: FormState, form: FormData): Promise<FormState> {
  const result = await call("cancel_my_request", { target_request: field(form, "id") });
  return "error" in result ? result : {};
}

export async function submitPaymentProof(_: FormState, form: FormData): Promise<FormState> {
  const date = field(form, "paid_on");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Pilih tanggal transfer." };
  const result = await call("submit_payment_proof", {
    target_pledge: field(form, "id"), transfer_date: date, expected_total: Number(field(form, "expected")), sender_info: field(form, "sender"), proof_path: field(form, "path"),
  });
  return "error" in result ? result : {};
}

export async function cancelPaymentProof(_: FormState, form: FormData): Promise<FormState> {
  const result = await call("cancel_my_payment_proof", { target_proof: field(form, "id") });
  return "error" in result ? result : {};
}

export async function sendMessage(_: FormState, form: FormData): Promise<FormState> {
  const result = await call("send_my_message", { target_customer: field(form, "id"), message: field(form, "message") });
  return "error" in result ? result : { success: "Terkirim." };
}

export async function markRead(customerId: string): Promise<void> {
  await call("mark_my_messages_read", { target_customer: customerId });
}

export async function updateContact(_: FormState, form: FormData): Promise<FormState> {
  const result = await call("update_my_contact", {
    target_customer: field(form, "id"), new_phone: cleanPhone(field(form, "phone")), new_email: field(form, "email"), new_address: field(form, "address"),
  });
  return "error" in result ? result : { success: "Kontak tersimpan." };
}
