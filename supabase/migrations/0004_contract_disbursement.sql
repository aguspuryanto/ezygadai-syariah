-- Tahap 4: akad syariah (ujrah, templat, tanda tangan) dan pencairan.
-- Jalankan setelah 0003.
begin;

-- ---------------------------------------------------------------------------
-- 1. Tarif ujrah
--    Sengaja TIDAK ada pilihan persentase dari pinjaman: Fatwa DSN-MUI
--    No. 25/DSN-MUI/III/2002 melarang biaya pemeliharaan berdasarkan jumlah pinjaman.
-- ---------------------------------------------------------------------------
alter table public.financing_policies
  add column ujrah_method text check (ujrah_method in ('flat', 'appraisal')),
  add column ujrah_rate numeric(18,4) check (ujrah_rate >= 0),
  add column ujrah_period_days int check (ujrah_period_days between 1 and 3650),
  add constraint ujrah_complete check (num_nulls(ujrah_method, ujrah_rate, ujrah_period_days) in (0, 3)),
  add constraint ujrah_percent check (ujrah_method <> 'appraisal' or ujrah_rate <= 100);

create or replace function public.set_ujrah_policy(
  org_id uuid, policy_category public.collateral_category, method text, rate numeric, period_days int)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.has_org_role(org_id, '{owner,admin}') then
    raise exception 'Anda tidak berwenang mengubah kebijakan.' using errcode = '42501';
  end if;
  if method is null or method not in ('flat', 'appraisal') or rate is null or rate < 0
     or (method = 'appraisal' and rate > 100) or (method = 'flat' and rate <> trunc(rate))
     or period_days is null or period_days not between 1 and 3650 then
    raise exception 'Tarif ujrah tidak valid.' using errcode = '22023';
  end if;
  update public.financing_policies p
    set ujrah_method = method, ujrah_rate = rate, ujrah_period_days = period_days,
        updated_by = auth.uid(), updated_at = now()
    where p.organization_id = org_id and p.category = policy_category;
  if not found then
    raise exception 'Atur batas pembiayaan kategori ini lebih dulu.' using errcode = '22023';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Templat akad: setiap perubahan menjadi versi baru, versi lama tetap utuh
-- ---------------------------------------------------------------------------
create table public.contract_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  version int not null,
  body text not null,
  reviewed_by text not null,
  reviewed_on date not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, version),
  unique (organization_id, id)
);
alter table public.contract_templates enable row level security;
create policy "members read contract templates" on public.contract_templates for select to authenticated
  using (public.is_org_member(organization_id));

create or replace function public.publish_contract_template(
  org_id uuid, template_body text, reviewer text, review_date date)
returns int language plpgsql security definer set search_path = ''
as $$
declare
  known text[] := '{nomor_akad,nama_perusahaan,nama_petugas,nama_nasabah,nik,alamat,telepon,nama_barang,deskripsi_barang,kondisi_barang,taksiran,pembiayaan,ujrah,dasar_ujrah,jangka_waktu,tanggal_akad,jatuh_tempo}';
  required text[] := '{nomor_akad,nama_perusahaan,nama_nasabah,nama_barang,pembiayaan,ujrah,tanggal_akad,jatuh_tempo}';
  used text[];
  bad text;
  next_version int;
begin
  if not public.has_org_role(org_id, '{owner,admin}') then
    raise exception 'Anda tidak berwenang mengubah templat akad.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(reviewer, ''))) not between 3 and 150 or review_date is null
     or review_date > (now() at time zone 'Asia/Jakarta')::date then
    raise exception 'Isi nama peninjau syariah dan tanggal tinjauan yang benar.' using errcode = '22023';
  end if;
  if char_length(coalesce(template_body, '')) not between 50 and 50000 then
    raise exception 'Isi templat harus 50–50.000 karakter.' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct m[1]), '{}') into used
    from regexp_matches(template_body, '\{\{([^{}]*)\}\}', 'g') m;
  select u into bad from unnest(used) u where u <> all (known) limit 1;
  if bad is not null then
    raise exception 'Isian {{%}} tidak dikenal.', bad using errcode = '22023';
  end if;
  select q into bad from unnest(required) q where q <> all (used) limit 1;
  if bad is not null then
    raise exception 'Templat wajib memuat {{%}}.', bad using errcode = '22023';
  end if;
  perform 1 from public.organizations o where o.id = org_id for update;
  select coalesce(max(t.version), 0) + 1 into next_version
    from public.contract_templates t where t.organization_id = org_id;
  insert into public.contract_templates (organization_id, version, body, reviewed_by, reviewed_on, created_by)
  values (org_id, next_version, template_body, btrim(reviewer), review_date, auth.uid());
  return next_version;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Akad: naskah final disimpan apa adanya
