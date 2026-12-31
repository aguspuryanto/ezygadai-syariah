-- Tahap 11: log aktivitas.
-- Jalankan setelah 0010.
--
-- Dicatat oleh trigger dalam transaksi yang sama dengan perubahannya, jadi berlaku untuk semua jalur
-- (aplikasi maupun API) dan ikut batal bila perubahannya gagal. Nilai data pribadi (NIK, telepon,
-- alamat) tidak disalin ke log; hanya nama kolom yang berubah. Kejadian sebelum migrasi ini tidak ada.
begin;

-- ---------------------------------------------------------------------------
-- 1. Tabel: hanya dapat ditambah oleh trigger dan dibaca pemilik/admin
-- ---------------------------------------------------------------------------
create table public.activity_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  -- Tanpa foreign key dan dengan nama tersalin, agar catatan tetap utuh setelah akun atau data dihapus.
  actor_id uuid,
  actor_name text not null,
  -- Peran saat kejadian; kosong bila pelakunya nasabah atau sistem.
  actor_role public.member_role,
  area text not null check (area in ('customer', 'collateral', 'financing', 'payment', 'settings', 'member')),
  action text not null,
  subject text not null,
  link_kind text check (link_kind in ('customer', 'collateral', 'pledge')),
  link_id uuid,
  detail text,
  created_at timestamptz not null default clock_timestamp(),
  check (num_nulls(link_kind, link_id) in (0, 2))
);
create index activity_org_idx on public.activity_logs (organization_id, id desc);
create index activity_actor_idx on public.activity_logs (organization_id, actor_id, id desc);
alter table public.activity_logs enable row level security;
create policy "managers read activity logs" on public.activity_logs for select to authenticated
  using (public.has_org_role(organization_id, '{owner,admin}'));
revoke all on public.activity_logs from anon, authenticated;
grant select on public.activity_logs to authenticated;

-- Pelaku untuk pilihan saringan, termasuk yang sudah keluar.
create function public.activity_actors(org_id uuid)
returns table (actor_id uuid, actor_name text)
language sql stable security invoker set search_path = ''
as $$
  select * from (
    select distinct on (l.actor_id) l.actor_id, l.actor_name from public.activity_logs l
    where l.organization_id = org_id and l.actor_id is not null
    order by l.actor_id, l.id desc) latest
  order by actor_name
$$;

-- ---------------------------------------------------------------------------
-- 2. Pembantu
-- ---------------------------------------------------------------------------
create function public.write_activity(
  org uuid, area text, action text, subject text, link_kind text, link_id uuid, detail text, known_role public.member_role default null)
returns void language sql volatile security definer set search_path = ''
as $$
  insert into public.activity_logs (organization_id, actor_id, actor_name, actor_role, area, action, subject, link_kind, link_id, detail)
  select o.id, auth.uid(), coalesce(public.my_display_name(), 'Sistem'),
    coalesce(known_role, (select m.role from public.organization_members m where m.organization_id = o.id and m.user_id = auth.uid())),
    area, action, coalesce(subject, '-'), link_kind, link_id, left(nullif(btrim(detail), ''), 1000)
  -- Kosong bila perusahaannya sendiri sedang dihapus.
  from public.organizations o where o.id = org
$$;

