-- Keep training history true when the schedule or activities change.
-- Safe whether 0006_workouts.sql ran just now or earlier.

-- A slot counts from starts_on up to, but not including, ends_on.
alter table public.weekly_plan_slots
  add column starts_on date not null default current_date,
  add column ends_on date;

-- Archived activities leave the pickers; their logs stay in reports.
alter table public.activities
  add column archived_at timestamptz;

-- One call, one transaction: a dropped connection cannot leave half a schedule.
-- Retrying is safe because the client picks the ids of added slots.
create function public.save_weekly_plan(p_removed uuid[], p_added jsonb, p_today date)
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