-- ---------------------------------------------------------------------------
create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  pledge_id uuid not null,
  template_id uuid not null,
  contract_text text not null,
  ujrah_amount numeric(18,2) not null check (ujrah_amount >= 0),
  ujrah_basis text not null,
  start_date date not null,
  due_date date not null,
  prepared_by uuid references auth.users(id) on delete set null,
  prepared_by_name text not null,
  prepared_at timestamptz not null default now(),
  signed_at timestamptz,
  signed_recorded_by uuid references auth.users(id) on delete set null,
  voided_at timestamptz,
  foreign key (organization_id, pledge_id) references public.pledges (organization_id, id),
  foreign key (organization_id, template_id) references public.contract_templates (organization_id, id)
);
create unique index contracts_one_current on public.contracts (pledge_id) where voided_at is null;
create index contracts_pledge_idx on public.contracts (pledge_id, prepared_at desc);
alter table public.contracts enable row level security;
create policy "members read contracts" on public.contracts for select to authenticated
  using (public.is_org_member(organization_id));

create table public.disbursements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  pledge_id uuid not null unique,
  contract_id uuid not null unique references public.contracts(id),
  receipt_number text not null,
  amount numeric(18,2) not null check (amount > 0),
  method text not null check (method in ('cash', 'transfer')),
  reference text,
  disbursed_by uuid references auth.users(id) on delete set null,
  disbursed_by_name text not null,
  disbursed_at timestamptz not null default now(),
  unique (organization_id, receipt_number),
  check (method = 'cash' or reference is not null),
  foreign key (organization_id, pledge_id) references public.pledges (organization_id, id)
);
alter table public.disbursements enable row level security;
create policy "members read disbursements" on public.disbursements for select to authenticated
  using (public.is_org_member(organization_id));

create or replace function public.format_rupiah(n numeric)
returns text language sql immutable set search_path = ''
as $$ select 'Rp ' || replace(to_char(round(n), 'FM999,999,999,999,999,990'), ',', '.') $$;

create or replace function public.my_display_name()
returns text language sql stable security definer set search_path = ''
as $$
  select coalesce(nullif(btrim(p.full_name), ''), u.email::text)
  from auth.users u left join public.profiles p on p.id = u.id where u.id = auth.uid()
$$;

-- Mengunci dan memeriksa pembiayaan yang sudah disetujui tetapi belum cair.
create or replace function public.lock_approved_pledge(target_pledge uuid)
returns public.pledges language plpgsql security definer set search_path = ''
as $$
declare p public.pledges;
begin
  select * into p from public.pledges where id = target_pledge for update;
  if p.id is null or not public.has_org_role(p.organization_id, '{owner,admin,cashier}') then
    raise exception 'Pembiayaan tidak ditemukan atau Anda tidak berwenang.' using errcode = '42501';
  end if;
  if p.status <> 'draft' or p.approval_status is distinct from 'approved' then
    raise exception 'Pembiayaan belum disetujui atau sudah diproses.' using errcode = '22023';
  end if;
  return p;
end $$;

