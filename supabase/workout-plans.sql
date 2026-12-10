-- Optional. Review and apply to staging before enabling VITE_PUMPI_PLANS_SYNC.
begin;

create table public.pumpi_workout_plans (
  user_id uuid not null references auth.users(id),
  id text not null check (length(id) between 1 and 128),
  version bigint not null check (version > 0),
  data jsonb,
  primary key (user_id, id),
  check (data is null or (jsonb_typeof(data) = 'object' and (data->>'id') is not distinct from id))
);

alter table public.pumpi_workout_plans enable row level security;
revoke all on public.pumpi_workout_plans from public, anon, authenticated;
grant select on public.pumpi_workout_plans to authenticated;

create policy "Read own Pumpi plans" on public.pumpi_workout_plans
  for select to authenticated using ((select auth.uid()) = user_id);

create function public.pumpi_apply_workout_plan(
  plan_id text, plan_data jsonb, plan_version bigint, owner_id uuid
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or auth.uid() is distinct from owner_id then
    raise exception 'Invalid plan owner' using errcode = '42501';
  end if;

  insert into public.pumpi_workout_plans as plans (user_id, id, version, data)
  values (owner_id, plan_id, plan_version, plan_data)
  on conflict (user_id, id) do update set version = excluded.version, data = excluded.data
  where plans.version < excluded.version
    or (plans.version = excluded.version and excluded.data is null);
  return true;
end;
$$;

revoke all on function public.pumpi_apply_workout_plan(text, jsonb, bigint, uuid) from public, anon;
grant execute on function public.pumpi_apply_workout_plan(text, jsonb, bigint, uuid) to authenticated;

commit;
