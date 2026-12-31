-- Tahap 5: pelunasan, perpanjangan, dan pengembalian barang.
-- Jalankan setelah 0004.
begin;

-- ---------------------------------------------------------------------------
-- 1. Struktur
-- ---------------------------------------------------------------------------
alter table public.contract_templates
  add column kind text not null default 'new' check (kind in ('new', 'extension')),
  drop constraint contract_templates_organization_id_version_key,
  add unique (organization_id, kind, version);

alter table public.contracts
  add column kind text not null default 'new' check (kind in ('new', 'extension')),
  add column principal_amount numeric(18,2),
  add column ujrah_per_period numeric(18,2),
  add column ujrah_period_days int,
  add column principal_reduction numeric(18,2) not null default 0 check (principal_reduction >= 0),
  add column ujrah_settled numeric(18,2) not null default 0 check (ujrah_settled >= 0),
  add column effective_at timestamptz,
  add column superseded_at timestamptz;
-- Akad dari 0004 menyimpan rinciannya pada teks "... per N hari × M periode".
update public.contracts k set
  principal_amount = p.principal_amount,
  ujrah_period_days = (regexp_match(k.ujrah_basis, 'per (\d+) hari × (\d+) periode$'))[1]::int,
  ujrah_per_period = k.ujrah_amount / (regexp_match(k.ujrah_basis, 'per (\d+) hari × (\d+) periode$'))[2]::int
  from public.pledges p where p.id = k.pledge_id;
update public.contracts k set effective_at = d.disbursed_at
  from public.disbursements d where d.contract_id = k.id;
alter table public.contracts
  alter column principal_amount set not null,
  alter column ujrah_per_period set not null,
  alter column ujrah_period_days set not null;

-- Satu akad yang sedang disiapkan dan satu akad yang berlaku per pembiayaan.
drop index public.contracts_one_current;
create unique index contracts_one_pending on public.contracts (pledge_id)
  where voided_at is null and effective_at is null;
create unique index contracts_one_effective on public.contracts (pledge_id)
  where effective_at is not null and superseded_at is null;

alter table public.pledges add column outstanding_principal numeric(18,2) check (outstanding_principal >= 0);
update public.pledges set outstanding_principal = principal_amount where status in ('active', 'due', 'auction_process');

alter table public.payments
  drop constraint payments_payment_type_check,
  add constraint payments_payment_type_check
    check (payment_type in ('ujrah', 'principal', 'settlement', 'extension', 'other')),
  add column principal_part numeric(18,2) not null default 0 check (principal_part >= 0),
  add column ujrah_part numeric(18,2) not null default 0 check (ujrah_part >= 0),
  add column contract_id uuid references public.contracts(id),
  add column recorded_by_name text,
  add constraint payments_parts check (principal_part + ujrah_part = amount) not valid;
create index payments_pledge_idx on public.payments (pledge_id, paid_at desc);

create table public.collateral_returns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  pledge_id uuid not null unique,
  handover_number text not null,
  received_by text not null check (received_by in ('customer', 'proxy')),
  receiver_name text not null,
  receiver_nik text,
  proxy_letter text,
  condition_notes text not null,
  returned_by uuid references auth.users(id) on delete set null,
  returned_by_name text not null,
  returned_at timestamptz not null default now(),
  unique (organization_id, handover_number),
  check (received_by = 'customer' or (receiver_nik is not null and proxy_letter is not null)),
  foreign key (organization_id, pledge_id) references public.pledges (organization_id, id)
);
alter table public.collateral_returns enable row level security;
create policy "members read collateral returns" on public.collateral_returns for select to authenticated
  using (public.is_org_member(organization_id));

-- Barang yang sudah lunas tetapi belum diambil tetap terkunci.
drop index public.pledges_one_open_per_collateral;
create unique index pledges_one_open_per_collateral on public.pledges (collateral_id)
  where status in ('draft', 'active', 'due', 'auction_process', 'redeemed');

create or replace function public.collateral_locked(target_collateral uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.pledges p where p.collateral_id = target_collateral
      and (p.status in ('active', 'due', 'auction_process', 'redeemed')
        or (p.status = 'draft' and p.approval_status = 'approved'))
  )
$$;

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
             and p.status in ('draft', 'active', 'due', 'auction_process', 'redeemed')) then
    raise exception 'Barang ini masih memiliki pembiayaan berjalan atau belum dikembalikan.' using errcode = '22023';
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