create or replace function public.prepare_contract(target_pledge uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  p public.pledges;
  c public.customers;
  g public.collaterals;
  pol public.financing_policies;
  tpl public.contract_templates;
  org_name text;
  officer text := public.my_display_name();
  today date := (now() at time zone 'Asia/Jakarta')::date;
  periods int;
  fee numeric;
  basis text;
  body text;
  item record;
  new_id uuid;
begin
  p := public.lock_approved_pledge(target_pledge);
  select * into c from public.customers where id = p.customer_id;
  select * into g from public.collaterals where id = p.collateral_id;
  select o.name into org_name from public.organizations o where o.id = p.organization_id;
  if c.identity_verified_at is null then
    raise exception 'Identitas nasabah belum diverifikasi.' using errcode = '22023';
  end if;
  select * into pol from public.financing_policies x
    where x.organization_id = p.organization_id and x.category = g.category;
  if pol.ujrah_method is null then
    raise exception 'Tarif ujrah untuk kategori ini belum diatur.' using errcode = '22023';
  end if;
  select * into tpl from public.contract_templates t
    where t.organization_id = p.organization_id order by t.version desc limit 1;
  if tpl.id is null then
    raise exception 'Templat akad belum diterbitkan.' using errcode = '22023';
  end if;

  periods := ceil(p.tenor_days::numeric / pol.ujrah_period_days);
  if pol.ujrah_method = 'flat' then
    fee := pol.ujrah_rate * periods;
    basis := public.format_rupiah(pol.ujrah_rate);
  else
    fee := round(p.appraisal_value * pol.ujrah_rate / 100) * periods;
    basis := replace(trim_scale(pol.ujrah_rate)::text, '.', ',') || '% dari nilai taksiran';
  end if;
  basis := basis || ' per ' || pol.ujrah_period_days || ' hari × ' || periods || ' periode';

  body := tpl.body;
  for item in select * from (values
    ('nomor_akad', p.pledge_number), ('nama_perusahaan', org_name), ('nama_petugas', officer),
    ('nama_nasabah', c.full_name), ('nik', c.nik), ('alamat', c.address), ('telepon', c.phone),
    ('nama_barang', g.name), ('deskripsi_barang', g.description), ('kondisi_barang', g.condition_notes),
    ('taksiran', public.format_rupiah(p.appraisal_value)), ('pembiayaan', public.format_rupiah(p.principal_amount)),
    ('ujrah', public.format_rupiah(fee)), ('dasar_ujrah', basis), ('jangka_waktu', p.tenor_days || ' hari'),
    ('tanggal_akad', to_char(today, 'DD-MM-YYYY')), ('jatuh_tempo', to_char(today + p.tenor_days, 'DD-MM-YYYY'))
  ) as v(k, val) loop
    -- Kurung kurawal pada data dibuang agar tidak dianggap isian templat.
    body := replace(body, '{{' || item.k || '}}', coalesce(nullif(translate(item.val, '{}', ''), ''), '-'));
  end loop;

  update public.contracts set voided_at = now() where pledge_id = p.id and voided_at is null;
  insert into public.contracts (organization_id, pledge_id, template_id, contract_text, ujrah_amount, ujrah_basis,
    start_date, due_date, prepared_by, prepared_by_name, prepared_at)
  values (p.organization_id, p.id, tpl.id, body, fee, basis, today, today + p.tenor_days, auth.uid(), officer, clock_timestamp())
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.contract_has_document(c public.contracts)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from storage.objects o where o.bucket_id = 'contract-documents'
    and starts_with(o.name, c.organization_id || '/' || c.id || '/'))
$$;

