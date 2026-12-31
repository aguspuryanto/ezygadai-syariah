-- Tarif untuk simulasi pinjaman: hanya perusahaan tempat pemanggil terdaftar sebagai nasabah.
begin;

create function public.my_simulation_rates()
returns table (organization_id uuid, organization_name text, category public.collateral_category, max_percent numeric,
  max_tenor_days int, ujrah_method text, ujrah_rate numeric, ujrah_period_days int)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.name, f.category, f.max_percent, f.max_tenor_days, f.ujrah_method, f.ujrah_rate, f.ujrah_period_days
  from public.financing_policies f join public.organizations o on o.id = f.organization_id
  where exists (select 1 from public.customers c where c.organization_id = o.id and c.user_id = auth.uid())
  order by o.name, o.id, f.category
$$;

revoke all on function public.my_simulation_rates() from public, anon, authenticated;
grant execute on function public.my_simulation_rates() to authenticated;

commit;
