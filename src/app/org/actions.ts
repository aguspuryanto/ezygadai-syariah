"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/org";
import { field, rpcError, type FormState } from "@/lib/form";

// Otorisasi ditegakkan di dalam fungsi RPC (lihat migrasi 0002).

export async function createOrganization(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("create_organization", { org_name: field(form, "name") });
  if (error) return { error: rpcError(error) };
  redirect(`/org/${data}`);
}

export async function acceptInvitation(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("accept_invitation", { invitation_id: field(form, "id") });
  if (error) return { error: rpcError(error) };
  redirect(`/org/${data}`);
}

export async function inviteMember(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("invite_member", {
    org_id: field(form, "org_id"), invite_email: field(form, "email"), invite_role: field(form, "role"),
  });
  if (error) return { error: rpcError(error) };
  revalidatePath("/org/[slug]/anggota", "page");
  return { success: "Undangan dibuat. Minta yang bersangkutan mendaftar atau masuk dengan email tersebut." };
}

export async function cancelInvitation(_: FormState, form: FormData): Promise<FormState> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("cancel_invitation", { invitation_id: field(form, "id") });
  if (error) return { error: rpcError(error) };
  revalidatePath("/org/[slug]/anggota", "page");
  return {};
}

async function setRole(form: FormData, role: string | null): Promise<FormState> {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("set_member_role", {
    org_id: field(form, "org_id"), target_user: field(form, "user_id"), new_role: role,
  });
  if (error) return { error: rpcError(error) };
  revalidatePath("/org/[slug]", "layout");
  return { success: "Tersimpan." };
}

export async function changeRole(_: FormState, form: FormData): Promise<FormState> {
  const role = field(form, "role");
  // null berarti mengeluarkan anggota, jadi jangan sampai terkirim dari sini.
  return role ? setRole(form, role) : { error: "Pilih peran." };
}

export async function removeMember(_: FormState, form: FormData): Promise<FormState> {
  return setRole(form, null);
}