-- Dipanggil setelah kedua pihak menandatangani dan pindaiannya diunggah.
create or replace function public.record_contract_signed(target_contract uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  p public.pledges;
  k public.contracts;
begin
  p := public.lock_approved_pledge((select x.pledge_id from public.contracts x where x.id = target_contract));
  select * into k from public.contracts where id = target_contract for update;
  if k.voided_at is not null or k.signed_at is not null then
    raise exception 'Akad ini sudah ditandatangani atau tidak berlaku lagi.' using errcode = '22023';
  end if;
  if k.start_date <> (now() at time zone 'Asia/Jakarta')::date then
    raise exception 'Tanggal akad sudah lewat. Siapkan ulang akad.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.customers c where c.id = p.customer_id and c.identity_verified_at <= k.prepared_at) then
    raise exception 'Identitas nasabah berubah setelah akad disiapkan. Verifikasi lalu siapkan ulang akad.' using errcode = '22023';
  end if;
  if not public.contract_has_document(k) then
    raise exception 'Unggah akad yang sudah ditandatangani lebih dulu.' using errcode = '22023';
  end if;
  update public.contracts set signed_at = now(), signed_recorded_by = auth.uid() where id = k.id;
end $$;

-- Dana dicairkan utuh; ujrah tidak dipotong dari pinjaman.
create or replace function public.disburse_financing(target_pledge uuid, pay_method text, pay_reference text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  p public.pledges;
  k public.contracts;
  ref text := nullif(btrim(pay_reference), '');
  today date := (now() at time zone 'Asia/Jakarta')::date;
  new_id uuid;
begin
  p := public.lock_approved_pledge(target_pledge);
  select * into k from public.contracts where pledge_id = p.id and voided_at is null for update;
  if k.id is null or k.signed_at is null then
    raise exception 'Akad belum ditandatangani.' using errcode = '22023';
  end if;
  -- Jangka waktu dihitung sejak tanggal akad, jadi dana harus diterima di hari yang sama.
  if k.start_date <> today then
    raise exception 'Tanggal akad sudah lewat. Siapkan ulang akad sebelum pencairan.' using errcode = '22023';
  end if;
  if pay_method is null or pay_method not in ('cash', 'transfer') then
    raise exception 'Metode pencairan tidak valid.' using errcode = '22023';
  end if;
  if pay_method = 'transfer' and ref is null then
    raise exception 'Isi bank dan nomor referensi transfer.' using errcode = '22023';
  end if;
  insert into public.disbursements (organization_id, pledge_id, contract_id, receipt_number, amount, method, reference,
    disbursed_by, disbursed_by_name)
  values (p.organization_id, p.id, k.id,
    'BP-' || extract(year from today)::int || '-' || public.next_org_number(p.organization_id, 'disbursement'),
    p.principal_amount, pay_method, ref, auth.uid(), public.my_display_name())
  returning id into new_id;
  update public.pledges set status = 'active', start_date = k.start_date, due_date = k.due_date,
    ujrah_amount = k.ujrah_amount, ujrah_basis = k.ujrah_basis,
    contract_version = (select t.version::text from public.contract_templates t where t.id = k.template_id)
  where id = p.id;
  return new_id;
end $$;

-- Pembatalan sebelum pencairan ikut membatalkan akad yang sudah disiapkan.
create or replace function public.void_contract_on_cancel()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.contracts set voided_at = now() where pledge_id = new.id and voided_at is null;
  return null;
end $$;
create trigger pledges_void_contract after update of status on public.pledges
  for each row when (new.status = 'cancelled' and old.status <> 'cancelled')
  execute function public.void_contract_on_cancel();

create or replace view public.financing_list with (security_invoker = true) as
  select p.id, p.organization_id, p.customer_id, p.collateral_id, p.pledge_number, p.principal_amount,
    p.appraisal_value, p.tenor_days, p.status, p.approval_status, p.decision_notes, p.notes, p.created_by,
    p.created_at, c.full_name as customer_name, g.name as collateral_name, g.category,
    p.ujrah_amount, p.ujrah_basis, p.start_date, p.due_date
  from public.pledges p
  join public.customers c on c.id = p.customer_id
  join public.collaterals g on g.id = p.collateral_id;

-- ---------------------------------------------------------------------------
-- 4. Hak akses
-- ---------------------------------------------------------------------------
revoke all on public.contract_templates, public.contracts, public.disbursements from anon, authenticated;
grant select on public.contract_templates, public.contracts, public.disbursements to authenticated;

revoke execute on function
  public.format_rupiah(numeric), public.my_display_name(), public.lock_approved_pledge(uuid),
  public.contract_has_document(public.contracts), public.void_contract_on_cancel(),
  public.set_ujrah_policy(uuid, public.collateral_category, text, numeric, int),
  public.publish_contract_template(uuid, text, text, date), public.prepare_contract(uuid),
  public.record_contract_signed(uuid), public.disburse_financing(uuid, text, text)
from public, anon, authenticated;
grant execute on function
  public.set_ujrah_policy(uuid, public.collateral_category, text, numeric, int),
  public.publish_contract_template(uuid, text, text, date), public.prepare_contract(uuid),
  public.record_contract_signed(uuid), public.disburse_financing(uuid, text, text)
to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Pindaian akad: bucket privat, path {organization_id}/{contract_id}/{berkas}
--    Terkunci setelah tanda tangan dicatat.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('contract-documents', 'contract-documents', false, 10485760, '{image/jpeg,image/png,image/webp,application/pdf}');

create or replace function public.can_access_contract_document(object_name text, for_write boolean)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare k public.contracts;
begin
  if object_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[^/]+$' then
    return false;
  end if;
  select * into k from public.contracts x
    where x.id = split_part(object_name, '/', 2)::uuid and x.organization_id = split_part(object_name, '/', 1)::uuid;
  if k.id is null then return false; end if;
  if not for_write then return public.is_org_member(k.organization_id); end if;
  return k.signed_at is null and k.voided_at is null
    and public.has_org_role(k.organization_id, '{owner,admin,cashier}');
end $$;
revoke execute on function public.can_access_contract_document(text, boolean) from public, anon;
grant execute on function public.can_access_contract_document(text, boolean) to authenticated;

create policy "members view contract documents" on storage.objects for select to authenticated
  using (bucket_id = 'contract-documents' and public.can_access_contract_document(name, false));
create policy "cashiers add contract documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'contract-documents' and public.can_access_contract_document(name, true));
create policy "cashiers delete contract documents" on storage.objects for delete to authenticated
  using (bucket_id = 'contract-documents' and public.can_access_contract_document(name, true));

commit;
