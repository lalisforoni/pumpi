-- Run after the battle scoreboard migration in an isolated test database.
begin;
insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002'),
  ('00000000-0000-4000-8000-000000000003');
insert into public.profiles (id, username, email)
values ('00000000-0000-4000-8000-000000000001', 'score_fixture_a', 'score-a@example.test'),
       ('00000000-0000-4000-8000-000000000002', 'score_fixture_b', 'score-b@example.test');
insert into public.battles (id, challenger_id, opponent_id, type, created_at, ends_at)
select battle_id, '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002',
  type, '2026-01-01T00:00:00Z'::timestamptz, '2026-01-08T00:00:00Z'::timestamptz
from (values ('00000000-0000-4000-8000-000000000010'::uuid, 'lower'),
             ('00000000-0000-4000-8000-000000000011'::uuid, 'streak'),
             ('00000000-0000-4000-8000-000000000012'::uuid, 'total')) as battles(battle_id, type);
insert into public.sessions (id, user_id, data) values
  (900000000000001, '00000000-0000-4000-8000-000000000001', '{"status":"done","date":"2026-01-02T12:00:00Z","lower":[{},{}]}'),
  (900000000000002, '00000000-0000-4000-8000-000000000001', '{"status":"done","date":"2026-01-03T12:00:00Z","lower":[{}]}'),
  (900000000000003, '00000000-0000-4000-8000-000000000001', '{"status":"done","date":"2026-01-02T15:00:00Z","lower":[]}'),
  (900000000000004, '00000000-0000-4000-8000-000000000001', '{"status":"done","date":"2026-01-30T12:00:00Z","lower":[{},{}]}'),
  (900000000000005, '00000000-0000-4000-8000-000000000001', '{"status":"done","date":"2026-99-01","lower":[]}'),
  (900000000000006, '00000000-0000-4000-8000-000000000001', '{"status":"active","date":"2026-01-04T12:00:00Z","lower":[{}]}'),
  (900000000000007, '00000000-0000-4000-8000-000000000002', '{"status":"done","date":"2026-01-04T12:00:00Z","lower":[{}]}');

set local role authenticated;
do $$
declare
  lower_battle constant uuid := '00000000-0000-4000-8000-000000000010';
  streak_battle constant uuid := '00000000-0000-4000-8000-000000000011';
  total_battle constant uuid := '00000000-0000-4000-8000-000000000012';
  score jsonb;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  score := public.pumpi_battle_scoreboard(lower_battle, true);
  if score is distinct from '{"shared":true,"mine":{"value":3,"records":3},"opponent":null}'::jsonb then
    raise exception 'Placar inicial inválido: %', score;
  end if;
  if (public.pumpi_battle_scoreboard(streak_battle)->'mine'->>'value') is distinct from '2'
     or (public.pumpi_battle_scoreboard(total_battle)->'mine'->>'value') is distinct from '3' then
    raise exception 'Sequência ou total inválido';
  end if;

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
  score := public.pumpi_battle_scoreboard(lower_battle, true);
  if score is distinct from '{"shared":true,"mine":{"value":1,"records":1},"opponent":{"value":3,"records":3}}'::jsonb then
    raise exception 'Placar compartilhado inválido: %', score;
  end if;

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
  begin
    perform public.pumpi_battle_scoreboard(lower_battle);
    raise exception 'Terceiro consultou o placar';
  exception when insufficient_privilege then
    null;
  end;

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  score := public.pumpi_battle_scoreboard(lower_battle, false);
  if score->'shared' is distinct from 'false'::jsonb or score->'opponent'->>'value' is distinct from '1' then
    raise exception 'Revogação ou placar inverso inválido';
  end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
  if public.pumpi_battle_scoreboard(lower_battle)->'opponent' is distinct from 'null'::jsonb then
    raise exception 'Placar visível depois da revogação';
  end if;

  reset role;
  update public.battles set ends_at = '2026-01-07T00:00:00Z' where id = lower_battle;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  if public.pumpi_battle_scoreboard(lower_battle)->'opponent' is distinct from 'null'::jsonb then
    raise exception 'Compartilhamento permaneceu ativo após mudança dos termos';
  end if;
end;
$$;
rollback;

select 'PASSOU' as battle_scoreboard;
