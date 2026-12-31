-- Tahap 2: onboarding perusahaan, undangan anggota, dan RLS berbasis peran.
-- Jalankan setelah 0001. Seluruh isi berjalan dalam satu transaksi.
begin;

-- ---------------------------------------------------------------------------
-- 1. Profil dibuat otomatis untuk setiap akun
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data->>'full_name', ''), 120))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

insert into public.profiles (id, full_name)
select id, left(coalesce(raw_user_meta_data->>'full_name', ''), 120) from auth.users
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Relasi tidak boleh melintasi tenant
--    Gagal di sini berarti ada data lama yang merujuk ke tenant/nasabah lain.
-- ---------------------------------------------------------------------------
alter table public.customers add unique (organization_id, id);
alter table public.collaterals add unique (organization_id, customer_id, id);
alter table public.pledges add unique (organization_id, id);

alter table public.collaterals add constraint collaterals_customer_same_org
  foreign key (organization_id, customer_id) references public.customers (organization_id, id);
-- Barang harus milik nasabah yang sama dengan nasabah pada akad.
alter table public.pledges add constraint pledges_collateral_same_customer
  foreign key (organization_id, customer_id, collateral_id)
  references public.collaterals (organization_id, customer_id, id);
alter table public.payments add constraint payments_pledge_same_org
  foreign key (organization_id, pledge_id) references public.pledges (organization_id, id);

-- ---------------------------------------------------------------------------
-- 3. Pemeriksaan peran
-- ---------------------------------------------------------------------------
create or replace function public.has_org_role(org_id uuid, allowed public.member_role[])
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = org_id and m.user_id = auth.uid() and m.role = any (allowed)
  )
$$;

-- ---------------------------------------------------------------------------
-- 4. Undangan anggota
-- ---------------------------------------------------------------------------
create table public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  role public.member_role not null check (role <> 'owner'),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  unique (organization_id, email)
);
alter table public.organization_invitations enable row level security;

-- ---------------------------------------------------------------------------
-- 5. RPC: satu-satunya jalan mengubah keanggotaan
-- ---------------------------------------------------------------------------
create or replace function public.create_organization(org_name text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  clean text := btrim(org_name);
  new_slug text;
  new_id uuid;
begin
  if auth.uid() is null then raise exception 'Anda harus login.' using errcode = '42501'; end if;
  if clean is null or char_length(clean) not between 3 and 100 then
    raise exception 'Nama perusahaan harus 3–100 karakter.' using errcode = '22023';
  end if;
  new_slug := btrim(left(regexp_replace(lower(clean), '[^a-z0-9]+', '-', 'g'), 40), '-');
  new_slug := coalesce(nullif(new_slug, ''), 'org') || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  insert into public.organizations (name, slug) values (clean, new_slug) returning id into new_id;
  insert into public.organization_members (organization_id, user_id, role)
  values (new_id, auth.uid(), 'owner');
  return new_slug;
end $$;

create or replace function public.invite_member(org_id uuid, invite_email text, invite_role public.member_role)
returns void language plpgsql security definer set search_path = ''
as $$
declare clean text := lower(btrim(invite_email));
begin
  if not public.has_org_role(org_id, '{owner,admin}') then
    raise exception 'Anda tidak berwenang mengundang anggota.' using errcode = '42501';
  end if;
  if invite_role is null or invite_role = 'owner' then
    raise exception 'Peran undangan tidak valid.' using errcode = '22023';
  end if;
  if invite_role = 'admin' and not public.has_org_role(org_id, '{owner}') then
    raise exception 'Hanya pemilik yang dapat mengundang admin.' using errcode = '42501';
  end if;
  if clean is null or clean !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Alamat email tidak valid.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.organization_members m join auth.users u on u.id = m.user_id
    where m.organization_id = org_id and lower(u.email) = clean
  ) then
    raise exception 'Email tersebut sudah menjadi anggota.' using errcode = '23505';
  end if;
  -- Admin tidak boleh menimpa undangan admin yang dibuat pemilik.
  if not public.has_org_role(org_id, '{owner}') and exists (
    select 1 from public.organization_invitations i
    where i.organization_id = org_id and i.email = clean and i.role = 'admin'
  ) then
    raise exception 'Undangan ini hanya dapat diubah pemilik.' using errcode = '42501';
  end if;
  insert into public.organization_invitations (organization_id, email, role, invited_by)
  values (org_id, clean, invite_role, auth.uid())
  on conflict (organization_id, email) do update
    set role = excluded.role, invited_by = excluded.invited_by,
        created_at = now(), expires_at = now() + interval '7 days';
