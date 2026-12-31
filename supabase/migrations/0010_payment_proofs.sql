-- Tahap 10: konfirmasi pelunasan lewat transfer.
-- Jalankan setelah 0009.
--
-- Nasabah mengirim bukti transfer dari portal; pembayaran baru tercatat setelah kasir mencocokkannya
-- dengan mutasi rekening. Tagihan dihitung pada tanggal transfer, bukan tanggal pemeriksaan.
begin;

-- ---------------------------------------------------------------------------
-- 1. Rekening tujuan: hanya pemilik yang boleh mengubah
-- ---------------------------------------------------------------------------
alter table public.organizations
  add column bank_name text,
  add column bank_account text,
  add column bank_holder text,
  add constraint organizations_bank_complete check (num_nonnulls(bank_name, bank_account, bank_holder) in (0, 3));

create function public.set_payment_account(org_id uuid, bank text, account text, holder text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  new_bank text := nullif(btrim(bank), '');
  new_account text := nullif(regexp_replace(coalesce(account, ''), '[\s.-]', '', 'g'), '');
  new_holder text := nullif(btrim(holder), '');
begin
  if not public.has_org_role(org_id, '{owner}') then
    raise exception 'Hanya pemilik yang berwenang mengubah rekening.' using errcode = '42501';
  end if;
  if num_nonnulls(new_bank, new_account, new_holder) not in (0, 3) then
    raise exception 'Lengkapi nama bank, nomor rekening, dan nama pemilik rekening, atau kosongkan semuanya.' using errcode = '22023';
  end if;
  if char_length(new_bank) not between 2 and 60 or new_account !~ '^[0-9]{5,20}$' or char_length(new_holder) not between 3 and 100 then
    raise exception 'Periksa kembali nama bank, nomor rekening (5–20 digit), dan nama pemilik rekening.' using errcode = '22023';
  end if;
  update public.organizations set bank_name = new_bank, bank_account = new_account, bank_holder = new_holder where id = org_id;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Bukti transfer
-- ---------------------------------------------------------------------------
create table public.payment_proofs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null references public.customers(id),
  pledge_id uuid not null,
  contract_id uuid not null references public.contracts(id),
  paid_on date not null,
  principal_part numeric(18,2) not null check (principal_part >= 0),
  ujrah_part numeric(18,2) not null check (ujrah_part >= 0),
  amount numeric(18,2) not null check (amount > 0 and amount = principal_part + ujrah_part),
  -- Rekening yang ditampilkan kepada nasabah saat mengirim bukti.
  sent_to text not null,
  sender text not null,
  file_path text not null unique,
  status text not null default 'open' check (status in ('open', 'confirmed', 'rejected', 'cancelled')),
  response text,
  payment_id uuid unique references public.payments(id),
  handled_by uuid references auth.users(id) on delete set null,
  handled_by_name text,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (organization_id, pledge_id) references public.pledges (organization_id, id)
);
create unique index proofs_one_open_per_pledge on public.payment_proofs (pledge_id) where status = 'open';
create index proofs_org_idx on public.payment_proofs (organization_id, status, created_at);
create index proofs_pledge_idx on public.payment_proofs (pledge_id, created_at desc);
create index proofs_customer_idx on public.payment_proofs (customer_id, created_at desc);
alter table public.payment_proofs enable row level security;
create policy "members read payment proofs" on public.payment_proofs for select to authenticated
  using (public.is_org_member(organization_id));

create view public.payment_proof_list with (security_invoker = true) as
  select r.id, r.organization_id, r.customer_id, r.pledge_id, r.paid_on, r.amount, r.principal_part, r.ujrah_part, r.sent_to, r.sender,
    r.file_path, r.status, r.response, r.handled_by_name, r.handled_at, r.created_at,
    c.full_name as customer_name, p.pledge_number, g.name as collateral_name
  from public.payment_proofs r
  join public.customers c on c.id = r.customer_id
  join public.pledges p on p.id = r.pledge_id
  join public.collaterals g on g.id = p.collateral_id;

-- Selama ada bukti yang belum diperiksa, pembayaran lain ditahan agar uang yang sama tidak tercatat dua kali.
create function public.block_payment_with_open_proof()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.payment_proofs r where r.pledge_id = new.pledge_id and r.status = 'open') then
    raise exception 'Ada bukti transfer yang belum diperiksa. Konfirmasi atau tolak dulu.' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger payments_block_open_proof before insert on public.payments
  for each row execute function public.block_payment_with_open_proof();

