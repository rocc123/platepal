-- Security limits. Run after 0007_training_history.sql and before deploying the analyze function.

-- Schedule slots and logs may only point at the signed-in user's own activities.
alter policy "own weekly_plan_slots all" on public.weekly_plan_slots
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.activities a where a.id = activity_id and a.user_id = auth.uid())
  );

alter policy "own activity_logs all" on public.activity_logs
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.activities a where a.id = activity_id and a.user_id = auth.uid())
  );

-- Analyze calls a paid API, so each account and the app as a whole get a daily limit.
create table public.analyze_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  calls int not null default 0,
  primary key (user_id, day)
);

-- No policies: only take_analyze_quota() can read or change this table.
alter table public.analyze_usage enable row level security;
revoke all on public.analyze_usage from public, anon, authenticated;

create function public.take_analyze_quota()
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
