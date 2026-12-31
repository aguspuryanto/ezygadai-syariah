-- Tahap 3: registrasi nasabah, barang jaminan & penaksiran, penentuan pembiayaan.
-- Jalankan setelah 0002.
begin;

-- ---------------------------------------------------------------------------
-- 1. Nomor urut per perusahaan
-- ---------------------------------------------------------------------------
create table public.org_counters (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null,
  last_value bigint not null,
  primary key (organization_id, kind)
);
alter table public.org_counters enable row level security;
revoke all on public.org_counters from anon, authenticated;

create or replace function public.next_org_number(org_id uuid, counter_kind text)
returns text language plpgsql security definer set search_path = ''
as $$
declare n bigint;
begin
  insert into public.org_counters as c (organization_id, kind, last_value) values (org_id, counter_kind, 1)
  on conflict (organization_id, kind) do update set last_value = c.last_value + 1
  returning c.last_value into n;
  return lpad(n::text, greatest(5, length(n::text)), '0');
end $$;

-- ---------------------------------------------------------------------------
-- 2. Nasabah
-- ---------------------------------------------------------------------------
alter table public.customers
  add column email text,
  add column birth_date date,
  add column identity_verified_at timestamptz,
  add column identity_verified_by uuid references auth.users(id) on delete set null;
-- not valid: data lama tidak diperiksa, data baru wajib sesuai.
alter table public.customers
  add constraint customers_nik_format check (nik ~ '^[0-9]{16}$') not valid,
  add constraint customers_phone_format check (phone ~ '^\+?[0-9]{8,15}$') not valid,
  add constraint customers_name_length check (char_length(btrim(full_name)) between 2 and 120) not valid;

create or replace function public.customers_before_write()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.customer_code is null then
      new.customer_code := 'N-' || public.next_org_number(new.organization_id, 'customer');
    end if;
  elsif (new.full_name, new.nik, new.birth_date) is distinct from (old.full_name, old.nik, old.birth_date) then
    -- Identitas berubah: petugas harus mencocokkan ulang dengan KTP.
    new.identity_verified_at := null;
    new.identity_verified_by := null;
  end if;
  return new;
end $$;
create trigger customers_before_write before insert or update on public.customers
  for each row execute function public.customers_before_write();

create or replace function public.verify_customer_identity(target_customer uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare c public.customers;
begin
  select * into c from public.customers where id = target_customer for update;
  if c.id is null or not public.has_org_role(c.organization_id, '{owner,admin,appraiser,cashier}') then
    raise exception 'Nasabah tidak ditemukan atau Anda tidak berwenang.' using errcode = '42501';
  end if;
  if c.nik is null or c.birth_date is null then
    raise exception 'Lengkapi NIK dan tanggal lahir sebelum verifikasi.' using errcode = '22023';
  end if;
  update public.customers set identity_verified_at = now(), identity_verified_by = auth.uid() where id = c.id;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Barang jaminan dan penaksiran
-- ---------------------------------------------------------------------------
-- FK satu kolom ini sudah tercakup FK gabungan dari 0002.
alter table public.collaterals drop constraint collaterals_customer_id_fkey;
alter table public.pledges drop constraint pledges_collateral_id_fkey;
alter table public.payments drop constraint payments_pledge_id_fkey;

alter table public.collaterals add unique (organization_id, id);
comment on column public.collaterals.photo_paths is
  'Tidak dipakai. Foto dibaca dari bucket collateral-photos/{organization_id}/{collateral_id}/.';
comment on column public.collaterals.estimated_value is
  'Taksiran terakhir; hanya diubah oleh record_appraisal().';

create table public.appraisals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  collateral_id uuid not null,
  market_value numeric(18,2) not null check (market_value > 0),
  appraised_value numeric(18,2) not null check (appraised_value > 0),
  notes text,
  appraised_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (appraised_value <= market_value),
  foreign key (organization_id, collateral_id) references public.collaterals (organization_id, id)
);
create index appraisals_collateral_idx on public.appraisals (collateral_id, created_at desc);
alter table public.appraisals enable row level security;
create policy "members read appraisals" on public.appraisals for select to authenticated
  using (public.is_org_member(organization_id));

