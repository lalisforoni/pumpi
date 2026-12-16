-- Optional migration. Clubs never read another member's private workout history.
begin;
create schema pumpi_clubs;
revoke all on schema pumpi_clubs from public, anon, authenticated;

create table pumpi_clubs.challenges (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check(length(title) between 1 and 64),
  invite text not null unique default replace(gen_random_uuid()::text,'-',''),
  starts date not null, ends date not null check(ends between starts and starts+365),
  goal int not null check(goal between 1 and 100000),
  points int not null check(points between 1 and 100)
);
create table pumpi_clubs.members (
  club uuid references pumpi_clubs.challenges(id) on delete cascade,
  member uuid references auth.users(id) on delete cascade,
  nickname text not null check(length(nickname) between 1 and 32),
  target int not null check(target between 1 and 366),
  primary key(club,member),unique(club,nickname)
);
create table pumpi_clubs.posts (
  id uuid primary key default gen_random_uuid(),
  club uuid not null, member uuid not null,
  posted timestamptz not null default now(),
  day date not null, photo text check(length(photo)<=130000 and photo ~ '^data:image/jpeg;base64,[a-zA-Z0-9+/=]+$'),
  foreign key(club,member) references pumpi_clubs.members on delete cascade,
  unique(club,member,day),unique(club,id)
);
create table pumpi_clubs.responses (
  club uuid not null, member uuid not null, post uuid not null,
  liked boolean not null default false, note text check(length(note)<=240),
  primary key(post,member),
  foreign key(club,member) references pumpi_clubs.members on delete cascade,
  foreign key(club,post) references pumpi_clubs.posts(club,id) on delete cascade
);
alter table pumpi_clubs.challenges enable row level security;
alter table pumpi_clubs.members enable row level security;
alter table pumpi_clubs.posts enable row level security;
alter table pumpi_clubs.responses enable row level security;
revoke all on all tables in schema pumpi_clubs from public,anon,authenticated;

create function public.pumpi_club(action text, args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  caller uuid := auth.uid();
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  start_week date := today - extract(isodow from today)::int + 1;
  cid uuid := (args->>'club')::uuid;
  pid uuid := (args->>'post')::uuid;
  c pumpi_clubs.challenges;
begin
  if caller is null then raise exception 'Login required' using errcode='42501'; end if;
  if action='list' then
    return coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title) order by x.starts desc)
      from pumpi_clubs.challenges x join pumpi_clubs.members m on m.club=x.id where m.member=caller),'[]');
  elsif action='create' then
    insert into pumpi_clubs.challenges(owner_id,title,starts,ends,goal,points)
    values (caller,btrim(args->>'title'),today,today+(args->>'days')::int-1,(args->>'goal')::int,(args->>'points')::int)
    returning id into cid;
  elsif action='join' then
    select id into cid from pumpi_clubs.challenges where invite=args->>'code' and ends>=today for update;
    if cid is null then raise exception 'Invalid invite'; end if;
  end if;
  if action in ('create','join') then
    insert into pumpi_clubs.members(club,member,nickname,target)
    values(cid,caller,btrim(args->>'nickname'),(args->>'target')::int)
    on conflict(club,member) do nothing;
  end if;
  select x.* into c from pumpi_clubs.challenges x join pumpi_clubs.members m on m.club=x.id
    where x.id=cid and m.member=caller;
  if not found then raise exception 'Only members' using errcode='42501'; end if;
  if action='checkin' then
    if today not between c.starts and c.ends then raise exception 'Closed'; end if;
    if not exists(select 1 from public.sessions s where s.user_id=caller and s.data->>'status'='done'
      and case when pg_input_is_valid(s.data->>'date','timestamp with time zone') then
        ((s.data->>'date')::timestamptz at time zone 'America/Sao_Paulo')::date=today else false end)
    then raise exception 'No workout today'; end if;
    insert into pumpi_clubs.posts(club,member,day,photo) values(cid,caller,today,args->>'photo')
      on conflict(club,member,day) do nothing;
  elsif action='remove' then
    delete from pumpi_clubs.posts where club=cid and id=pid and (member=caller or c.owner_id=caller);
  elsif action='like' then
    insert into pumpi_clubs.responses as r(club,member,post,liked) values(cid,caller,pid,true)
    on conflict(post,member) do update set liked=not r.liked;
  elsif action='comment' then
    insert into pumpi_clubs.responses(club,member,post,note) values(cid,caller,pid,nullif(btrim(args->>'note'),''))
    on conflict(post,member) do update set note=excluded.note;
  elsif action='rotate' and c.owner_id=caller then
    update pumpi_clubs.challenges set invite=replace(gen_random_uuid()::text,'-','') where id=cid returning invite into c.invite;
  elsif action='leave' and c.owner_id<>caller then
    delete from pumpi_clubs.members where club=cid and member=caller;
    return 'null'::jsonb;
  elsif action='close' and c.owner_id=caller then
    delete from pumpi_clubs.challenges where id=cid;
    return 'null'::jsonb;
  elsif action not in ('create','join','view') then raise exception 'Invalid action';
  end if;
  return jsonb_build_object('id',cid,'title',c.title,'owner',c.owner_id=caller,
    'code',case when c.owner_id=caller then c.invite end,'ends',c.ends,'today',today,'goal',c.goal,'points',c.points,
    'members',(select jsonb_agg(score) from (
      select m.nickname,m.target,m.member=caller as mine,count(p.id) as total,
        count(p.id) filter(where p.day>=start_week) as week,
        count(p.id) filter(where date_trunc('month',p.day)=date_trunc('month',today)) as month,
        count(p.id) filter(where p.day=today)>0 as checked
      from pumpi_clubs.members m left join pumpi_clubs.posts p using(club,member)
      where m.club=cid group by m.club,m.member
    ) score),
    'posts',coalesce((select jsonb_agg(feed) from (
      select p.id,p.day,p.photo,m.nickname,p.member=caller as mine,
        (select count(*) from pumpi_clubs.responses r where r.post=p.id and r.liked) as likes,
        exists(select 1 from pumpi_clubs.responses r where r.post=p.id and r.member=caller and r.liked) as liked,
        (select jsonb_agg(jsonb_build_object('nickname',a.nickname,'note',r.note,'mine',a.member=caller))
          from pumpi_clubs.responses r join pumpi_clubs.members a using(club,member)
          where r.post=p.id and r.note is not null) as comments
      from pumpi_clubs.posts p join pumpi_clubs.members m using(club,member)
      where p.club=cid order by p.posted desc,p.id limit 12
    ) feed),'[]'));
end $$;
revoke all on function public.pumpi_club(text,jsonb) from public,anon;
grant execute on function public.pumpi_club(text,jsonb) to authenticated;
commit;
