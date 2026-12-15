\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated;
insert into auth.users values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');

\ir ../supabase/workout-plans.sql

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
do $$
begin
  if not public.pumpi_apply_workout_plan('plan', '{"id":"plan","name":"Ficha A"}', 1, auth.uid()) then
    raise exception 'Criação sem confirmação';
  end if;
  perform public.pumpi_apply_workout_plan('plan', '{"id":"plan","name":"Ficha atualizada"}', 2, auth.uid());
  if (select data->>'name' from public.pumpi_workout_plans where id = 'plan') is distinct from 'Ficha atualizada' then
    raise exception 'A conta A não conseguiu ler a edição';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
do $$
begin
  if exists (select 1 from public.pumpi_workout_plans where id = 'plan') then
    raise exception 'A conta B leu uma ficha da conta A';
  end if;
  begin
    perform public.pumpi_apply_workout_plan(
      'plan', '{"id":"plan","name":"Outro titular"}', 3, '00000000-0000-4000-8000-000000000001'
    );
    raise exception 'A conta B conseguiu escrever por A';
  exception when insufficient_privilege then
    null;
  end;
  perform public.pumpi_apply_workout_plan('plan', '{"id":"plan","name":"Ficha B"}', 1, auth.uid());
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
do $$
begin
  perform public.pumpi_apply_workout_plan('plan', null, 3, auth.uid());
  perform public.pumpi_apply_workout_plan('plan', '{"id":"plan","name":"Edição antiga"}', 2, auth.uid());
  if not exists (select 1 from public.pumpi_workout_plans where id = 'plan' and version = 3 and data is null) then
    raise exception 'Operação antiga ressuscitou ficha excluída';
  end if;
end;
$$;
rollback;

select 'OK: criação, edição, isolamento e exclusão com reenvio' as result;