-- ---------------------------------------------------------------------------
-- 4. Kebijakan dan pengajuan pembiayaan
-- ---------------------------------------------------------------------------
create table public.financing_policies (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  category public.collateral_category not null,
  max_percent numeric(5,2) not null check (max_percent > 0 and max_percent <= 100),
  max_tenor_days int not null check (max_tenor_days between 1 and 3650),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (organization_id, category)
);
alter table public.financing_policies enable row level security;
create policy "members read financing policies" on public.financing_policies for select to authenticated
  using (public.is_org_member(organization_id));

-- Pengajuan adalah pledge berstatus 'draft'. Persetujuan disimpan terpisah;
-- status baru menjadi 'active' setelah akad dan pencairan (tahap berikutnya).
alter table public.pledges
  add column tenor_days int check (tenor_days > 0),
  add column approval_status text check (approval_status in ('pending', 'approved', 'rejected')),
  add column decided_by uuid references auth.users(id) on delete set null,
  add column decided_at timestamptz,
  add column decision_notes text;

-- Satu barang hanya boleh menjadi jaminan satu pembiayaan berjalan.
create unique index pledges_one_open_per_collateral on public.pledges (collateral_id)
  where status in ('draft', 'active', 'due', 'auction_process');

-- Terkunci sejak pembiayaan disetujui sampai selesai.
create or replace function public.collateral_locked(target_collateral uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.pledges p where p.collateral_id = target_collateral
      and (p.status in ('active', 'due', 'auction_process')
        or (p.status = 'draft' and p.approval_status = 'approved'))
  )
$$;

create or replace function public.collaterals_before_update()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (new.category, new.name, new.description, new.condition_notes, new.metadata, new.estimated_value)
     is distinct from
     (old.category, old.name, old.description, old.condition_notes, old.metadata, old.estimated_value)
     and public.collateral_locked(old.id) then
    raise exception 'Barang sedang dijaminkan sehingga tidak dapat diubah.' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger collaterals_before_update before update on public.collaterals
  for each row execute function public.collaterals_before_update();

create or replace function public.record_appraisal(
  target_collateral uuid, market numeric, appraised numeric, appraisal_notes text)
returns void language plpgsql security definer set search_path = ''
as $$
declare c public.collaterals;
begin
  select * into c from public.collaterals where id = target_collateral for update;
  if c.id is null or not public.has_org_role(c.organization_id, '{owner,admin,appraiser}') then
    raise exception 'Barang tidak ditemukan atau Anda tidak berwenang menaksir.' using errcode = '42501';
  end if;
  if public.collateral_locked(c.id) then
    raise exception 'Barang sedang dijaminkan sehingga tidak dapat ditaksir ulang.' using errcode = '22023';
  end if;
  if market is null or appraised is null or appraised <= 0 or appraised > market then
    raise exception 'Nilai taksiran harus lebih dari 0 dan tidak melebihi harga pasar.' using errcode = '22023';
  end if;
  insert into public.appraisals (organization_id, collateral_id, market_value, appraised_value, notes, appraised_by, created_at)
  values (c.organization_id, c.id, market, appraised, nullif(btrim(appraisal_notes), ''), auth.uid(), clock_timestamp());
  update public.collaterals set estimated_value = appraised where id = c.id;
end $$;

create or replace function public.set_financing_policy(
  org_id uuid, policy_category public.collateral_category, percent numeric, tenor int)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_org_role(org_id, '{owner,admin}') then
    raise exception 'Anda tidak berwenang mengubah kebijakan.' using errcode = '42501';
  end if;
  if percent is null or percent <= 0 or percent > 100 or tenor is null or tenor not between 1 and 3650 then
    raise exception 'Persentase harus 0–100 dan jangka waktu 1–3650 hari.' using errcode = '22023';
  end if;
  insert into public.financing_policies (organization_id, category, max_percent, max_tenor_days, updated_by)
  values (org_id, policy_category, percent, tenor, auth.uid())
  on conflict (organization_id, category) do update
    set max_percent = excluded.max_percent, max_tenor_days = excluded.max_tenor_days,
        updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Memeriksa pengajuan terhadap taksiran dan kebijakan TERKINI; mengembalikan taksiran.
create or replace function public.check_financing(c public.collaterals, amount numeric, tenor int)
returns numeric language plpgsql stable security definer set search_path = ''
as $$
declare
  value numeric;
  pol public.financing_policies;
