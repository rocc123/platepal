-- Everything Train and the Analyze limits need, in one file. Run it once in the Supabase SQL
-- editor, before deploying the analyze function and before merging.
-- It is all or nothing, and safe to run again. It never deletes or changes a meal.

begin;

-- Activities and the weekly plan are user-owned rows, not app constants.
create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  category text not null check (category in ('strength', 'aerobic')),
  default_duration_minutes numeric,
  created_at timestamptz not null default now()
);

-- weekday: 0 = Sunday … 6 = Saturday.
create table if not exists public.weekly_plan_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  weekday smallint not null check (weekday >= 0 and weekday <= 6),
  activity_id uuid not null references public.activities (id) on delete cascade,
  sort_order int not null default 0
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  activity_id uuid not null references public.activities (id) on delete cascade,
  performed_at timestamptz not null default now(),
  tz_name text not null,
  tz_offset_minutes int not null,
  duration_minutes numeric not null check (duration_minutes > 0),
  notes text,
  created_at timestamptz not null default now()
);

-- Added separately so tables made by an earlier draft of this file get them too.
-- Archived activities leave the pickers; their logs stay in reports.
alter table public.activities
  add column if not exists archived_at timestamptz;

-- A slot counts from starts_on up to, but not including, ends_on.
alter table public.weekly_plan_slots
  add column if not exists starts_on date not null default current_date,
  add column if not exists ends_on date;

create index if not exists activities_user_name_idx on public.activities (user_id, name);
create index if not exists weekly_plan_slots_user_day_idx
  on public.weekly_plan_slots (user_id, weekday, sort_order);
create index if not exists activity_logs_user_performed_idx
  on public.activity_logs (user_id, performed_at desc);
create index if not exists activity_logs_activity_idx
  on public.activity_logs (activity_id, performed_at desc);

alter table public.activities enable row level security;
alter table public.weekly_plan_slots enable row level security;
alter table public.activity_logs enable row level security;

drop policy if exists "own activities all" on public.activities;
create policy "own activities all" on public.activities
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Schedule slots and logs may only point at the signed-in user's own activities.
drop policy if exists "own weekly_plan_slots all" on public.weekly_plan_slots;
create policy "own weekly_plan_slots all" on public.weekly_plan_slots
  for all using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.activities a where a.id = activity_id and a.user_id = auth.uid())
  );

drop policy if exists "own activity_logs all" on public.activity_logs;
create policy "own activity_logs all" on public.activity_logs
  for all using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.activities a where a.id = activity_id and a.user_id = auth.uid())
  );

-- One call, one transaction: a dropped connection cannot leave half a schedule.
-- Retrying is safe because the client picks the ids of added slots.
create or replace function public.save_weekly_plan(p_removed uuid[], p_added jsonb, p_today date)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.weekly_plan_slots
  where user_id = auth.uid() and id = any (p_removed) and starts_on >= p_today;

  update public.weekly_plan_slots
  set ends_on = p_today
  where user_id = auth.uid() and id = any (p_removed) and ends_on is null;

  insert into public.weekly_plan_slots (id, user_id, weekday, activity_id, sort_order, starts_on)
  select item.id, auth.uid(), item.weekday, item.activity_id, item.sort_order, p_today
  from jsonb_to_recordset(p_added)
    as item (id uuid, weekday smallint, activity_id uuid, sort_order int)
  on conflict (id) do nothing;
end;
$$;

revoke execute on function public.save_weekly_plan(uuid[], jsonb, date) from public, anon;
grant execute on function public.save_weekly_plan(uuid[], jsonb, date) to authenticated;

-- Analyze calls a paid API, so each account and the app as a whole get a daily limit.
create table if not exists public.analyze_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  calls int not null default 0,
  primary key (user_id, day)
);

-- No policies: only take_analyze_quota() can read or change this table.
alter table public.analyze_usage enable row level security;
revoke all on public.analyze_usage from public, anon, authenticated;

create or replace function public.take_analyze_quota()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  per_user_limit constant int := 50;
  app_limit constant int := 200;
  today constant date := (now() at time zone 'utc')::date;
begin
  if auth.uid() is null then
    return false;
  end if;

  -- One at a time, so parallel requests cannot slip past the app-wide limit.
  perform pg_advisory_xact_lock(hashtext('take_analyze_quota'));

  delete from public.analyze_usage where day < today - 7;

  if (select coalesce(sum(calls), 0) from public.analyze_usage where day = today) >= app_limit then
    return false;
  end if;

  insert into public.analyze_usage as usage (user_id, day, calls)
  values (auth.uid(), today, 1)
  on conflict (user_id, day) do update
    set calls = usage.calls + 1
    where usage.calls < per_user_limit;
  return found;
end;
$$;

revoke execute on function public.take_analyze_quota() from public, anon;
grant execute on function public.take_analyze_quota() to authenticated;

-- Repeats 20260907183626 for projects set up from the README, which did not list it.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Since October 30, 2026 Supabase no longer lets the app reach new tables by default, so each
-- table needs its own grant. Row level security still limits every user to their own rows.
-- Covers the earlier tables too, for a project set up from scratch.
-- analyze_usage is left out on purpose: only take_analyze_quota() may touch it.

grant select, insert, update on public.profiles to authenticated;

grant select, insert, update, delete on
  public.meals,
  public.meal_items,
  public.saved_meals,
  public.activities,
  public.weekly_plan_slots,
  public.activity_logs
to authenticated;

grant select on public.meal_sources, public.meal_periods to authenticated;

commit;
