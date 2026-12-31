-- Laporan transaksi dan keuangan. Semua security invoker: RLS pemanggil tetap berlaku.
begin;

-- Uang keluar (pencairan) dan uang masuk (pembayaran) dalam satu daftar; tanggal memakai WIB.
create view public.transaction_list with (security_invoker = true) as
  select t.id, t.organization_id, t.pledge_id, t.kind, t.receipt_number, t.occurred_at,
    (t.occurred_at at time zone 'Asia/Jakarta')::date as occurred_on,
    p.pledge_number, c.full_name as customer_name, g.name as collateral_name, g.category,
    t.disbursed, t.principal_in, t.ujrah_in, t.method, t.reference, t.officer_name
  from (
    select d.id, d.organization_id, d.pledge_id, 'disbursement'::text as kind, d.receipt_number, d.disbursed_at as occurred_at,
      d.amount as disbursed, 0::numeric as principal_in, 0::numeric as ujrah_in, d.method, d.reference, d.disbursed_by_name as officer_name
    from public.disbursements d
    union all
    select y.id, y.organization_id, y.pledge_id, y.payment_type, y.receipt_number, y.paid_at,
      0::numeric, y.principal_part, y.ujrah_part, y.method, y.reference, y.recorded_by_name
    from public.payments y
  ) t
  join public.pledges p on p.id = t.pledge_id
  join public.customers c on c.id = p.customer_id
  join public.collaterals g on g.id = p.collateral_id;

-- Satu baris per bulan, termasuk bulan tanpa transaksi.
create function public.monthly_report(org_id uuid, from_date date, to_date date)
returns table (month date, disbursed_count int, disbursed numeric, settled_count int, extended_count int,
  principal_in numeric, ujrah_in numeric)
language sql stable security invoker set search_path = ''
as $$
  select m.month,
    (count(*) filter (where t.kind = 'disbursement'))::int, coalesce(sum(t.disbursed), 0),
    (count(*) filter (where t.kind = 'settlement'))::int, (count(*) filter (where t.kind = 'extension'))::int,
    coalesce(sum(t.principal_in), 0), coalesce(sum(t.ujrah_in), 0)
  from (select generate_series(date_trunc('month', from_date::timestamp), to_date::timestamp, interval '1 month')::date as month) m
  left join public.transaction_list t on t.organization_id = org_id and t.occurred_on between from_date and to_date
    and date_trunc('month', t.occurred_on::timestamp)::date = m.month
  group by m.month order by m.month
$$;

-- Pinjaman yang masih berjalan hari ini, per kategori barang.
create function public.portfolio_report(org_id uuid)
returns table (category public.collateral_category, active_count int, outstanding numeric, overdue_count int, overdue numeric)
language sql stable security invoker set search_path = ''
as $$
  select g.category, count(*)::int, coalesce(sum(p.outstanding_principal), 0),
    (count(*) filter (where p.due_date < d.today))::int,
    coalesce(sum(p.outstanding_principal) filter (where p.due_date < d.today), 0)
  from public.pledges p
  join public.collaterals g on g.id = p.collateral_id
  cross join (select (now() at time zone 'Asia/Jakarta')::date as today) d
  where p.organization_id = org_id and p.status in ('active', 'due')
  group by g.category order by g.category
$$;

revoke all on public.transaction_list from anon, authenticated;
grant select on public.transaction_list to authenticated;
revoke all on function public.monthly_report(uuid, date, date), public.portfolio_report(uuid) from public, anon, authenticated;
grant execute on function public.monthly_report(uuid, date, date), public.portfolio_report(uuid) to authenticated;

commit;
