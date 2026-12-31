-- Tahap 6: portal nasabah.
-- Jalankan setelah 0005.
--
-- Nasabah TIDAK diberi akses langsung ke tabel. Semua baca/tulis lewat fungsi my_* dan
-- sejenisnya, yang menyaring dengan auth.uid() dan tidak memuat catatan internal petugas.
begin;

-- ---------------------------------------------------------------------------
-- 1. Struktur
-- ---------------------------------------------------------------------------
alter table public.organizations
  add column portal_enabled boolean not null default false,
  add column contact_phone text check (contact_phone ~ '^\+?[0-9]{8,15}$'),
  add column contact_hours text check (char_length(contact_hours) <= 150);

alter table public.customers
  add column user_id uuid references auth.users(id) on delete set null,
  add constraint customers_one_account_per_org unique (organization_id, user_id);
create index customers_user_idx on public.customers (user_id);

-- Hanya hash yang disimpan; kode asli ditampilkan sekali kepada petugas.
create table public.portal_codes (
  customer_id uuid primary key references public.customers(id) on delete cascade,
  code_hash bytea not null unique,
  created_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days'
);
alter table public.portal_codes enable row level security;

create table public.customer_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null references public.customers(id),
  kind text not null check (kind in ('pledge', 'extension')),
  collateral_id uuid references public.collaterals(id),
  pledge_id uuid references public.pledges(id),
  -- pledge: nilai yang diinginkan; extension: pengurangan pokok.
  amount numeric(18,2) not null check (amount >= 0),
  tenor_days int not null check (tenor_days between 1 and 3650),
  notes text check (char_length(notes) <= 500),
  status text not null default 'open' check (status in ('open', 'processed', 'rejected', 'cancelled')),
  response text,
  handled_by uuid references auth.users(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'pledge' and collateral_id is not null and pledge_id is null)
      or (kind = 'extension' and pledge_id is not null and collateral_id is null))
);
create unique index requests_one_open_extension on public.customer_requests (pledge_id) where status = 'open';
create index requests_org_idx on public.customer_requests (organization_id, status, created_at);
create index requests_customer_idx on public.customer_requests (customer_id, created_at desc);
alter table public.customer_requests enable row level security;
create policy "members read customer requests" on public.customer_requests for select to authenticated
  using (public.is_org_member(organization_id));

create table public.customer_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null references public.customers(id),
  from_customer boolean not null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  sender_id uuid references auth.users(id) on delete set null,
  sender_name text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index messages_customer_idx on public.customer_messages (customer_id, created_at);
create index messages_unread_idx on public.customer_messages (organization_id, from_customer) where read_at is null;
alter table public.customer_messages enable row level security;
create policy "members read customer messages" on public.customer_messages for select to authenticated
  using (public.is_org_member(organization_id));

-- ---------------------------------------------------------------------------
-- 2. Fungsi petugas
-- ---------------------------------------------------------------------------
create function public.set_portal_settings(org_id uuid, enabled boolean, phone text, hours text)
returns void language plpgsql security definer set search_path = ''
as $$
declare clean text := nullif(regexp_replace(coalesce(phone, ''), '[\s().-]', '', 'g'), '');
begin
  if not public.has_org_role(org_id, '{owner,admin}') then
    raise exception 'Anda tidak berwenang mengubah pengaturan portal.' using errcode = '42501';
  end if;
  if clean is not null and clean !~ '^\+?[0-9]{8,15}$' then
    raise exception 'Nomor telepon harus 8–15 digit.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(hours, ''))) > 150 then
    raise exception 'Jam layanan maksimal 150 karakter.' using errcode = '22023';
  end if;
  update public.organizations set portal_enabled = coalesce(enabled, false), contact_phone = clean,
    contact_hours = nullif(btrim(hours), '') where id = org_id;
end $$;

