-- Training checklist. Meal, fasting, and profile tables are unchanged.
-- Activities and the weekly plan are user-owned rows, not app constants.

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  category text not null check (category in ('strength', 'aerobic')),
  default_duration_minutes numeric,
  created_at timestamptz not null default now()
);

-- weekday: 0 = Sunday … 6 = Saturday.
create table public.weekly_plan_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  weekday smallint not null check (weekday >= 0 and weekday <= 6),
  activity_id uuid not null references public.activities (id) on delete cascade,
  sort_order int not null default 0
);

create table public.activity_logs (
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

create index activities_user_name_idx on public.activities (user_id, name);
create index weekly_plan_slots_user_day_idx
  on public.weekly_plan_slots (user_id, weekday, sort_order);
create index activity_logs_user_performed_idx
  on public.activity_logs (user_id, performed_at desc);
create index activity_logs_activity_idx
  on public.activity_logs (activity_id, performed_at desc);

alter table public.activities enable row level security;
alter table public.weekly_plan_slots enable row level security;
alter table public.activity_logs enable row level security;

create policy "own activities all" on public.activities
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own weekly_plan_slots all" on public.weekly_plan_slots
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own activity_logs all" on public.activity_logs
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

comment on table public.activities is
  'Checklist items such as Lift weights, Jump rope, or Walk. Category is strength or aerobic for reports.';
comment on table public.weekly_plan_slots is
  'Which activities are planned on each weekday.';
comment on table public.activity_logs is
  'A completed activity with duration in minutes.';