begin
  if not exists (select 1 from public.customers x where x.id = c.customer_id and x.identity_verified_at is not null) then
    raise exception 'Identitas nasabah belum diverifikasi.' using errcode = '22023';
  end if;
  select a.appraised_value into value from public.appraisals a
    where a.collateral_id = c.id order by a.created_at desc limit 1;
  if value is null then raise exception 'Barang belum ditaksir.' using errcode = '22023'; end if;
  select * into pol from public.financing_policies p
    where p.organization_id = c.organization_id and p.category = c.category;
  if pol.category is null then
    raise exception 'Kebijakan pembiayaan untuk kategori ini belum diatur.' using errcode = '22023';
  end if;
  if amount is null or amount <= 0 or amount > floor(value * pol.max_percent / 100) then
    raise exception 'Nilai pembiayaan harus lebih dari 0 dan tidak melebihi batas kebijakan.' using errcode = '22023';
  end if;
  if tenor is null or tenor < 1 or tenor > pol.max_tenor_days then
    raise exception 'Jangka waktu harus 1–% hari sesuai kebijakan.', pol.max_tenor_days using errcode = '22023';
  end if;
  return value;
end $$;

create or replace function public.propose_financing(
  target_collateral uuid, amount numeric, tenor int, proposal_notes text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  c public.collaterals;
  value numeric;
  today date := (now() at time zone 'Asia/Jakarta')::date;
  new_id uuid;
begin
  select * into c from public.collaterals where id = target_collateral for update;
  if c.id is null or not public.has_org_role(c.organization_id, '{owner,admin,appraiser}') then
    raise exception 'Barang tidak ditemukan atau Anda tidak berwenang mengajukan.' using errcode = '42501';
  end if;
  if exists (select 1 from public.pledges p where p.collateral_id = c.id
             and p.status in ('draft', 'active', 'due', 'auction_process')) then
    raise exception 'Barang ini masih memiliki pembiayaan berjalan.' using errcode = '22023';
  end if;
  value := public.check_financing(c, amount, tenor);
  insert into public.pledges (organization_id, customer_id, collateral_id, pledge_number, principal_amount,
    appraisal_value, tenor_days, start_date, due_date, status, approval_status, notes, created_by)
  values (c.organization_id, c.customer_id, c.id,
    'EG-' || extract(year from today)::int || '-' || public.next_org_number(c.organization_id, 'pledge'),
    amount, value, tenor, today, today + tenor, 'draft', 'pending', nullif(btrim(proposal_notes), ''), auth.uid())
  returning id into new_id;
  return new_id;
end $$;

-- decision: 'approved', 'rejected', atau 'cancelled'.
-- Penaksir hanya dapat membatalkan pengajuannya sendiri yang belum diputuskan.
create or replace function public.decide_financing(target_pledge uuid, decision text, reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  p public.pledges;
  c public.collaterals;
  value numeric;
  manager boolean;
  why text := nullif(btrim(reason), '');
begin
  -- Kunci barang dulu, lalu pengajuan: urutan yang sama dengan fungsi lain.
  select x.* into c from public.collaterals x join public.pledges y on y.collateral_id = x.id
    where y.id = target_pledge for update of x;
  select * into p from public.pledges where id = target_pledge for update;
  manager := public.has_org_role(p.organization_id, '{owner,admin}');
  if p.id is null or not (manager or (decision = 'cancelled' and p.approval_status = 'pending'
      and p.created_by = auth.uid() and public.has_org_role(p.organization_id, '{appraiser}'))) then
    raise exception 'Pengajuan tidak ditemukan atau Anda tidak berwenang.' using errcode = '42501';
  end if;
  if p.status <> 'draft' then
    raise exception 'Pengajuan ini sudah tidak dapat diubah.' using errcode = '22023';
  end if;
  if decision in ('approved', 'rejected') and p.approval_status is distinct from 'pending' then
    raise exception 'Pengajuan ini sudah diputuskan.' using errcode = '22023';
  end if;
  if decision = 'approved' then
    value := public.check_financing(c, p.principal_amount, p.tenor_days);
    update public.pledges set approval_status = 'approved', appraisal_value = value,
      decided_by = auth.uid(), decided_at = now(), decision_notes = why where id = p.id;
  elsif decision = 'rejected' then
    if why is null then raise exception 'Alasan penolakan wajib diisi.' using errcode = '22023'; end if;
    update public.pledges set approval_status = 'rejected', status = 'cancelled',
      decided_by = auth.uid(), decided_at = now(), decision_notes = why where id = p.id;
  elsif decision = 'cancelled' then
    update public.pledges set status = 'cancelled', decided_by = auth.uid(), decided_at = now(),
      decision_notes = coalesce(why, decision_notes) where id = p.id;
  else
    raise exception 'Keputusan tidak valid.' using errcode = '22023';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Tampilan daftar (security_invoker: RLS pemanggil tetap berlaku)
-- ---------------------------------------------------------------------------
create view public.collateral_list with (security_invoker = true) as
  select g.id, g.organization_id, g.customer_id, g.category, g.name, g.description, g.condition_notes,
    g.estimated_value, g.created_at, c.full_name as customer_name, c.identity_verified_at
  from public.collaterals g join public.customers c on c.id = g.customer_id;

create view public.financing_list with (security_invoker = true) as
  select p.id, p.organization_id, p.customer_id, p.collateral_id, p.pledge_number, p.principal_amount,
    p.appraisal_value, p.tenor_days, p.status, p.approval_status, p.decision_notes, p.notes, p.created_by,
    p.created_at, c.full_name as customer_name, g.name as collateral_name, g.category
  from public.pledges p
  join public.customers c on c.id = p.customer_id
  join public.collaterals g on g.id = p.collateral_id;

-- ---------------------------------------------------------------------------
-- 6. Hak akses: kolom hasil proses hanya diubah lewat fungsi di atas
-- ---------------------------------------------------------------------------
drop policy "appraisers add draft pledges" on public.pledges;
drop policy "appraisers update draft pledges" on public.pledges;
drop policy "managers update pledges" on public.pledges;
drop policy "managers delete draft pledges" on public.pledges;
revoke insert, update, delete on public.pledges from authenticated;

revoke insert, update on public.customers, public.collaterals from authenticated;
grant insert (organization_id, full_name, nik, phone, email, address, birth_date),
      update (full_name, nik, phone, email, address, birth_date) on public.customers to authenticated;
grant insert (organization_id, customer_id, category, name, description, condition_notes, metadata),
      update (category, name, description, condition_notes, metadata) on public.collaterals to authenticated;

revoke all on public.appraisals, public.financing_policies, public.collateral_list, public.financing_list
  from anon, authenticated;
grant select on public.appraisals, public.financing_policies, public.collateral_list, public.financing_list
  to authenticated;

revoke execute on function
  public.next_org_number(uuid, text), public.customers_before_write(), public.collaterals_before_update(),
  public.check_financing(public.collaterals, numeric, int)
from public, anon, authenticated;
revoke execute on function
  public.collateral_locked(uuid), public.verify_customer_identity(uuid),
  public.record_appraisal(uuid, numeric, numeric, text),
  public.set_financing_policy(uuid, public.collateral_category, numeric, int),
  public.propose_financing(uuid, numeric, int, text), public.decide_financing(uuid, text, text)
from public, anon, authenticated;
grant execute on function
  public.verify_customer_identity(uuid), public.record_appraisal(uuid, numeric, numeric, text),
  public.set_financing_policy(uuid, public.collateral_category, numeric, int),
  public.propose_financing(uuid, numeric, int, text), public.decide_financing(uuid, text, text)
to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Foto barang: bucket privat, path {organization_id}/{collateral_id}/{berkas}
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('collateral-photos', 'collateral-photos', false, 10485760, '{image/jpeg,image/png,image/webp}');

create or replace function public.can_access_collateral_photo(object_name text, for_write boolean)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare
  org uuid;
  item uuid;
begin
  if object_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[^/]+$' then
    return false;
  end if;
  org := split_part(object_name, '/', 1)::uuid;
  item := split_part(object_name, '/', 2)::uuid;
  if not exists (select 1 from public.collaterals g where g.id = item and g.organization_id = org) then
    return false;
  end if;
  if not for_write then return public.is_org_member(org); end if;
  return public.has_org_role(org, '{owner,admin,appraiser}') and not public.collateral_locked(item);
end $$;
revoke execute on function public.can_access_collateral_photo(text, boolean) from public, anon;
grant execute on function public.can_access_collateral_photo(text, boolean) to authenticated;

create policy "members view collateral photos" on storage.objects for select to authenticated
  using (bucket_id = 'collateral-photos' and public.can_access_collateral_photo(name, false));
create policy "appraisers add collateral photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'collateral-photos' and public.can_access_collateral_photo(name, true));
create policy "appraisers delete collateral photos" on storage.objects for delete to authenticated
  using (bucket_id = 'collateral-photos' and public.can_access_collateral_photo(name, true));

commit;
