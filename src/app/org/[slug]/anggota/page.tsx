import { notFound } from "next/navigation";
import ActionForm from "@/components/action-form";
import { cancelInvitation, changeRole, inviteMember, removeMember } from "@/app/org/actions";
import { getOrg } from "@/lib/org";
import { ROLE_LABEL, assignableRoles, isManager, type Role } from "@/lib/roles";

type Member = { user_id: string; full_name: string; email: string; role: Role };
type Invitation = { id: string; email: string; role: Role; expires_at: string };

export default async function MembersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { supabase, org, role, user } = await getOrg((await params).slug);
  if (!isManager(role)) notFound();
  const [memberResult, inviteResult] = await Promise.all([
    supabase.rpc("list_org_members", { org_id: org.id }),
    supabase.from("organization_invitations").select("id,email,role,expires_at").eq("organization_id", org.id).order("created_at"),
  ]);
  if (memberResult.error || inviteResult.error) throw new Error("Gagal memuat anggota.");
  const members = (memberResult.data ?? []) as Member[];
  const invitations = inviteResult.data as Invitation[];
  const invitable = assignableRoles(role);
  const roles: Role[] = role === "owner" ? ["owner", ...invitable] : invitable;
  const canManage = (target: Role) => role === "owner" || !isManager(target);
  const options = (list: Role[]) => list.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>);

  return (
    <>
      <h1 className="text-2xl font-bold">Anggota</h1>
      <p className="mt-1 text-sm text-slate-500">Atur siapa yang dapat mengakses {org.name}.</p>

      <section className="card mt-6 p-5">
        <h2 className="mb-4 font-bold">Undang anggota</h2>
        <ActionForm action={inviteMember} submit="Undang" reset className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="org_id" value={org.id} />
          <label className="label min-w-60 flex-1">Email<input className="input" name="email" type="email" required /></label>
          <label className="label">Peran<select className="input" name="role" defaultValue="viewer">{options(invitable)}</select></label>
        </ActionForm>
      </section>

      <section className="card mt-5 divide-y divide-slate-100">
        {members.map((m) => (
          <div key={m.user_id} className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div className="min-w-0"><div className="font-semibold">{m.full_name || m.email}{m.user_id === user.id && " (Anda)"}</div><div className="truncate text-sm text-slate-500">{m.email}</div></div>
            {canManage(m.role) ? (
              <div className="flex flex-wrap items-center gap-2">
                <ActionForm key={m.role} action={changeRole} submit="Simpan" buttonClass="btn-secondary" className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="org_id" value={org.id} /><input type="hidden" name="user_id" value={m.user_id} />
                  <select aria-label={`Peran ${m.email}`} className="input !mt-0 !w-auto" name="role" defaultValue={m.role}>{options(roles)}</select>
                </ActionForm>
                <ActionForm action={removeMember} submit="Keluarkan" buttonClass="btn-secondary text-red-700" className="flex flex-wrap items-center gap-2" confirm={`Keluarkan ${m.email} dari ${org.name}?`}>
                  <input type="hidden" name="org_id" value={org.id} /><input type="hidden" name="user_id" value={m.user_id} />
                </ActionForm>
              </div>
            ) : <span className="text-sm text-slate-500">{ROLE_LABEL[m.role]}</span>}
          </div>
        ))}
      </section>

      {invitations.length > 0 && (
        <section className="card mt-5 divide-y divide-slate-100">
          <h2 className="p-5 font-bold">Undangan tertunda</h2>
          {invitations.map((inv) => (
            <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div><div className="font-semibold">{inv.email}</div><div className="text-sm text-slate-500">{ROLE_LABEL[inv.role]} · {new Date(inv.expires_at) < new Date() ? "kedaluwarsa" : `berlaku hingga ${new Date(inv.expires_at).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" })}`}</div></div>
              {canManage(inv.role) && <ActionForm action={cancelInvitation} submit="Batalkan" buttonClass="btn-secondary" className="flex items-center gap-2"><input type="hidden" name="id" value={inv.id} /></ActionForm>}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
