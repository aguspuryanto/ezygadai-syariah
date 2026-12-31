"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { field, type FormState } from "@/lib/form";
import { NEXT_COOKIE, safePath } from "@/lib/next-path";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "Email atau kata sandi salah.",
  email_not_confirmed: "Email belum dikonfirmasi. Periksa kotak masuk Anda.",
  weak_password: "Kata sandi terlalu lemah.",
  user_already_exists: "Email ini sudah terdaftar. Silakan masuk.",
  email_address_invalid: "Alamat email tidak valid.",
  over_request_rate_limit: "Terlalu banyak percobaan. Coba lagi nanti.",
  over_email_send_rate_limit: "Terlalu banyak email dikirim. Coba lagi nanti.",
};

function authError(error: { code?: string; message: string }): FormState {
  const known = error.code && MESSAGES[error.code];
  if (!known) console.error("Auth gagal:", error.code, error.message);
  return { error: known || "Tidak dapat memproses permintaan. Silakan coba lagi." };
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: field(form, "email").trim(),
    password: field(form, "password"),
  });
  if (error) return authError(error);
  redirect(safePath(field(form, "tujuan")) ?? "/org");
}

export async function signup(_: FormState, form: FormData): Promise<FormState> {
  const fullName = field(form, "full_name").trim();
  const password = field(form, "password");
  if (!fullName) return { error: "Nama lengkap wajib diisi." };
  if (password.length < 8) return { error: "Kata sandi minimal 8 karakter." };
  const origin = (await headers()).get("origin");
  const next = safePath(field(form, "tujuan"));
  // Tautan konfirmasi dibuka di browser yang sama, jadi tujuan cukup disimpan di cookie.
  const store = await cookies();
  if (next) store.set(NEXT_COOKIE, next, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 86400 });
  else store.delete(NEXT_COOKIE);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: field(form, "email").trim(),
    password,
    options: {
      data: { full_name: fullName },
      emailRedirectTo: origin ? `${origin}/auth/callback` : undefined,
    },
  });
  if (error) return authError(error);
  if (data.session) redirect(next ?? "/org");
  return { success: "Periksa email Anda dan klik tautan konfirmasi untuk mengaktifkan akun." };
}

async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
}

export async function logout() {
  await signOut();
  redirect("/login");
}

export async function logoutCustomer() {
  await signOut();
  redirect("/nasabah/masuk");
}