-- ---------------------------------------------------------------------------
-- 2. Templat: akad baru dan perpanjangan punya naskah serta versi sendiri
-- ---------------------------------------------------------------------------
drop function public.publish_contract_template(uuid, text, text, date);
create function public.publish_contract_template(
  org_id uuid, template_kind text, template_body text, reviewer text, review_date date)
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
  if template_kind is null or template_kind not in ('new', 'extension') then
    raise exception 'Jenis templat tidak valid.' using errcode = '22023';
  end if;
  if template_kind = 'extension' then
    known := known || '{jatuh_tempo_lama,ujrah_dibayar,pengurangan_pokok}'::text[];
    required := required || '{jatuh_tempo_lama}'::text[];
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
    from public.contract_templates t where t.organization_id = org_id and t.kind = template_kind;
  insert into public.contract_templates (organization_id, kind, version, body, reviewed_by, reviewed_on, created_by)
  values (org_id, template_kind, next_version, template_body, btrim(reviewer), review_date, auth.uid());
  return next_version;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Penyusunan akad (dipakai akad baru dan perpanjangan)
-- ---------------------------------------------------------------------------
create function public.build_contract(
  p public.pledges, contract_kind text, principal numeric, tenor int, reduction numeric, settled numeric)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  c public.customers;
  g public.collaterals;
  pol public.financing_policies;
  tpl public.contract_templates;
  org_name text;
  officer text := public.my_display_name();
  today date := (now() at time zone 'Asia/Jakarta')::date;
  periods int;
  per_period numeric;
  fee numeric;
  basis text;
  body text;
  item record;
  new_id uuid;
begin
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
    where t.organization_id = p.organization_id and t.kind = contract_kind order by t.version desc limit 1;
  if tpl.id is null then
    raise exception '%', case contract_kind when 'new' then 'Templat akad belum diterbitkan.'
      else 'Templat akad perpanjangan belum diterbitkan.' end using errcode = '22023';
  end if;

  periods := ceil(tenor::numeric / pol.ujrah_period_days);
  if pol.ujrah_method = 'flat' then
    per_period := pol.ujrah_rate;
    basis := public.format_rupiah(pol.ujrah_rate);
  else
    per_period := round(p.appraisal_value * pol.ujrah_rate / 100);
    basis := replace(trim_scale(pol.ujrah_rate)::text, '.', ',') || '% dari nilai taksiran';
  end if;
  fee := per_period * periods;
  basis := basis || ' per ' || pol.ujrah_period_days || ' hari × ' || periods || ' periode';

  body := tpl.body;
  for item in select * from (values
    ('nomor_akad', p.pledge_number), ('nama_perusahaan', org_name), ('nama_petugas', officer),
    ('nama_nasabah', c.full_name), ('nik', c.nik), ('alamat', c.address), ('telepon', c.phone),
    ('nama_barang', g.name), ('deskripsi_barang', g.description), ('kondisi_barang', g.condition_notes),
    ('taksiran', public.format_rupiah(p.appraisal_value)), ('pembiayaan', public.format_rupiah(principal)),
    ('ujrah', public.format_rupiah(fee)), ('dasar_ujrah', basis), ('jangka_waktu', tenor || ' hari'),
    ('tanggal_akad', to_char(today, 'DD-MM-YYYY')), ('jatuh_tempo', to_char(today + tenor, 'DD-MM-YYYY')),
    ('jatuh_tempo_lama', to_char(p.due_date, 'DD-MM-YYYY')), ('ujrah_dibayar', public.format_rupiah(settled)),
    ('pengurangan_pokok', public.format_rupiah(reduction))
  ) as v(k, val) loop
    -- Kurung kurawal pada data dibuang agar tidak dianggap isian templat.
    body := replace(body, '{{' || item.k || '}}', coalesce(nullif(translate(item.val, '{}', ''), ''), '-'));
  end loop;

  update public.contracts set voided_at = now()
    where pledge_id = p.id and voided_at is null and effective_at is null;
  insert into public.contracts (organization_id, pledge_id, template_id, kind, contract_text, principal_amount,
    principal_reduction, ujrah_settled, ujrah_amount, ujrah_per_period, ujrah_period_days, ujrah_basis,
    start_date, due_date, prepared_by, prepared_by_name, prepared_at)
  values (p.organization_id, p.id, tpl.id, contract_kind, body, principal, reduction, settled, fee, per_period,
    pol.ujrah_period_days, basis, today, today + tenor, auth.uid(), officer, clock_timestamp())
  returning id into new_id;
  return new_id;
end $$;

