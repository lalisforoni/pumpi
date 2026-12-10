-- Apply in staging before using the battle scoreboard.
begin;

create table public.pumpi_battle_score_shares (
  battle_id uuid not null references public.battles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  battle_terms jsonb not null,
  primary key (battle_id, user_id)
);

alter table public.pumpi_battle_score_shares enable row level security;
revoke all on public.pumpi_battle_score_shares from public, anon, authenticated;

create function public.pumpi_battle_scoreboard(battle_id uuid, share_score boolean default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  opponent uuid;
  battle public.battles%rowtype;
  terms jsonb;
  shared boolean;
  opponent_shared boolean;
  result jsonb;
begin
  select b.* into battle
    from public.battles b where b.id = battle_id
      and caller in (b.challenger_id, b.opponent_id);
  if not found then
    raise exception 'Battle unavailable' using errcode = '42501';
  end if;

  opponent := case when caller = battle.challenger_id then battle.opponent_id else battle.challenger_id end;
  if opponent is null or opponent = caller
      or battle.created_at is null or battle.ends_at is null
      or battle.ends_at <= battle.created_at or battle.ends_at - battle.created_at > interval '8 days'
      or battle.type is null or battle.type not in ('total','lower','streak') then
    raise exception 'Invalid battle terms' using errcode = '22023';
  end if;
  terms := jsonb_build_array(battle.challenger_id, battle.opponent_id, battle.type, battle.created_at, battle.ends_at);

  if share_score is true then
    insert into public.pumpi_battle_score_shares as consent (battle_id, user_id, battle_terms)
      values (battle.id, caller, terms)
      on conflict on constraint pumpi_battle_score_shares_pkey do update
        set battle_terms = excluded.battle_terms;
  elsif share_score is false then
    delete from public.pumpi_battle_score_shares c where c.battle_id = battle.id and c.user_id = caller;
  end if;

  select exists(select 1 from public.pumpi_battle_score_shares c
                  where c.battle_id = battle.id and c.user_id = caller and c.battle_terms = terms),
         exists(select 1 from public.pumpi_battle_score_shares c
                  where c.battle_id = battle.id and c.user_id = opponent and c.battle_terms = terms)
    into shared, opponent_shared;

  with participants as (
    select caller as user_id
    union all select opponent where opponent_shared
  ), candidate as (
    select s.user_id, s.data,
      case when s.data->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
        and pg_input_is_valid(s.data->>'date', 'timestamp with time zone')
        then (s.data->>'date')::timestamptz end as trained_at
    from public.sessions s join participants p using (user_id)
    where s.data->>'status' = 'done'
  ), completed as (
    select user_id, (trained_at at time zone 'UTC')::date as day,
      case when jsonb_typeof(data->'lower') = 'array' then jsonb_array_length(data->'lower') else 0 end as lower_count
    from candidate where trained_at between battle.created_at and battle.ends_at
  ), totals as (
    select user_id, count(*) as records, sum(lower_count) as lower_count from completed group by user_id
  ), days as (
    select distinct user_id, day from completed
  ), streaks as (
    select user_id, day - (row_number() over (partition by user_id order by day))::integer as streak from days
  ), streak_lengths as (
    select user_id, count(*) as length from streaks group by user_id, streak
  ), scores as (
    select p.user_id, coalesce(t.records, 0) as records,
      coalesce(case battle.type
        when 'lower' then t.lower_count
        when 'streak' then (select max(length) from streak_lengths l where l.user_id = p.user_id)
        else t.records
      end, 0) as value
    from participants p left join totals t using (user_id)
  )
  select jsonb_build_object(
    'shared', shared,
    'mine', (select jsonb_build_object('value', value, 'records', records) from scores where user_id = caller),
    'opponent', (select jsonb_build_object('value', value, 'records', records) from scores where user_id = opponent)
  ) into result;

  return result;
end;
$$;

revoke all on function public.pumpi_battle_scoreboard(uuid, boolean) from public, anon;
grant execute on function public.pumpi_battle_scoreboard(uuid, boolean) to authenticated;

commit;