create function public.pledge_subject(target_pledge uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select p.pledge_number || ' · ' || c.full_name from public.pledges p join public.customers c on c.id = p.customer_id where p.id = target_pledge
$$;

create function public.role_label(r public.member_role)
returns text language sql immutable set search_path = ''
as $$ select case r when 'owner' then 'Pemilik' when 'admin' then 'Admin' when 'appraiser' then 'Penaksir' when 'cashier' then 'Kasir' else 'Hanya lihat' end $$;

create function public.pay_label(amount numeric, method text, reference text)
returns text language sql immutable set search_path = ''
as $$ select public.format_rupiah(amount) || case method when 'cash' then ', tunai' else ', transfer (' || coalesce(reference, '-') || ')' end $$;

-- ---------------------------------------------------------------------------
-- 3. Nasabah dan barang
-- ---------------------------------------------------------------------------
create function public.log_customer()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  changed text;
  who text;
begin
  if tg_op = 'DELETE' then
    perform public.write_activity(old.organization_id, 'customer', 'customer.deleted', old.full_name || ' · ' || old.customer_code, null, null, null);
    return null;
  end if;
  who := new.full_name || ' · ' || new.customer_code;
  if tg_op = 'INSERT' then
    perform public.write_activity(new.organization_id, 'customer', 'customer.created', who, 'customer', new.id, null);
    return null;
  end if;
  changed := concat_ws(', ',
    case when new.full_name is distinct from old.full_name then 'nama (sebelumnya ' || old.full_name || ')' end,
    case when new.nik is distinct from old.nik then 'NIK' end,
    case when new.birth_date is distinct from old.birth_date then 'tanggal lahir' end,
    case when new.phone is distinct from old.phone then 'telepon' end,
    case when new.email is distinct from old.email then 'email' end,
    case when new.address is distinct from old.address then 'alamat' end);
  if changed <> '' then
    perform public.write_activity(new.organization_id, 'customer', 'customer.updated', who, 'customer', new.id,
      'Berubah: ' || changed || case when old.identity_verified_at is not null and new.identity_verified_at is null
        then '. Verifikasi identitas batal.' else '' end);
  end if;
  if new.identity_verified_at is not null and new.identity_verified_at is distinct from old.identity_verified_at then
    perform public.write_activity(new.organization_id, 'customer', 'customer.verified', who, 'customer', new.id, null);
  end if;
  if new.user_id is distinct from old.user_id then
    perform public.write_activity(new.organization_id, 'customer',
      case when new.user_id is null then 'customer.portal_revoked' else 'customer.portal_linked' end, who, 'customer', new.id, null);
  end if;
  return null;
end $$;
create trigger customers_log after insert or update or delete on public.customers
  for each row execute function public.log_customer();

-- Kode aktivasi memberi akses ke data nasabah, jadi pembuatannya dicatat (kodenya tidak).
create function public.log_portal_code()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  c public.customers;
begin
  select * into c from public.customers where id = coalesce(new.customer_id, old.customer_id);
  if c.id is null then return null; end if;
  if tg_op <> 'DELETE' then
    perform public.write_activity(c.organization_id, 'customer', 'customer.portal_code', c.full_name || ' · ' || c.customer_code, 'customer', c.id, null);
  -- Kode yang terpakai sudah tercatat sebagai akun terhubung; yang dihapus petugas dicatat di sini.
  elsif public.is_org_member(c.organization_id) then
    perform public.write_activity(c.organization_id, 'customer', 'customer.portal_code_removed', c.full_name || ' · ' || c.customer_code, 'customer', c.id, null);
  end if;
  return null;
end $$;
create trigger portal_codes_log after insert or update or delete on public.portal_codes
  for each row execute function public.log_portal_code();

create function public.log_collateral()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  owner_name text;
  changed text;
begin
  select ' · ' || c.full_name into owner_name from public.customers c where c.id = coalesce(new.customer_id, old.customer_id);
  if tg_op = 'DELETE' then
    perform public.write_activity(old.organization_id, 'collateral', 'collateral.deleted', concat(old.name, owner_name), null, null, null);
  elsif tg_op = 'INSERT' then
    perform public.write_activity(new.organization_id, 'collateral', 'collateral.created', concat(new.name, owner_name), 'collateral', new.id, null);
  else
    changed := concat_ws(', ',
      case when new.name is distinct from old.name then 'nama (sebelumnya ' || old.name || ')' end,
      case when new.category is distinct from old.category then 'kategori' end,
      case when new.description is distinct from old.description then 'deskripsi' end,
      case when new.condition_notes is distinct from old.condition_notes then 'kondisi' end,
      case when new.metadata is distinct from old.metadata then 'data tambahan' end);
    if changed <> '' then
      perform public.write_activity(new.organization_id, 'collateral', 'collateral.updated', concat(new.name, owner_name), 'collateral', new.id, 'Berubah: ' || changed);
    end if;
  end if;
  return null;
end $$;
create trigger collaterals_log after insert or update or delete on public.collaterals
  for each row execute function public.log_collateral();

create function public.log_appraisal()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.write_activity(new.organization_id, 'collateral', 'collateral.appraised',
    (select g.name || ' · ' || c.full_name from public.collaterals g join public.customers c on c.id = g.customer_id where g.id = new.collateral_id),
    'collateral', new.collateral_id,
    'Taksiran ' || public.format_rupiah(new.appraised_value) || ', harga pasar ' || public.format_rupiah(new.market_value));
  return null;
end $$;
create trigger appraisals_log after insert on public.appraisals
  for each row execute function public.log_appraisal();

-- ---------------------------------------------------------------------------
-- 4. Pembiayaan, akad, dan uang
-- ---------------------------------------------------------------------------
create function public.log_pledge()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  act text;
begin
  if tg_op = 'INSERT' then
    perform public.write_activity(new.organization_id, 'financing', 'financing.proposed', public.pledge_subject(new.id), 'pledge', new.id,
      public.format_rupiah(new.principal_amount) || coalesce(', ' || new.tenor_days || ' hari', ''));
    return null;
  end if;
  act := case
    when new.approval_status is distinct from old.approval_status and new.approval_status = 'approved' then 'financing.approved'
    when new.approval_status is distinct from old.approval_status and new.approval_status = 'rejected' then 'financing.rejected'
    when new.status = 'cancelled' and old.status <> 'cancelled' then 'financing.cancelled' end;
  if act is not null then
    perform public.write_activity(new.organization_id, 'financing', act, public.pledge_subject(new.id), 'pledge', new.id,
      case when act = 'financing.approved' then concat_ws('. ', public.format_rupiah(new.principal_amount), new.decision_notes) else new.decision_notes end);
  end if;
  return null;
end $$;
create trigger pledges_log after insert or update on public.pledges
  for each row execute function public.log_pledge();

create function public.log_contract()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  act text;
  terms text := public.format_rupiah(new.principal_amount) || ', ujrah ' || public.format_rupiah(new.ujrah_amount)
    || ', jatuh tempo ' || to_char(new.due_date, 'DD-MM-YYYY');
begin
  if tg_op = 'INSERT' then
    act := case new.kind when 'extension' then 'contract.extension_prepared' else 'contract.prepared' end;
  elsif new.signed_at is not null and old.signed_at is null then
    act := case new.kind when 'extension' then 'contract.extension_signed' else 'contract.signed' end;
  elsif new.voided_at is not null and old.voided_at is null then
    act := case new.kind when 'extension' then 'contract.extension_voided' else 'contract.voided' end;
  -- Berlakunya akad baru sudah tercatat sebagai pencairan.
  elsif new.kind = 'extension' and new.effective_at is not null and old.effective_at is null then
    act := 'contract.extended';
  end if;
  if act is not null then
    perform public.write_activity(new.organization_id, 'financing', act, public.pledge_subject(new.pledge_id), 'pledge', new.pledge_id, terms);
  end if;
  return null;
end $$;
create trigger contracts_log after insert or update on public.contracts
  for each row execute function public.log_contract();

create function public.log_money()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'disbursements' then
    perform public.write_activity(new.organization_id, 'payment', 'payment.disbursed', public.pledge_subject(new.pledge_id), 'pledge', new.pledge_id,
      new.receipt_number || ': ' || public.pay_label(new.amount, new.method, new.reference));
  else
    perform public.write_activity(new.organization_id, 'payment',
      case new.payment_type when 'settlement' then 'payment.settled' when 'extension' then 'payment.extension' else 'payment.received' end,
      public.pledge_subject(new.pledge_id), 'pledge', new.pledge_id,
      new.receipt_number || ': ' || public.pay_label(new.amount, new.method, new.reference));
  end if;
  return null;
end $$;
create trigger disbursements_log after insert on public.disbursements
  for each row execute function public.log_money();
create trigger payments_log after insert on public.payments
  for each row execute function public.log_money();

create function public.log_return()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.write_activity(new.organization_id, 'financing', 'financing.returned', public.pledge_subject(new.pledge_id), 'pledge', new.pledge_id,
    new.handover_number || ': diterima ' || new.receiver_name || case new.received_by when 'proxy' then ' (penerima kuasa)' else '' end);
  return null;
end $$;
create trigger collateral_returns_log after insert on public.collateral_returns
  for each row execute function public.log_return();

create function public.log_proof()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.write_activity(new.organization_id, 'payment',
    case new.status when 'confirmed' then 'payment.proof_confirmed' else 'payment.proof_rejected' end,
    public.pledge_subject(new.pledge_id), 'pledge', new.pledge_id,
    concat_ws('. ', public.format_rupiah(new.amount) || ' dari ' || new.sender || ', tanggal ' || to_char(new.paid_on, 'DD-MM-YYYY'), new.response));
  return null;
end $$;
create trigger payment_proofs_log after update of status on public.payment_proofs
  for each row when (old.status = 'open' and new.status in ('confirmed', 'rejected')) execute function public.log_proof();

create function public.log_request_rejected()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.pledge_id is not null then
    perform public.write_activity(new.organization_id, 'financing', 'request.rejected', public.pledge_subject(new.pledge_id), 'pledge', new.pledge_id, new.response);
  else
    perform public.write_activity(new.organization_id, 'financing', 'request.rejected',
      (select g.name || ' · ' || c.full_name from public.collaterals g join public.customers c on c.id = g.customer_id where g.id = new.collateral_id),
      'collateral', new.collateral_id, new.response);
  end if;
  return null;
end $$;
create trigger customer_requests_log after update of status on public.customer_requests
  for each row when (old.status = 'open' and new.status = 'rejected') execute function public.log_request_rejected();

-- ---------------------------------------------------------------------------
-- 5. Pengaturan: nilai lama dan baru ikut dicatat
-- ---------------------------------------------------------------------------
create function public.log_policy()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  category text := case new.category when 'gold' then 'Emas' when 'vehicle' then 'Kendaraan' when 'electronics' then 'Elektronik' else 'Lainnya' end;
  limit_new text := replace(trim_scale(new.max_percent)::text, '.', ',') || '%, maksimal ' || new.max_tenor_days || ' hari';
  limit_old text;
  fee_new text := case new.ujrah_method when 'flat' then public.format_rupiah(new.ujrah_rate)
    when 'appraisal' then replace(trim_scale(new.ujrah_rate)::text, '.', ',') || '% dari taksiran' end || ' per ' || new.ujrah_period_days || ' hari';
  fee_old text;
begin
  if tg_op = 'UPDATE' then
    limit_old := replace(trim_scale(old.max_percent)::text, '.', ',') || '%, maksimal ' || old.max_tenor_days || ' hari';
    fee_old := case old.ujrah_method when 'flat' then public.format_rupiah(old.ujrah_rate)
      when 'appraisal' then replace(trim_scale(old.ujrah_rate)::text, '.', ',') || '% dari taksiran' end || ' per ' || old.ujrah_period_days || ' hari';
  end if;
  if limit_new is distinct from limit_old then
    perform public.write_activity(new.organization_id, 'settings', 'settings.policy', category, null, null, coalesce(limit_old || ' → ', '') || limit_new);
  end if;
  if fee_new is distinct from fee_old then
    perform public.write_activity(new.organization_id, 'settings', 'settings.ujrah', category, null, null, coalesce(fee_old || ' → ', '') || fee_new);
  end if;
  return null;
end $$;
create trigger financing_policies_log after insert or update on public.financing_policies
  for each row execute function public.log_policy();

create function public.log_template()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform public.write_activity(new.organization_id, 'settings', 'settings.template',
    case new.kind when 'extension' then 'Akad perpanjangan' else 'Akad baru' end || ' versi ' || new.version, null, null,
    'Ditinjau ' || new.reviewed_by || ', ' || to_char(new.reviewed_on, 'DD-MM-YYYY'));
  return null;
end $$;
create trigger contract_templates_log after insert on public.contract_templates
  for each row execute function public.log_template();

create function public.log_organization()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.name is distinct from old.name then
    perform public.write_activity(new.id, 'settings', 'settings.name', new.name, null, null, 'Sebelumnya: ' || old.name);
  end if;
  if (new.portal_enabled, new.contact_phone, new.contact_hours) is distinct from (old.portal_enabled, old.contact_phone, old.contact_hours) then
    perform public.write_activity(new.id, 'settings', 'settings.portal', 'Portal nasabah', null, null, concat_ws(', ',
      case when new.portal_enabled is distinct from old.portal_enabled then case when new.portal_enabled then 'pendaftaran online diaktifkan' else 'pendaftaran online dimatikan' end end,
      case when new.contact_phone is distinct from old.contact_phone then 'telepon ' || coalesce(old.contact_phone, 'kosong') || ' → ' || coalesce(new.contact_phone, 'kosong') end,
      case when new.contact_hours is distinct from old.contact_hours then 'jam layanan diubah' end));
  end if;
  if (new.bank_name, new.bank_account, new.bank_holder) is distinct from (old.bank_name, old.bank_account, old.bank_holder) then
    perform public.write_activity(new.id, 'settings', 'settings.bank', 'Rekening tujuan', null, null,
      coalesce(old.bank_name || ' ' || old.bank_account || ' a.n. ' || old.bank_holder, 'kosong') || ' → '
      || coalesce(new.bank_name || ' ' || new.bank_account || ' a.n. ' || new.bank_holder, 'kosong'));
  end if;
  return null;
end $$;
create trigger organizations_log after update on public.organizations
  for each row execute function public.log_organization();

-- ---------------------------------------------------------------------------
-- 6. Anggota dan undangan
-- ---------------------------------------------------------------------------
create function public.log_member()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  target uuid := coalesce(new.user_id, old.user_id);
  who text;
begin
  select concat_ws(' · ', nullif(btrim(p.full_name), ''), u.email) into who
    from auth.users u left join public.profiles p on p.id = u.id where u.id = target;
  who := coalesce(who, 'Akun yang dihapus');
  if tg_op = 'INSERT' then
    perform public.write_activity(new.organization_id, 'member', 'member.joined', who, null, null, public.role_label(new.role));
  elsif tg_op = 'DELETE' then
    -- Yang mengeluarkan dirinya sendiri sudah tidak punya peran, jadi peran lamanya dipakai.
    perform public.write_activity(old.organization_id, 'member', 'member.removed', who, null, null, public.role_label(old.role),
      case when target = auth.uid() then old.role end);
  elsif new.role is distinct from old.role then
    perform public.write_activity(new.organization_id, 'member', 'member.role', who, null, null,
      public.role_label(old.role) || ' → ' || public.role_label(new.role), case when target = auth.uid() then old.role end);
  end if;
  return null;
end $$;
create trigger organization_members_log after insert or update or delete on public.organization_members
  for each row execute function public.log_member();

create function public.log_invitation()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op <> 'DELETE' then
    perform public.write_activity(new.organization_id, 'member', 'member.invited', new.email, null, null, public.role_label(new.role));
  -- Undangan juga terhapus saat diterima; itu sudah tercatat sebagai anggota bergabung.
  elsif public.is_org_member(old.organization_id) then
    perform public.write_activity(old.organization_id, 'member', 'member.invitation_cancelled', old.email, null, null, public.role_label(old.role));
  end if;
  return null;
end $$;
create trigger organization_invitations_log after insert or update or delete on public.organization_invitations
  for each row execute function public.log_invitation();

-- ---------------------------------------------------------------------------
-- 7. Hak akses
-- ---------------------------------------------------------------------------
revoke execute on function
  public.activity_actors(uuid), public.write_activity(uuid, text, text, text, text, uuid, text, public.member_role),
  public.pledge_subject(uuid), public.role_label(public.member_role), public.pay_label(numeric, text, text),
  public.log_customer(), public.log_portal_code(), public.log_collateral(), public.log_appraisal(), public.log_pledge(),
  public.log_contract(), public.log_money(), public.log_return(), public.log_proof(), public.log_request_rejected(),
  public.log_policy(), public.log_template(), public.log_organization(), public.log_member(), public.log_invitation()
from public, anon, authenticated;
grant execute on function public.activity_actors(uuid) to authenticated;

commit;