create or replace function public.prepare_contract(target_pledge uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare p public.pledges;
begin
  p := public.lock_approved_pledge(target_pledge);
  return public.build_contract(p, 'new', p.principal_amount, p.tenor_days, 0, 0);
end $$;

-- ---------------------------------------------------------------------------
-- 4. Tagihan berjalan
-- ---------------------------------------------------------------------------
create function public.lock_active_pledge(target_pledge uuid)
returns public.pledges language plpgsql security definer set search_path = ''
as $$
declare p public.pledges;
begin
  select * into p from public.pledges where id = target_pledge for update;
  if p.id is null or not public.has_org_role(p.organization_id, '{owner,admin,cashier}') then
    raise exception 'Pembiayaan tidak ditemukan atau Anda tidak berwenang.' using errcode = '42501';
  end if;
  if p.status not in ('active', 'due') then
    raise exception 'Pembiayaan ini tidak sedang berjalan.' using errcode = '22023';
  end if;
  return p;
end $$;

-- Ujrah dihitung per periode yang sudah dimulai (minimal satu) dan tidak pernah
-- melebihi ujrah yang disepakati: tidak ada tambahan biaya karena terlambat.
create function public.ujrah_due(k public.contracts, on_date date)
returns numeric language sql immutable set search_path = ''
as $$
  select least(k.ujrah_amount,
    k.ujrah_per_period * greatest(1, ceil((on_date - k.start_date)::numeric / k.ujrah_period_days)))
$$;

create function public.financing_quote(target_pledge uuid)
returns table (outstanding_principal numeric, ujrah_due numeric, total numeric, days_used int)
language sql stable security definer set search_path = ''
as $$
  select p.outstanding_principal, u.fee, p.outstanding_principal + u.fee, t.today - k.start_date
  from public.pledges p
  join public.contracts k on k.pledge_id = p.id and k.effective_at is not null and k.superseded_at is null
  cross join lateral (select (now() at time zone 'Asia/Jakarta')::date as today) t
  cross join lateral (select public.ujrah_due(k, t.today) as fee) u
  where p.id = target_pledge and p.status in ('active', 'due') and public.is_org_member(p.organization_id)
$$;

create function public.insert_payment(
  p public.pledges, k uuid, kind text, principal numeric, ujrah numeric, expected numeric, pay_method text, pay_reference text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  ref text := nullif(btrim(pay_reference), '');
  new_id uuid;
begin
  -- Mencegah nominal yang dilihat petugas berbeda dengan yang tercatat.
  if expected is distinct from principal + ujrah then
    raise exception 'Tagihan sekarang %. Muat ulang halaman lalu periksa kembali.', public.format_rupiah(principal + ujrah)
      using errcode = '22023';
  end if;
  if pay_method is null or pay_method not in ('cash', 'transfer') then
    raise exception 'Metode pembayaran tidak valid.' using errcode = '22023';
  end if;
  if pay_method = 'transfer' and ref is null then
    raise exception 'Isi bank dan nomor referensi transfer.' using errcode = '22023';
  end if;
  if principal + ujrah = 0 then return null; end if;
  insert into public.payments (organization_id, pledge_id, contract_id, receipt_number, payment_type, amount,
    principal_part, ujrah_part, method, reference, recorded_by, recorded_by_name)
  values (p.organization_id, p.id, k,
    'KW-' || extract(year from now() at time zone 'Asia/Jakarta')::int || '-' || public.next_org_number(p.organization_id, 'payment'),
    kind, principal + ujrah, principal, ujrah, pay_method, ref, auth.uid(), public.my_display_name())
  returning id into new_id;
  return new_id;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Pelunasan
-- ---------------------------------------------------------------------------
create function public.settle_financing(target_pledge uuid, expected_total numeric, pay_method text, pay_reference text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  p public.pledges;
  k public.contracts;
  payment uuid;
begin
  p := public.lock_active_pledge(target_pledge);
  select * into strict k from public.contracts
    where pledge_id = p.id and effective_at is not null and superseded_at is null;
  payment := public.insert_payment(p, k.id, 'settlement', p.outstanding_principal,
    public.ujrah_due(k, (now() at time zone 'Asia/Jakarta')::date), expected_total, pay_method, pay_reference);
  update public.contracts set voided_at = now()
    where pledge_id = p.id and voided_at is null and effective_at is null;
  update public.pledges set status = 'redeemed', outstanding_principal = 0 where id = p.id;
  return payment;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Perpanjangan: akad baru atas sisa pokok, berlaku setelah ditandatangani
--    dan ujrah berjalan dibayar
-- ---------------------------------------------------------------------------
create function public.prepare_extension(target_pledge uuid, tenor int, reduction numeric)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  p public.pledges;
  k public.contracts;
  pol public.financing_policies;
  remaining numeric;
  max_principal numeric;
begin
  p := public.lock_active_pledge(target_pledge);
  if reduction is null or reduction < 0 or reduction <> trunc(reduction) or reduction >= p.outstanding_principal then
    raise exception 'Pengurangan pokok harus 0 atau lebih dan kurang dari sisa pokok.' using errcode = '22023';
  end if;
  select x.* into pol from public.financing_policies x join public.collaterals g on g.category = x.category
    where x.organization_id = p.organization_id and g.id = p.collateral_id;
  if pol.category is null then
    raise exception 'Kebijakan pembiayaan untuk kategori ini belum diatur.' using errcode = '22023';
  end if;
  if tenor is null or tenor < 1 or tenor > pol.max_tenor_days then
    raise exception 'Jangka waktu harus 1–% hari sesuai kebijakan.', pol.max_tenor_days using errcode = '22023';
  end if;
  remaining := p.outstanding_principal - reduction;
  max_principal := floor(p.appraisal_value * pol.max_percent / 100);
  if remaining > max_principal then
    raise exception 'Kurangi pokok minimal % agar sesuai batas kebijakan.',
      public.format_rupiah(p.outstanding_principal - max_principal) using errcode = '22023';
  end if;
  select * into strict k from public.contracts
    where pledge_id = p.id and effective_at is not null and superseded_at is null;
  return public.build_contract(p, 'extension', remaining, tenor, reduction,
    public.ujrah_due(k, (now() at time zone 'Asia/Jakarta')::date));
end $$;

create function public.cancel_extension(target_pledge uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare p public.pledges;
begin
  p := public.lock_active_pledge(target_pledge);
  update public.contracts set voided_at = now()
    where pledge_id = p.id and voided_at is null and effective_at is null;
  if not found then raise exception 'Tidak ada perpanjangan yang sedang disiapkan.' using errcode = '22023'; end if;
end $$;

create or replace function public.record_contract_signed(target_contract uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  p public.pledges;
  k public.contracts;
begin
  select * into k from public.contracts where id = target_contract;
  if k.kind = 'extension' then p := public.lock_active_pledge(k.pledge_id);
  else p := public.lock_approved_pledge(k.pledge_id); end if;
  -- Dibaca ulang setelah pembiayaan terkunci.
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

create function public.complete_extension(target_pledge uuid, expected_total numeric, pay_method text, pay_reference text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  p public.pledges;
  k public.contracts;
  payment uuid;
begin
  p := public.lock_active_pledge(target_pledge);
  select * into k from public.contracts
    where pledge_id = p.id and voided_at is null and effective_at is null for update;
  if k.id is null or k.signed_at is null then
    raise exception 'Akad perpanjangan belum ditandatangani.' using errcode = '22023';
  end if;
  if k.start_date <> (now() at time zone 'Asia/Jakarta')::date then
    raise exception 'Tanggal akad sudah lewat. Siapkan ulang perpanjangan.' using errcode = '22023';
  end if;
  payment := public.insert_payment(p, k.id, 'extension', k.principal_reduction, k.ujrah_settled,
    expected_total, pay_method, pay_reference);
  update public.contracts set superseded_at = now()
    where pledge_id = p.id and effective_at is not null and superseded_at is null;
  update public.contracts set effective_at = now() where id = k.id;
  update public.pledges set status = 'active', outstanding_principal = k.principal_amount,
    start_date = k.start_date, due_date = k.due_date, tenor_days = k.due_date - k.start_date,
    ujrah_amount = k.ujrah_amount, ujrah_basis = k.ujrah_basis,
    contract_version = 'perpanjangan-' || (select t.version from public.contract_templates t where t.id = k.template_id)
  where id = p.id;
  return payment;
end $$;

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
  select * into k from public.contracts
    where pledge_id = p.id and voided_at is null and effective_at is null for update;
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
  update public.contracts set effective_at = now() where id = k.id;
  update public.pledges set status = 'active', outstanding_principal = p.principal_amount,
    start_date = k.start_date, due_date = k.due_date, ujrah_amount = k.ujrah_amount, ujrah_basis = k.ujrah_basis,
    contract_version = (select t.version::text from public.contract_templates t where t.id = k.template_id)
  where id = p.id;
  return new_id;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Pengembalian barang: hanya setelah lunas
-- ---------------------------------------------------------------------------
create function public.return_collateral(
  target_pledge uuid, receiver text, proxy_name text, proxy_nik text, letter text, item_condition text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  p public.pledges;
  customer_name text;
  new_id uuid;
begin
  select * into p from public.pledges where id = target_pledge for update;
  if p.id is null or not public.has_org_role(p.organization_id, '{owner,admin,cashier}') then
    raise exception 'Pembiayaan tidak ditemukan atau Anda tidak berwenang.' using errcode = '42501';
  end if;
  if p.status <> 'redeemed' then
    raise exception 'Barang hanya dapat dikembalikan setelah pembiayaan lunas.' using errcode = '22023';
  end if;
  if receiver is null or receiver not in ('customer', 'proxy') then
    raise exception 'Pilih penerima barang.' using errcode = '22023';
  end if;
  if nullif(btrim(item_condition), '') is null then
    raise exception 'Catat kondisi barang saat diserahkan.' using errcode = '22023';
  end if;
  if receiver = 'proxy' and (char_length(btrim(coalesce(proxy_name, ''))) < 2
      or coalesce(btrim(proxy_nik), '') !~ '^[0-9]{16}$' or nullif(btrim(letter), '') is null) then
    raise exception 'Penerima kuasa wajib mengisi nama, NIK 16 digit, dan nomor atau tanggal surat kuasa.' using errcode = '22023';
  end if;
  select c.full_name into customer_name from public.customers c where c.id = p.customer_id;
  insert into public.collateral_returns (organization_id, pledge_id, handover_number, received_by, receiver_name,
    receiver_nik, proxy_letter, condition_notes, returned_by, returned_by_name)
  values (p.organization_id, p.id,
    'BA-' || extract(year from now() at time zone 'Asia/Jakarta')::int || '-' || public.next_org_number(p.organization_id, 'return'),
    receiver, case receiver when 'proxy' then btrim(proxy_name) else customer_name end,
    case receiver when 'proxy' then btrim(proxy_nik) end, case receiver when 'proxy' then btrim(letter) end,
    btrim(item_condition), auth.uid(), public.my_display_name())
  returning id into new_id;
  update public.pledges set status = 'closed' where id = p.id;
  return new_id;
end $$;

-- ---------------------------------------------------------------------------
-- 8. Tampilan: status barang diturunkan dari pembiayaan terakhir
-- ---------------------------------------------------------------------------
create or replace view public.collateral_list with (security_invoker = true) as
  select g.id, g.organization_id, g.customer_id, g.category, g.name, g.description, g.condition_notes,
    g.estimated_value, g.created_at, c.full_name as customer_name, c.identity_verified_at,
    (select p.status from public.pledges p where p.collateral_id = g.id and p.status <> 'cancelled'
     order by p.created_at desc limit 1) as pledge_status
  from public.collaterals g join public.customers c on c.id = g.customer_id;

create or replace view public.financing_list with (security_invoker = true) as
  select p.id, p.organization_id, p.customer_id, p.collateral_id, p.pledge_number, p.principal_amount,
    p.appraisal_value, p.tenor_days, p.status, p.approval_status, p.decision_notes, p.notes, p.created_by,
    p.created_at, c.full_name as customer_name, g.name as collateral_name, g.category,
    p.ujrah_amount, p.ujrah_basis, p.start_date, p.due_date, p.outstanding_principal
  from public.pledges p
  join public.customers c on c.id = p.customer_id
  join public.collaterals g on g.id = p.collateral_id;

-- ---------------------------------------------------------------------------
-- 9. Hak akses: pembayaran kini hanya lewat fungsi di atas
-- ---------------------------------------------------------------------------
drop policy "cashiers add payments" on public.payments;
revoke insert on public.payments from authenticated;
revoke all on public.collateral_returns from anon, authenticated;
grant select on public.collateral_returns to authenticated;

revoke execute on function
  public.build_contract(public.pledges, text, numeric, int, numeric, numeric), public.lock_active_pledge(uuid),
  public.ujrah_due(public.contracts, date),
  public.insert_payment(public.pledges, uuid, text, numeric, numeric, numeric, text, text),
  public.publish_contract_template(uuid, text, text, text, date), public.financing_quote(uuid),
  public.settle_financing(uuid, numeric, text, text), public.prepare_extension(uuid, int, numeric),
  public.cancel_extension(uuid), public.complete_extension(uuid, numeric, text, text),
  public.return_collateral(uuid, text, text, text, text, text)
from public, anon, authenticated;
grant execute on function
  public.publish_contract_template(uuid, text, text, text, date), public.financing_quote(uuid),
  public.settle_financing(uuid, numeric, text, text), public.prepare_extension(uuid, int, numeric),
  public.cancel_extension(uuid), public.complete_extension(uuid, numeric, text, text),
  public.return_collateral(uuid, text, text, text, text, text)
to authenticated;

commit;
