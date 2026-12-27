-- Workout and cardio tracking. Meal, fasting, and profile tables are unchanged.
-- Templates, exercises, and the weekly plan are user-owned rows, not app constants.

create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  track_weight boolean not null default true,
  track_machine_setting boolean not null default false,
  track_tut boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

create table public.workout_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('strength', 'circuit', 'cardio')),
  notes text,
  default_duration_minutes numeric,
  default_rounds int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workout_template_exercises (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.workout_templates (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  sort_order int not null default 0,
  set_count int not null default 3 check (set_count >= 1 and set_count <= 12),
  target_rep_min int,
  target_rep_max int,
  notes text
);

-- weekday: 0 = Sunday … 6 = Saturday, matching the training week view.
create table public.weekly_plan_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  weekday smallint not null check (weekday >= 0 and weekday <= 6),
  template_id uuid not null references public.workout_templates (id) on delete cascade,
  sort_order int not null default 0
);

create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  template_id uuid references public.workout_templates (id) on delete set null,
  name text not null,
  kind text not null check (kind in ('strength', 'circuit', 'cardio')),
  performed_at timestamptz not null default now(),
  tz_name text not null,
  tz_offset_minutes int not null,
  duration_minutes numeric,
  rounds int,
  rpe int check (rpe is null or (rpe >= 1 and rpe <= 10)),
  notes text,
  created_at timestamptz not null default now()
);

create table public.workout_session_exercises (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.workout_sessions (id) on delete cascade,
  exercise_id uuid references public.exercises (id) on delete set null,
  name text not null,
  machine_setting text,
  weight_lb numeric,
  target_rep_min int,
  target_rep_max int,
  notes text,
  sort_order int not null default 0
);

create table public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  session_exercise_id uuid not null references public.workout_session_exercises (id) on delete cascade,
  set_index int not null,
  reps numeric,
  tut_seconds numeric,
  notes text
);

create table public.machine_setups (
  user_id uuid not null references auth.users (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  machine_setting text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, exercise_id)
);

create index exercises_user_name_idx on public.exercises (user_id, name);
create index workout_templates_user_idx on public.workout_templates (user_id, name);
create index workout_template_exercises_template_idx
  on public.workout_template_exercises (template_id, sort_order);
create index weekly_plan_slots_user_day_idx
  on public.weekly_plan_slots (user_id, weekday, sort_order);
create index workout_sessions_user_performed_idx
  on public.workout_sessions (user_id, performed_at desc);
create index workout_session_exercises_session_idx
  on public.workout_session_exercises (session_id, sort_order);
create index workout_session_exercises_exercise_idx
  on public.workout_session_exercises (exercise_id);
create index workout_sets_session_exercise_idx
  on public.workout_sets (session_exercise_id, set_index);

alter table public.exercises enable row level security;
alter table public.workout_templates enable row level security;
alter table public.workout_template_exercises enable row level security;
alter table public.weekly_plan_slots enable row level security;
alter table public.workout_sessions enable row level security;
alter table public.workout_session_exercises enable row level security;
alter table public.workout_sets enable row level security;
alter table public.machine_setups enable row level security;

create policy "own exercises all" on public.exercises
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own workout_templates all" on public.workout_templates
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own workout_template_exercises all" on public.workout_template_exercises
  for all using (
    exists (
      select 1 from public.workout_templates t
      where t.id = template_id and t.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.workout_templates t
      where t.id = template_id and t.user_id = auth.uid()
    )
  );

create policy "own weekly_plan_slots all" on public.weekly_plan_slots
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own workout_sessions all" on public.workout_sessions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own workout_session_exercises all" on public.workout_session_exercises
  for all using (
    exists (
      select 1 from public.workout_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.workout_sessions s
      where s.id = session_id and s.user_id = auth.uid()
    )
  );

create policy "own workout_sets all" on public.workout_sets
  for all using (
    exists (
      select 1
      from public.workout_session_exercises e
      join public.workout_sessions s on s.id = e.session_id
      where e.id = session_exercise_id and s.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.workout_session_exercises e
      join public.workout_sessions s on s.id = e.session_id
      where e.id = session_exercise_id and s.user_id = auth.uid()
    )
  );

create policy "own machine_setups all" on public.machine_setups
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

comment on table public.exercises is
  'User exercise library. Tracking flags decide which fields appear while logging.';
comment on table public.workout_templates is
  'Reusable sessions the user builds: strength, circuit, or cardio.';
comment on table public.weekly_plan_slots is
  'Which templates are planned on each weekday. Empty until the user assigns them.';
comment on table public.machine_setups is
  'Last machine / seat / pad setting per exercise, reused on the next session.';