-- ---------------------------------------------------------------------------
-- 3. Fungsi nasabah
-- ---------------------------------------------------------------------------
-- Rekening tujuan dan tagihan untuk tiap tanggal transfer yang diterima: hari ini sampai 7 hari ke belakang,
-- tidak sebelum akad berjalan dimulai. Kosong bila pembayaran lewat transfer tidak tersedia.
create function public.my_transfer_options(target_pledge uuid)
returns table (paid_on date, principal numeric, ujrah numeric, total numeric, bank_name text, bank_account text, bank_holder text)
language sql stable security definer set search_path = ''
as $$
  select d.day::date, p.outstanding_principal, u.fee, p.outstanding_principal + u.fee, o.bank_name, o.bank_account, o.bank_holder
  from public.pledges p
  join public.customers c on c.id = p.customer_id and c.user_id = auth.uid()
  join public.organizations o on o.id = p.organization_id and o.portal_enabled and o.bank_account is not null
  join public.contracts k on k.pledge_id = p.id and k.effective_at is not null and k.superseded_at is null
  cross join lateral (select (now() at time zone 'Asia/Jakarta')::date as today) t
  cross join lateral generate_series(greatest(k.start_date, t.today - 7)::timestamp, t.today::timestamp, interval '1 day') as d(day)
  cross join lateral (select public.ujrah_due(k, d.day::date) as fee) u
  where p.id = target_pledge and p.status in ('active', 'due')
  order by d.day desc
$$;

create function public.my_payment_proofs()
returns table (id uuid, pledge_id uuid, collateral_name text, paid_on date, amount numeric, sender text, file_path text, status text,
  response text, handled_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.pledge_id, g.name, r.paid_on, r.amount, r.sender, r.file_path, r.status, r.response, r.handled_at, r.created_at
  from public.payment_proofs r
  join public.customers c on c.id = r.customer_id and c.user_id = auth.uid()
  join public.pledges p on p.id = r.pledge_id
  join public.collaterals g on g.id = p.collateral_id
  order by r.created_at desc
$$;

create function public.submit_payment_proof(
  target_pledge uuid, transfer_date date, expected_total numeric, sender_info text, proof_path text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  p public.pledges;
  opt record;
  k_id uuid;
  new_id uuid;
begin
  select x.* into p from public.pledges x join public.customers c on c.id = x.customer_id and c.user_id = auth.uid()
    where x.id = target_pledge for update of x;
  if p.id is null then raise exception 'Pembiayaan tidak ditemukan.' using errcode = '42501'; end if;
  if p.status not in ('active', 'due') then
    raise exception 'Pembiayaan ini tidak sedang berjalan.' using errcode = '22023';
  end if;
  if exists (select 1 from public.payment_proofs r where r.pledge_id = p.id and r.status = 'open') then
    raise exception 'Bukti transfer untuk pinjaman ini sudah dikirim dan menunggu diperiksa.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.my_transfer_options(p.id)) then
    raise exception 'Pembayaran lewat transfer sedang tidak tersedia. Hubungi petugas.' using errcode = '22023';
  end if;
  select * into opt from public.my_transfer_options(p.id) x where x.paid_on = transfer_date;
  if opt.paid_on is null then
    raise exception 'Tanggal transfer harus dalam 7 hari terakhir dan setelah akad dimulai. Jika lebih lama, hubungi petugas.' using errcode = '22023';
  end if;
  if expected_total is distinct from opt.total then
    raise exception 'Tagihan untuk tanggal itu %. Muat ulang halaman lalu periksa kembali.', public.format_rupiah(opt.total) using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(sender_info, ''))) not between 3 and 120 then
    raise exception 'Isi bank dan nama pengirim (3–120 karakter).' using errcode = '22023';
  end if;
  if proof_path is null or not starts_with(proof_path, p.organization_id || '/' || p.id || '/')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'payment-proofs' and o.name = proof_path)
     or exists (select 1 from public.payment_proofs r where r.file_path = proof_path) then
    raise exception 'Unggah foto atau PDF bukti transfer lebih dulu.' using errcode = '22023';
  end if;
  select k.id into strict k_id from public.contracts k
    where k.pledge_id = p.id and k.effective_at is not null and k.superseded_at is null;
  insert into public.payment_proofs (organization_id, customer_id, pledge_id, contract_id, paid_on, principal_part, ujrah_part,
    amount, sent_to, sender, file_path)
  values (p.organization_id, p.customer_id, p.id, k_id, transfer_date, opt.principal, opt.ujrah, opt.total,
    opt.bank_name || ' ' || opt.bank_account || ' a.n. ' || opt.bank_holder, btrim(sender_info), proof_path)
  returning id into new_id;
  return new_id;
end $$;

