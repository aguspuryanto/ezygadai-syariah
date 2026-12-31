-- Pembiayaan harus disetujui oleh orang selain pengajunya, termasuk bila pengajunya pemilik/admin.
-- Menolak atau membatalkan pengajuan sendiri tetap boleh. Isi fungsi lainnya sama dengan 0003.
begin;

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
    if p.created_by = auth.uid() then
      raise exception 'Pengajuan harus disetujui pemilik atau admin lain, bukan pengajunya.' using errcode = '42501';
    end if;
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

commit;