end $$;

create or replace function public.cancel_invitation(invitation_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.organization_invitations i
  where i.id = invitation_id
    and (public.has_org_role(i.organization_id, '{owner}')
      or (i.role <> 'admin' and public.has_org_role(i.organization_id, '{admin}')));
  if not found then raise exception 'Undangan tidak ditemukan atau Anda tidak berwenang.' using errcode = '42501'; end if;
end $$;

-- Undangan dicocokkan dengan email akun yang SUDAH terverifikasi.
create or replace function public.my_invitations()
returns table (id uuid, organization_name text, role public.member_role, expires_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select i.id, o.name, i.role, i.expires_at
  from public.organization_invitations i
  join public.organizations o on o.id = i.organization_id
  join auth.users u on lower(u.email) = i.email
  where u.id = auth.uid() and u.email_confirmed_at is not null and i.expires_at > now()
  order by i.created_at desc
$$;

create or replace function public.accept_invitation(invitation_id uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  inv public.organization_invitations;
  org_slug text;
begin
  delete from public.organization_invitations i
  using auth.users u
  where i.id = invitation_id and u.id = auth.uid()
    and u.email_confirmed_at is not null and lower(u.email) = i.email and i.expires_at > now()
  returning i.* into inv;
  if inv.id is null then
    raise exception 'Undangan tidak ditemukan atau sudah kedaluwarsa.' using errcode = '42501';
  end if;
  insert into public.organization_members (organization_id, user_id, role)
  values (inv.organization_id, auth.uid(), inv.role)
  on conflict do nothing;
  select o.slug into org_slug from public.organizations o where o.id = inv.organization_id;
  return org_slug;
end $$;

create or replace function public.list_org_members(org_id uuid)
returns table (user_id uuid, full_name text, email text, role public.member_role, joined_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.user_id, p.full_name, u.email::text, m.role, m.created_at
  from public.organization_members m
  join public.profiles p on p.id = m.user_id
  join auth.users u on u.id = m.user_id
  where m.organization_id = org_id and public.has_org_role(org_id, '{owner,admin}')
  order by m.created_at
$$;

-- new_role = null berarti mengeluarkan anggota.
create or replace function public.set_member_role(org_id uuid, target_user uuid, new_role public.member_role)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  actor public.member_role;
  target public.member_role;
begin
  -- Serialkan perubahan per perusahaan agar dua pemilik tidak saling
  -- menurunkan peran secara bersamaan.
  perform 1 from public.organizations o where o.id = org_id for update;
  select m.role into actor from public.organization_members m
    where m.organization_id = org_id and m.user_id = auth.uid();
  if actor is null or actor not in ('owner', 'admin') then
    raise exception 'Anda tidak berwenang mengubah anggota.' using errcode = '42501';
  end if;
  select m.role into target from public.organization_members m
    where m.organization_id = org_id and m.user_id = target_user;
  if target is null then raise exception 'Anggota tidak ditemukan.' using errcode = 'P0002'; end if;
  if actor = 'admin' and (target in ('owner', 'admin') or new_role in ('owner', 'admin')) then
    raise exception 'Hanya pemilik yang dapat mengatur pemilik atau admin.' using errcode = '42501';
  end if;
  if target = 'owner' and new_role is distinct from 'owner' and (
    select count(*) from public.organization_members m
    where m.organization_id = org_id and m.role = 'owner') = 1 then
    raise exception 'Perusahaan harus memiliki minimal satu pemilik.' using errcode = '23514';
  end if;
  if new_role is null then
    delete from public.organization_members m where m.organization_id = org_id and m.user_id = target_user;
  else
    update public.organization_members m set role = new_role
    where m.organization_id = org_id and m.user_id = target_user;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 6. RLS berbasis peran (menggantikan kebijakan "for all" dari 0001)
-- ---------------------------------------------------------------------------
drop policy "members access customers" on public.customers;
drop policy "members access collateral" on public.collaterals;
drop policy "members access pledges" on public.pledges;
drop policy "members access payments" on public.payments;

create policy "managers update organization" on public.organizations for update to authenticated
  using (public.has_org_role(id, '{owner,admin}')) with check (public.has_org_role(id, '{owner,admin}'));

create policy "managers view invitations" on public.organization_invitations for select to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}'));

create policy "members read customers" on public.customers for select to authenticated
  using (public.is_org_member(organization_id));
create policy "staff add customers" on public.customers for insert to authenticated
  with check (public.has_org_role(organization_id, '{owner,admin,appraiser,cashier}'));
create policy "staff update customers" on public.customers for update to authenticated
  using (public.has_org_role(organization_id, '{owner,admin,appraiser,cashier}'))
  with check (public.has_org_role(organization_id, '{owner,admin,appraiser,cashier}'));
create policy "managers delete customers" on public.customers for delete to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}'));

create policy "members read collaterals" on public.collaterals for select to authenticated
  using (public.is_org_member(organization_id));
create policy "appraisers add collaterals" on public.collaterals for insert to authenticated
  with check (public.has_org_role(organization_id, '{owner,admin,appraiser}'));
create policy "appraisers update collaterals" on public.collaterals for update to authenticated
  using (public.has_org_role(organization_id, '{owner,admin,appraiser}'))
  with check (public.has_org_role(organization_id, '{owner,admin,appraiser}'));
create policy "managers delete collaterals" on public.collaterals for delete to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}'));

-- Penaksir hanya menyiapkan draf; pengaktifan akad oleh pemilik/admin.
create policy "members read pledges" on public.pledges for select to authenticated
  using (public.is_org_member(organization_id));
create policy "appraisers add draft pledges" on public.pledges for insert to authenticated
  with check (status = 'draft' and created_by = auth.uid()
    and public.has_org_role(organization_id, '{owner,admin,appraiser}'));
create policy "appraisers update draft pledges" on public.pledges for update to authenticated
  using (status = 'draft' and public.has_org_role(organization_id, '{appraiser}'))
  with check (status = 'draft' and public.has_org_role(organization_id, '{appraiser}'));
create policy "managers update pledges" on public.pledges for update to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}'))
  with check (public.has_org_role(organization_id, '{owner,admin}'));
