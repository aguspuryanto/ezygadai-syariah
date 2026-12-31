import Link from "next/link";
import { redirect } from "next/navigation";
import ActionForm from "@/components/action-form";
import AuthShell from "@/components/auth-shell";
import { logout } from "@/app/auth/actions";
import { acceptInvitation, createOrganization } from "@/app/org/actions";
import { getProfiles } from "@/lib/customer";
import { requireUser } from "@/lib/org";
import { ROLE_LABEL, type Role } from "@/lib/roles";

type Invitation = { id: string; organization_name: string; role: Role };

export default async function OrganizationsPage() {
  const { supabase, user } = await requireUser();
  const [orgs, invitations, profiles] = await Promise.all([
    supabase.from("organizations").select("id,name,slug").order("name"),
    supabase.rpc("my_invitations"),
    getProfiles(),
  ]);
  if (orgs.error || invitations.error) throw new Error("Gagal memuat perusahaan.");
  const pending = (invitations.data ?? []) as Invitation[];
  // Akun yang hanya berperan sebagai nasabah langsung ke portalnya.
  if (!orgs.data.length && !pending.length && profiles.length) redirect("/nasabah");

  return (
    <AuthShell title="Perusahaan Anda" subtitle={`Masuk sebagai ${user.email}`}>
      <ul className="space-y-2">
        {orgs.data.map((org) => (
          <li key={org.id}><Link href={`/org/${org.slug}`} className="block rounded-xl border border-slate-200 px-4 py-3 font-semibold hover:border-brand-500">{org.name}</Link></li>
        ))}
      </ul>
      {pending.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 text-sm font-bold">Undangan</h2>
          {pending.map((inv) => (
            <div key={inv.id} className="mb-2 rounded-xl bg-brand-50 p-4">
              <p className="mb-3 text-sm"><b>{inv.organization_name}</b> mengundang Anda sebagai {ROLE_LABEL[inv.role]}.</p>
              <ActionForm action={acceptInvitation} submit="Terima undangan"><input type="hidden" name="id" value={inv.id} /></ActionForm>
            </div>
          ))}
        </section>
      )}
      <section className="mt-6 border-t border-slate-100 pt-6">
        <h2 className="mb-3 text-sm font-bold">Daftarkan perusahaan baru</h2>
        <ActionForm action={createOrganization} submit="Daftarkan perusahaan">
          <label className="label">Nama perusahaan<input className="input" name="name" minLength={3} maxLength={100} required /></label>
        </ActionForm>
      </section>
      <Link href="/nasabah" className="mt-6 block text-sm font-semibold text-brand-700">{profiles.length ? "Buka portal nasabah" : "Saya nasabah"}</Link>
      <form action={logout} className="mt-4"><button className="text-sm font-semibold text-slate-500">Keluar</button></form>
    </AuthShell>
  );
}
