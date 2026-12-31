import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import AuthShell from "@/components/auth-shell";
import { CustomerFields } from "@/components/fields";
import { joinOrganization } from "@/app/nasabah/actions";
import { requireUser } from "@/lib/org";

export default async function JoinPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("portal_organization", { org_slug: slug });
  if (error) throw new Error("Gagal memuat perusahaan.");
  if (!data) notFound();
  return (
    <AuthShell title={`Daftar di ${data}`} subtitle="Isi sesuai KTP. Petugas akan mencocokkannya dengan KTP asli sebelum pencairan.">
      <ActionForm action={joinOrganization} submit="Daftar sebagai nasabah">
        <input type="hidden" name="slug" value={slug} />
        <CustomerFields />
      </ActionForm>
    </AuthShell>
  );
}