create policy "managers delete draft pledges" on public.pledges for delete to authenticated
  using (status = 'draft' and public.has_org_role(organization_id, '{owner,admin}'));

-- Pembayaran hanya bisa ditambah, tidak bisa diubah atau dihapus.
create policy "members read payments" on public.payments for select to authenticated
  using (public.is_org_member(organization_id));
create policy "cashiers add payments" on public.payments for insert to authenticated
  with check (recorded_by = auth.uid()
    and public.has_org_role(organization_id, '{owner,admin,cashier}'));

-- ---------------------------------------------------------------------------
-- 7. Hak akses eksplisit (tidak bergantung pada default proyek Supabase)
-- ---------------------------------------------------------------------------
revoke all on public.organizations, public.profiles, public.organization_members,
  public.organization_invitations, public.customers, public.collaterals,
  public.pledges, public.payments from anon, authenticated;
grant select on public.organizations, public.profiles, public.organization_members,
  public.organization_invitations to authenticated;
grant update (name) on public.organizations to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
grant select, insert, update, delete on public.customers, public.collaterals, public.pledges to authenticated;
grant select, insert on public.payments to authenticated;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function
  public.is_org_member(uuid),
  public.has_org_role(uuid, public.member_role[]),
  public.create_organization(text),
  public.invite_member(uuid, text, public.member_role),
  public.cancel_invitation(uuid),
  public.my_invitations(),
  public.accept_invitation(uuid),
  public.list_org_members(uuid),
  public.set_member_role(uuid, uuid, public.member_role)
from public, anon;
grant execute on function
  public.is_org_member(uuid),
  public.has_org_role(uuid, public.member_role[]),
  public.create_organization(text),
  public.invite_member(uuid, text, public.member_role),
  public.cancel_invitation(uuid),
  public.my_invitations(),
  public.accept_invitation(uuid),
  public.list_org_members(uuid),
  public.set_member_role(uuid, uuid, public.member_role)
to authenticated;

commit;