-- Mengunci nasabah dan memastikan pemanggil adalah petugas (selain viewer).
create function public.lock_customer_as_staff(target_customer uuid)
returns public.customers language plpgsql security definer set search_path = ''
as $$
declare c public.customers;
begin
  select * into c from public.customers where id = target_customer for update;
  if c.id is null or not public.has_org_role(c.organization_id, '{owner,admin,appraiser,cashier}') then
    raise exception 'Nasabah tidak ditemukan atau Anda tidak berwenang.' using errcode = '42501';
  end if;
  return c;
end $$;

create function public.create_portal_code(target_customer uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  c public.customers;
  code text := upper(left(replace(gen_random_uuid()::text, '-', ''), 12));
begin
  c := public.lock_customer_as_staff(target_customer);
  if c.identity_verified_at is null then
    raise exception 'Verifikasi identitas nasabah sebelum memberi akses portal.' using errcode = '22023';
  end if;
  if c.user_id is not null then
    raise exception 'Nasabah ini sudah terhubung dengan akun portal.' using errcode = '22023';
  end if;
  insert into public.portal_codes (customer_id, code_hash, created_by)
  values (c.id, sha256(convert_to(code, 'UTF8')), auth.uid())
  on conflict (customer_id) do update set code_hash = excluded.code_hash, created_by = excluded.created_by,
    expires_at = now() + interval '7 days';
  return left(code, 4) || '-' || substr(code, 5, 4) || '-' || right(code, 4);
end $$;

create function public.revoke_portal_access(target_customer uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare c public.customers;
begin
  c := public.lock_customer_as_staff(target_customer);
  delete from public.portal_codes where customer_id = c.id;
  update public.customers set user_id = null where id = c.id;
end $$;

create function public.reject_request(target_request uuid, reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare r public.customer_requests;
begin
  select * into r from public.customer_requests where id = target_request for update;
  if r.id is null or not public.has_org_role(r.organization_id, '{owner,admin,appraiser,cashier}') then
    raise exception 'Pengajuan tidak ditemukan atau Anda tidak berwenang.' using errcode = '42501';
  end if;
  if r.status <> 'open' then raise exception 'Pengajuan ini sudah ditangani.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(reason, ''))) not between 1 and 500 then
    raise exception 'Alasan wajib diisi (maksimal 500 karakter).' using errcode = '22023';
  end if;
  update public.customer_requests set status = 'rejected', response = btrim(reason), handled_by = auth.uid(), handled_at = now()
    where id = r.id;
end $$;

create function public.reply_customer(target_customer uuid, message text)
returns void language plpgsql security definer set search_path = ''
as $$
declare c public.customers;
begin
  c := public.lock_customer_as_staff(target_customer);
  if char_length(btrim(coalesce(message, ''))) not between 1 and 2000 then
    raise exception 'Pesan harus 1–2.000 karakter.' using errcode = '22023';
  end if;
  update public.customer_messages set read_at = now()
    where customer_id = c.id and from_customer and read_at is null;
  insert into public.customer_messages (organization_id, customer_id, from_customer, body, sender_id, sender_name, created_at)
  values (c.organization_id, c.id, false, btrim(message), auth.uid(), public.my_display_name(), clock_timestamp());
end $$;

-- Pengajuan online ditutup otomatis saat petugas memprosesnya lewat alur biasa.
create function public.close_requests()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'pledges' and tg_op = 'INSERT' then
    update public.customer_requests set status = 'processed', handled_by = auth.uid(), handled_at = now()
      where collateral_id = new.collateral_id and kind = 'pledge' and status = 'open';
  elsif tg_table_name = 'pledges' then
    update public.customer_requests set status = 'cancelled', response = 'Pembiayaan sudah dilunasi.', handled_at = now()
      where pledge_id = new.id and status = 'open';
  else
    update public.customer_requests set status = 'processed', handled_by = auth.uid(), handled_at = now()
      where pledge_id = new.pledge_id and status = 'open';
  end if;
  return null;
end $$;
create trigger pledges_close_requests after insert on public.pledges
  for each row execute function public.close_requests();
create trigger pledges_redeemed_close_requests after update of status on public.pledges
  for each row when (new.status = 'redeemed' and old.status <> 'redeemed') execute function public.close_requests();
create trigger contracts_close_requests after update of effective_at on public.contracts
  for each row when (new.kind = 'extension' and new.effective_at is not null and old.effective_at is null)
  execute function public.close_requests();

create view public.request_list with (security_invoker = true) as
  select r.id, r.organization_id, r.customer_id, r.kind, r.collateral_id, r.pledge_id, r.amount, r.tenor_days, r.notes,
    r.status, r.response, r.created_at, c.full_name as customer_name, c.identity_verified_at,
    coalesce(g.name, pg.name) as collateral_name, p.pledge_number
  from public.customer_requests r
  join public.customers c on c.id = r.customer_id
  left join public.collaterals g on g.id = r.collateral_id
  left join public.pledges p on p.id = r.pledge_id
  left join public.collaterals pg on pg.id = p.collateral_id;

create view public.message_threads with (security_invoker = true) as
  select distinct on (m.customer_id) m.customer_id as id, m.organization_id, c.full_name as customer_name,
    m.body as last_body, m.from_customer as last_from_customer, m.created_at as last_at,
    (select count(*) from public.customer_messages u
      where u.customer_id = m.customer_id and u.from_customer and u.read_at is null)::int as unread
  from public.customer_messages m join public.customers c on c.id = m.customer_id
  order by m.customer_id, m.created_at desc;

-- ---------------------------------------------------------------------------
-- 3. Fungsi nasabah: pendaftaran dan profil
-- ---------------------------------------------------------------------------
create function public.my_customer(target_customer uuid)
returns public.customers language plpgsql stable security definer set search_path = ''
as $$
declare c public.customers;
begin
  select * into c from public.customers where id = target_customer and user_id = auth.uid();
  if c.id is null then raise exception 'Data nasabah tidak ditemukan.' using errcode = '42501'; end if;
  return c;
end $$;

create function public.portal_organization(org_slug text)
returns text language sql stable security definer set search_path = ''
as $$ select o.name from public.organizations o where o.slug = org_slug and o.portal_enabled $$;

create function public.redeem_portal_code(code text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  clean text := upper(regexp_replace(coalesce(code, ''), '[^0-9A-Za-z]', '', 'g'));
  c public.customers;
  target uuid;
begin
  if auth.uid() is null then raise exception 'Anda harus login.' using errcode = '42501'; end if;
  delete from public.portal_codes k where k.code_hash = sha256(convert_to(clean, 'UTF8')) and k.expires_at > now()
    returning k.customer_id into target;
  if target is null then raise exception 'Kode tidak valid atau sudah kedaluwarsa.' using errcode = '22023'; end if;
  select * into c from public.customers where id = target for update;
  if c.user_id is not null then raise exception 'Kode tidak valid atau sudah kedaluwarsa.' using errcode = '22023'; end if;
  if exists (select 1 from public.customers x where x.organization_id = c.organization_id and x.user_id = auth.uid()) then
    raise exception 'Akun Anda sudah terhubung dengan data nasabah lain di perusahaan ini. Hubungi petugas.' using errcode = '22023';
  end if;
  update public.customers set user_id = auth.uid() where id = c.id;
  return c.id;
end $$;

create function public.join_organization(
  org_slug text, full_name text, nik text, birth_date date, phone text, email text, address text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  org uuid;
  new_id uuid;
begin
  if auth.uid() is null then raise exception 'Anda harus login.' using errcode = '42501'; end if;
  select o.id into org from public.organizations o where o.slug = org_slug and o.portal_enabled;
  if org is null then raise exception 'Pendaftaran online tidak tersedia.' using errcode = '22023'; end if;
  if exists (select 1 from public.customers x where x.organization_id = org and x.user_id = auth.uid()) then
    raise exception 'Akun Anda sudah terdaftar di perusahaan ini.' using errcode = '22023';
  end if;
  if nik is null or birth_date is null or birth_date >= current_date or phone is null or nullif(btrim(address), '') is null then
    raise exception 'Lengkapi NIK, tanggal lahir, telepon, dan alamat.' using errcode = '22023';
  end if;
  begin
    insert into public.customers (organization_id, user_id, full_name, nik, birth_date, phone, email, address)
    values (org, auth.uid(), btrim(join_organization.full_name), join_organization.nik, join_organization.birth_date,
      join_organization.phone, nullif(btrim(join_organization.email), ''), btrim(join_organization.address))
    returning id into new_id;
  exception when unique_violation then
    raise exception 'Pendaftaran tidak dapat diproses online. Hubungi petugas untuk meminta kode aktivasi.' using errcode = '22023';
  when check_violation then
    raise exception 'Periksa kembali nama, NIK (16 digit), dan nomor telepon.' using errcode = '22023';
  end;
  return new_id;
end $$;

create function public.my_profiles()
returns table (id uuid, organization_id uuid, organization_name text, portal_enabled boolean, contact_phone text, contact_hours text,
  customer_code text, full_name text, nik text, birth_date date, phone text, email text, address text,
  identity_verified_at timestamptz, unread int)
language sql stable security definer set search_path = ''
as $$
  select c.id, o.id, o.name, o.portal_enabled, o.contact_phone, o.contact_hours, c.customer_code, c.full_name, c.nik, c.birth_date,
    c.phone, c.email, c.address, c.identity_verified_at,
    (select count(*) from public.customer_messages m where m.customer_id = c.id and not m.from_customer and m.read_at is null)::int
  from public.customers c join public.organizations o on o.id = c.organization_id
  where c.user_id = auth.uid() order by o.name
$$;

create function public.update_my_contact(target_customer uuid, new_phone text, new_email text, new_address text)
returns void language plpgsql security definer set search_path = ''
as $$
declare c public.customers;
begin
  c := public.my_customer(target_customer);
  if new_phone is null or new_phone !~ '^\+?[0-9]{8,15}$' or char_length(btrim(coalesce(new_address, ''))) not between 1 and 500
     or char_length(coalesce(new_email, '')) > 254 then
    raise exception 'Periksa kembali telepon, email, dan alamat.' using errcode = '22023';
  end if;
  update public.customers set phone = new_phone, email = nullif(btrim(new_email), ''), address = btrim(new_address) where id = c.id;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Fungsi nasabah: transaksi
-- ---------------------------------------------------------------------------
create function public.my_financings()
returns table (id uuid, customer_id uuid, organization_id uuid, organization_name text, pledge_number text, collateral_id uuid,
  collateral_name text, category public.collateral_category, principal_amount numeric, outstanding_principal numeric,
  tenor_days int, status public.pledge_status, approval_status text, ujrah_amount numeric, ujrah_basis text,
  start_date date, due_date date, created_at timestamptz, ujrah_due numeric)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.customer_id, o.id, o.name, p.pledge_number, g.id, g.name, g.category, p.principal_amount, p.outstanding_principal,
    p.tenor_days, p.status, p.approval_status, p.ujrah_amount, p.ujrah_basis, p.start_date, p.due_date, p.created_at,
    case when p.status in ('active', 'due') then public.ujrah_due(k, (now() at time zone 'Asia/Jakarta')::date) end
  from public.pledges p
  join public.customers c on c.id = p.customer_id and c.user_id = auth.uid()
  join public.organizations o on o.id = p.organization_id
  join public.collaterals g on g.id = p.collateral_id
  left join public.contracts k on k.pledge_id = p.id and k.effective_at is not null and k.superseded_at is null
  order by p.created_at desc
$$;

create function public.my_contracts(target_pledge uuid)
returns table (id uuid, kind text, contract_text text, start_date date, due_date date, signed_at timestamptz,
  effective_at timestamptz, superseded_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select k.id, k.kind, k.contract_text, k.start_date, k.due_date, k.signed_at, k.effective_at, k.superseded_at
  from public.contracts k
  join public.pledges p on p.id = k.pledge_id
  join public.customers c on c.id = p.customer_id and c.user_id = auth.uid()
  where k.pledge_id = target_pledge and k.voided_at is null order by k.prepared_at desc
$$;

create function public.my_payments(target_pledge uuid)
returns table (id uuid, kind text, receipt_number text, amount numeric, principal_part numeric, ujrah_part numeric, paid_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  with mine as (
    select p.id from public.pledges p join public.customers c on c.id = p.customer_id and c.user_id = auth.uid()
    where p.id = target_pledge)
  select d.id, 'disbursement', d.receipt_number, d.amount, d.amount, 0::numeric, d.disbursed_at
    from public.disbursements d join mine on mine.id = d.pledge_id
  union all
  select y.id, y.payment_type, y.receipt_number, y.amount, y.principal_part, y.ujrah_part, y.paid_at
    from public.payments y join mine on mine.id = y.pledge_id
  order by 7
$$;

-- ---------------------------------------------------------------------------
-- 5. Fungsi nasabah: pengajuan
-- ---------------------------------------------------------------------------
create function public.my_requests()
returns table (id uuid, customer_id uuid, organization_id uuid, organization_name text, kind text, collateral_id uuid, pledge_id uuid,
  collateral_name text, amount numeric, tenor_days int, status text, response text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.customer_id, o.id, o.name, r.kind, r.collateral_id, r.pledge_id, coalesce(g.name, pg.name), r.amount, r.tenor_days,
    r.status, r.response, r.created_at
  from public.customer_requests r
  join public.customers c on c.id = r.customer_id and c.user_id = auth.uid()
  join public.organizations o on o.id = r.organization_id
  left join public.collaterals g on g.id = r.collateral_id
  left join public.pledges p on p.id = r.pledge_id
  left join public.collaterals pg on pg.id = p.collateral_id
  order by r.created_at desc
$$;

create function public.submit_pledge_request(
  target_customer uuid, item_category public.collateral_category, item_name text, item_description text,
  item_condition text, wanted_amount numeric, tenor int)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  c public.customers;
  item uuid;
  request uuid;
begin
  c := public.my_customer(target_customer);
  -- Kunci nasabah agar batas jumlah pengajuan tidak terlewati oleh kiriman bersamaan.
  perform 1 from public.customers x where x.id = c.id for update;
  if not exists (select 1 from public.organizations o where o.id = c.organization_id and o.portal_enabled) then
    raise exception 'Pengajuan online sedang tidak tersedia. Hubungi petugas.' using errcode = '22023';
  end if;
  if (select count(*) from public.customer_requests r where r.customer_id = c.id and r.kind = 'pledge' and r.status = 'open') >= 5 then
    raise exception 'Maksimal 5 pengajuan yang menunggu. Tunggu petugas atau batalkan salah satu.' using errcode = '22023';
  end if;
  if item_category is null or char_length(btrim(coalesce(item_name, ''))) not between 1 and 150
     or char_length(btrim(coalesce(item_description, ''))) not between 1 and 2000
     or char_length(btrim(coalesce(item_condition, ''))) not between 1 and 2000 then
    raise exception 'Lengkapi nama, deskripsi, dan kondisi barang.' using errcode = '22023';
  end if;
  if wanted_amount is null or wanted_amount <= 0 or wanted_amount <> trunc(wanted_amount) or tenor is null or tenor not between 1 and 3650 then
    raise exception 'Nilai pinjaman atau jangka waktu tidak valid.' using errcode = '22023';
  end if;
  insert into public.collaterals (organization_id, customer_id, category, name, description, condition_notes)
  values (c.organization_id, c.id, item_category, btrim(item_name), btrim(item_description), btrim(item_condition)) returning id into item;
  insert into public.customer_requests (organization_id, customer_id, kind, collateral_id, amount, tenor_days)
  values (c.organization_id, c.id, 'pledge', item, wanted_amount, tenor) returning id into request;
  return request;
end $$;

create function public.submit_extension_request(target_pledge uuid, tenor int, reduction numeric, request_notes text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  p public.pledges;
  max_days int;
  request uuid;
begin
  select x.* into p from public.pledges x join public.customers c on c.id = x.customer_id and c.user_id = auth.uid()
    where x.id = target_pledge for update of x;
  if p.id is null then raise exception 'Pembiayaan tidak ditemukan.' using errcode = '42501'; end if;
  if p.status not in ('active', 'due') then
    raise exception 'Pembiayaan ini tidak sedang berjalan.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organizations o where o.id = p.organization_id and o.portal_enabled) then
    raise exception 'Pengajuan online sedang tidak tersedia. Hubungi petugas.' using errcode = '22023';
  end if;
  if exists (select 1 from public.customer_requests r where r.pledge_id = p.id and r.status = 'open') then
    raise exception 'Perpanjangan untuk pinjaman ini sudah diajukan.' using errcode = '22023';
  end if;
  select f.max_tenor_days into max_days from public.financing_policies f join public.collaterals g on g.category = f.category
    where f.organization_id = p.organization_id and g.id = p.collateral_id;
  if tenor is null or tenor < 1 or tenor > coalesce(max_days, 3650) then
    raise exception 'Jangka waktu harus 1–% hari.', coalesce(max_days, 3650) using errcode = '22023';
  end if;
  if reduction is null or reduction < 0 or reduction <> trunc(reduction) or reduction >= p.outstanding_principal then
    raise exception 'Pengurangan pokok harus 0 atau lebih dan kurang dari sisa pokok.' using errcode = '22023';
  end if;
  if char_length(coalesce(request_notes, '')) > 500 then
    raise exception 'Catatan maksimal 500 karakter.' using errcode = '22023';
  end if;
  insert into public.customer_requests (organization_id, customer_id, kind, pledge_id, amount, tenor_days, notes)
  values (p.organization_id, p.customer_id, 'extension', p.id, reduction, tenor, nullif(btrim(request_notes), '')) returning id into request;
  return request;
end $$;

create function public.cancel_my_request(target_request uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.customer_requests r set status = 'cancelled', handled_at = now()
    where r.id = target_request and r.status = 'open'
      and exists (select 1 from public.customers c where c.id = r.customer_id and c.user_id = auth.uid());
  if not found then raise exception 'Pengajuan tidak ditemukan atau sudah ditangani.' using errcode = '42501'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Fungsi nasabah: bantuan
-- ---------------------------------------------------------------------------
create function public.my_messages(target_customer uuid)
returns table (id uuid, from_customer boolean, body text, sender_name text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select * from (
    select m.id, m.from_customer, m.body, m.sender_name, m.created_at from public.customer_messages m
    join public.customers c on c.id = m.customer_id and c.user_id = auth.uid()
    where m.customer_id = target_customer order by m.created_at desc limit 100) latest
  order by latest.created_at
$$;

create function public.send_my_message(target_customer uuid, message text)
returns void language plpgsql security definer set search_path = ''
as $$
declare c public.customers;
begin
  c := public.my_customer(target_customer);
  if char_length(btrim(coalesce(message, ''))) not between 1 and 2000 then
    raise exception 'Pesan harus 1–2.000 karakter.' using errcode = '22023';
  end if;
  perform 1 from public.customers x where x.id = c.id for update;
  if (select count(*) from public.customer_messages m
      where m.customer_id = c.id and m.from_customer and m.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'Terlalu banyak pesan. Coba lagi nanti.' using errcode = '22023';
  end if;
  insert into public.customer_messages (organization_id, customer_id, from_customer, body, sender_id, sender_name, created_at)
  values (c.organization_id, c.id, true, btrim(message), auth.uid(), c.full_name, clock_timestamp());
end $$;

create function public.mark_my_messages_read(target_customer uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare c public.customers;
begin
  c := public.my_customer(target_customer);
  update public.customer_messages set read_at = now() where customer_id = c.id and not from_customer and read_at is null;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Foto: nasabah melihat foto barangnya dan mengunggah selama pengajuan menunggu
-- ---------------------------------------------------------------------------
create function public.owns_collateral_photo(object_name text, for_upload boolean)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare item uuid;
begin
  if object_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[^/]+$' then
    return false;
  end if;
  select g.id into item from public.collaterals g join public.customers c on c.id = g.customer_id and c.user_id = auth.uid()
    where g.id = split_part(object_name, '/', 2)::uuid and g.organization_id = split_part(object_name, '/', 1)::uuid;
  if item is null then return false; end if;
  if not for_upload then return true; end if;
  return exists (select 1 from public.customer_requests r where r.collateral_id = item and r.status = 'open')
    and (select count(*) from storage.objects o where o.bucket_id = 'collateral-photos'
         and starts_with(o.name, split_part(object_name, '/', 1) || '/' || item || '/')) < 10;
end $$;
create policy "customers view own collateral photos" on storage.objects for select to authenticated
  using (bucket_id = 'collateral-photos' and public.owns_collateral_photo(name, false));
create policy "customers add photos to open requests" on storage.objects for insert to authenticated
  with check (bucket_id = 'collateral-photos' and public.owns_collateral_photo(name, true));

-- ---------------------------------------------------------------------------
-- 8. Hak akses
-- ---------------------------------------------------------------------------
revoke all on public.portal_codes, public.customer_requests, public.customer_messages, public.request_list, public.message_threads
  from anon, authenticated;
grant select on public.customer_requests, public.customer_messages, public.request_list, public.message_threads to authenticated;

revoke execute on function
  public.lock_customer_as_staff(uuid), public.close_requests(), public.my_customer(uuid),
  public.set_portal_settings(uuid, boolean, text, text), public.create_portal_code(uuid), public.revoke_portal_access(uuid),
  public.reject_request(uuid, text), public.reply_customer(uuid, text), public.portal_organization(text),
  public.redeem_portal_code(text), public.join_organization(text, text, text, date, text, text, text), public.my_profiles(),
  public.update_my_contact(uuid, text, text, text), public.my_financings(), public.my_contracts(uuid), public.my_payments(uuid),
  public.my_requests(), public.submit_pledge_request(uuid, public.collateral_category, text, text, text, numeric, int),
  public.submit_extension_request(uuid, int, numeric, text), public.cancel_my_request(uuid), public.my_messages(uuid),
  public.send_my_message(uuid, text), public.mark_my_messages_read(uuid), public.owns_collateral_photo(text, boolean)
from public, anon, authenticated;
grant execute on function
  public.set_portal_settings(uuid, boolean, text, text), public.create_portal_code(uuid), public.revoke_portal_access(uuid),
  public.reject_request(uuid, text), public.reply_customer(uuid, text), public.portal_organization(text),
  public.redeem_portal_code(text), public.join_organization(text, text, text, date, text, text, text), public.my_profiles(),
  public.update_my_contact(uuid, text, text, text), public.my_financings(), public.my_contracts(uuid), public.my_payments(uuid),
  public.my_requests(), public.submit_pledge_request(uuid, public.collateral_category, text, text, text, numeric, int),
  public.submit_extension_request(uuid, int, numeric, text), public.cancel_my_request(uuid), public.my_messages(uuid),
  public.send_my_message(uuid, text), public.mark_my_messages_read(uuid), public.owns_collateral_photo(text, boolean)
to authenticated;

commit;