create function public.cancel_my_payment_proof(target_proof uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.payment_proofs r set status = 'cancelled', handled_at = now()
    where r.id = target_proof and r.status = 'open'
      and exists (select 1 from public.customers c where c.id = r.customer_id and c.user_id = auth.uid());
  if not found then raise exception 'Bukti transfer tidak ditemukan atau sudah diperiksa.' using errcode = '42501'; end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Fungsi petugas
-- ---------------------------------------------------------------------------
create function public.confirm_payment_proof(target_proof uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  p public.pledges;
  r public.payment_proofs;
  k public.contracts;
  payment uuid;
begin
  -- Pembiayaan dikunci lebih dulu, lalu bukti dibaca ulang.
  select * into r from public.payment_proofs where id = target_proof;
  p := public.lock_active_pledge(r.pledge_id);
  select * into r from public.payment_proofs where id = target_proof for update;
  if r.status <> 'open' then raise exception 'Bukti transfer ini sudah ditangani.' using errcode = '22023'; end if;
  if exists (select 1 from public.customers c where c.id = r.customer_id and c.user_id = auth.uid()) then
    raise exception 'Bukti transfer Anda sendiri harus diperiksa petugas lain.' using errcode = '42501';
  end if;
  select * into strict k from public.contracts
    where pledge_id = p.id and effective_at is not null and superseded_at is null;
  if k.id <> r.contract_id then
    raise exception 'Akad sudah berubah sejak bukti ini dikirim. Tolak bukti ini dan hubungi nasabah.' using errcode = '22023';
  end if;
  update public.payment_proofs set status = 'confirmed', handled_by = auth.uid(), handled_by_name = public.my_display_name(),
    handled_at = now() where id = r.id;
  payment := public.insert_payment(p, k.id, 'settlement', p.outstanding_principal, public.ujrah_due(k, r.paid_on), r.amount,
    'transfer', r.sender || ', ditransfer ' || to_char(r.paid_on, 'DD-MM-YYYY'));
  update public.payment_proofs set payment_id = payment where id = r.id;
  update public.contracts set voided_at = now()
    where pledge_id = p.id and voided_at is null and effective_at is null;
  update public.pledges set status = 'redeemed', outstanding_principal = 0 where id = p.id;
  return payment;
end $$;

create function public.reject_payment_proof(target_proof uuid, reason text)
returns void language plpgsql security definer set search_path = ''
as $$
declare r public.payment_proofs;
begin
  select * into r from public.payment_proofs where id = target_proof for update;
  if r.id is null or not public.has_org_role(r.organization_id, '{owner,admin,cashier}') then
    raise exception 'Bukti transfer tidak ditemukan atau Anda tidak berwenang.' using errcode = '42501';
  end if;
  if r.status <> 'open' then raise exception 'Bukti transfer ini sudah ditangani.' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(reason, ''))) not between 1 and 500 then
    raise exception 'Alasan wajib diisi (maksimal 500 karakter).' using errcode = '22023';
  end if;
  update public.payment_proofs set status = 'rejected', response = btrim(reason), handled_by = auth.uid(),
    handled_by_name = public.my_display_name(), handled_at = now() where id = r.id;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Berkas: bucket privat, path {organization_id}/{pledge_id}/{berkas}.
--    Tidak ada kebijakan ubah/hapus, jadi bukti yang sudah dikirim tetap utuh.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 10485760, '{image/jpeg,image/png,image/webp,application/pdf}');

create function public.can_access_payment_proof(object_name text, for_upload boolean)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare
  p public.pledges;
  mine boolean;
begin
  if object_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[^/]+$' then
    return false;
  end if;
  select * into p from public.pledges x
    where x.id = split_part(object_name, '/', 2)::uuid and x.organization_id = split_part(object_name, '/', 1)::uuid;
  if p.id is null then return false; end if;
  mine := exists (select 1 from public.customers c where c.id = p.customer_id and c.user_id = auth.uid());
  if not for_upload then return mine or public.is_org_member(p.organization_id); end if;
  return mine and exists (select 1 from public.my_transfer_options(p.id))
    and not exists (select 1 from public.payment_proofs r where r.pledge_id = p.id and r.status = 'open')
    and (select count(*) from storage.objects o where o.bucket_id = 'payment-proofs'
         and starts_with(o.name, p.organization_id || '/' || p.id || '/')) < 20;
end $$;
create policy "view payment proofs" on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and public.can_access_payment_proof(name, false));
create policy "customers add payment proofs" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and public.can_access_payment_proof(name, true));

-- ---------------------------------------------------------------------------
-- 6. Hak akses
-- ---------------------------------------------------------------------------
revoke all on public.payment_proofs, public.payment_proof_list from anon, authenticated;
grant select on public.payment_proofs, public.payment_proof_list to authenticated;

revoke execute on function
  public.block_payment_with_open_proof(), public.set_payment_account(uuid, text, text, text), public.my_transfer_options(uuid),
  public.my_payment_proofs(), public.submit_payment_proof(uuid, date, numeric, text, text), public.cancel_my_payment_proof(uuid),
  public.confirm_payment_proof(uuid), public.reject_payment_proof(uuid, text), public.can_access_payment_proof(text, boolean)
from public, anon, authenticated;
grant execute on function
  public.set_payment_account(uuid, text, text, text), public.my_transfer_options(uuid),
  public.my_payment_proofs(), public.submit_payment_proof(uuid, date, numeric, text, text), public.cancel_my_payment_proof(uuid),
  public.confirm_payment_proof(uuid), public.reject_payment_proof(uuid, text), public.can_access_payment_proof(text, boolean)
to authenticated;

commit;
