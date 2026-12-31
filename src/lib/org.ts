import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/roles";

export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
});

export const getOrg = cache(async (slug: string) => {
  const { supabase, user } = await requireUser();
  const { data: org, error } = await supabase
    .from("organizations").select("id,name,slug").eq("slug", slug).maybeSingle();
  if (error) throw new Error("Gagal memuat perusahaan.");
  if (!org) notFound();
  const { data: member, error: memberError } = await supabase
    .from("organization_members").select("role")
    .eq("organization_id", org.id).eq("user_id", user.id).maybeSingle();
  if (memberError) throw new Error("Gagal memuat keanggotaan.");
  if (!member) notFound();
  return { supabase, user, org: org as { id: string; name: string; slug: string }, role: member.role as Role };
});
