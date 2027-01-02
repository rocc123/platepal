-- Run this in the Supabase SQL editor BEFORE deploying the website: saving a meal calls it.
-- It is safe to run again. It never deletes or changes a meal by itself.

-- One call, one transaction: a dropped connection cannot leave a meal without its foods.
-- Retrying is safe because the client picks the meal's id, so a second try updates the first.
create or replace function public.save_meal(p_id uuid, p_meal jsonb, p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.meals as meal (
    id, user_id, name, note, source_id, meal_period_id, eaten_at, duration_minutes,
    tz_name, tz_offset_minutes, calories, protein_g, fiber_g, carbs_g, fat_g, confidence
  )
  select
    p_id, auth.uid(), m.name, m.note, m.source_id, m.meal_period_id, m.eaten_at, m.duration_minutes,
    m.tz_name, m.tz_offset_minutes, m.calories, m.protein_g, m.fiber_g, m.carbs_g, m.fat_g, m.confidence
  from jsonb_to_record(p_meal) as m (
    name text, note text, source_id smallint, meal_period_id smallint, eaten_at timestamptz,
    duration_minutes int, tz_name text, tz_offset_minutes int, calories numeric, protein_g numeric,
    fiber_g numeric, carbs_g numeric, fat_g numeric, confidence numeric
  )
  on conflict (id) do update set
    name = excluded.name,
    note = excluded.note,
    source_id = excluded.source_id,
    meal_period_id = excluded.meal_period_id,
    eaten_at = excluded.eaten_at,
    duration_minutes = excluded.duration_minutes,
    tz_name = excluded.tz_name,
    tz_offset_minutes = excluded.tz_offset_minutes,
    calories = excluded.calories,
    protein_g = excluded.protein_g,
    fiber_g = excluded.fiber_g,
    carbs_g = excluded.carbs_g,
    fat_g = excluded.fat_g,
    confidence = excluded.confidence
  where meal.user_id = auth.uid();

  if not found then
    raise exception 'Meal not found.';
  end if;

  delete from public.meal_items where meal_id = p_id;

  insert into public.meal_items (
    meal_id, name, grams, quantity, unit, grams_per_unit, measures, per_100g,
    calories, protein_g, fiber_g, carbs_g, fat_g, sort_order
  )
  select
    p_id, i.name, i.grams, i.quantity, i.unit, i.grams_per_unit, i.measures, i.per_100g,
    i.calories, i.protein_g, i.fiber_g, i.carbs_g, i.fat_g, i.sort_order
  from jsonb_to_recordset(p_items) as i (
    name text, grams numeric, quantity numeric, unit text, grams_per_unit numeric, measures jsonb,
    per_100g jsonb, calories numeric, protein_g numeric, fiber_g numeric, carbs_g numeric,
    fat_g numeric, sort_order int
  );
end;
$$;

revoke execute on function public.save_meal(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_meal(uuid, jsonb, jsonb) to authenticated;

-- Lets the app call the new function right away.
notify pgrst, 'reload schema';
