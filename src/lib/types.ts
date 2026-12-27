export type MealSourceRow = {
  id: number
  code: string
  label: string
  sort_order: number
}

export type MealPeriodRow = {
  id: number
  code: string
  label: string
  sort_order: number
  start_hour: number | null
  end_hour: number | null
}

export const PORTION_UNITS = ['serving', 'piece', 'cup', 'tbsp', 'tsp', 'oz', 'ml', 'g'] as const

export type PortionUnit = (typeof PORTION_UNITS)[number]

export type PortionMeasure = {
  unit: PortionUnit
  gramsPerUnit: number | null
  label: string
}

export type MealItem = {
  id?: string
  name: string
  grams: number | null
  quantity?: number | null
  unit?: PortionUnit
  grams_per_unit?: number | null
  calories: number
  protein_g: number
  fiber_g: number
  carbs_g: number
  fat_g: number
  sort_order?: number
  measures?: PortionMeasure[]
  per_100g?: {
    calories: number
    protein_g: number
    fiber_g: number
    carbs_g: number
    fat_g: number
  }
}

export type Meal = {
  id: string
  user_id: string
  eaten_at: string
  duration_minutes: number
  name: string
  note: string | null
  source_id: number
  meal_period_id: number
  tz_name: string
  tz_offset_minutes: number
  calories: number
  protein_g: number
  fiber_g: number
  carbs_g: number
  fat_g: number
  confidence: number | null
}

export type Profile = {
  id: string
  display_name: string | null
  protein_goal_g: number
  fiber_goal_g: number
  calorie_goal: number | null
}

export type AnalyzeScene = 'plated_meal' | 'recipe' | 'packaged' | 'mixed'

export type AnalyzeResult = {
  items: MealItem[]
  totals: {
    calories: number
    protein_g: number
    fiber_g: number
    carbs_g: number
    fat_g: number
  }
  confidence: number
  assumptions: string
  title?: string
  scene?: AnalyzeScene
}

export type SavedMeal = {
  id: string
  user_id: string
  name: string
  note: string | null
  calories: number
  protein_g: number
  fiber_g: number
  carbs_g: number
  fat_g: number
  items: MealItem[]
  created_at: string
}

export type SessionUser = {
  id: string
  email: string | null
}

export type AnalyzeRequest = {
  note?: string
  imageBase64?: string
  mimeType?: string
}

export type WorkoutKind = 'strength' | 'circuit' | 'cardio'

export type Exercise = {
  id: string
  user_id: string
  name: string
  track_weight: boolean
  track_machine_setting: boolean
  track_tut: boolean
  notes: string | null
  created_at: string
}

export type WorkoutTemplateExercise = {
  id?: string
  template_id?: string
  exercise_id: string
  sort_order: number
  set_count: number
  target_rep_min: number | null
  target_rep_max: number | null
  notes: string | null
}

export type WorkoutTemplate = {
  id: string
  user_id: string
  name: string
  kind: WorkoutKind
  notes: string | null
  default_duration_minutes: number | null
  default_rounds: number | null
  created_at: string
  updated_at: string
  exercises: WorkoutTemplateExercise[]
}

export type WeeklyPlanSlot = {
  id: string
  user_id: string
  weekday: number
  template_id: string
  sort_order: number
}

export type WorkoutSession = {
  id: string
  user_id: string
  template_id: string | null
  name: string
  kind: WorkoutKind
  performed_at: string
  tz_name: string
  tz_offset_minutes: number
  duration_minutes: number | null
  rounds: number | null
  rpe: number | null
  notes: string | null
  created_at: string
}

export type WorkoutSet = {
  id?: string
  session_exercise_id?: string
  set_index: number
  reps: number | null
  tut_seconds: number | null
  notes: string | null
}

export type WorkoutSessionExercise = {
  id?: string
  session_id?: string
  exercise_id: string | null
  name: string
  machine_setting: string | null
  weight_lb: number | null
  target_rep_min: number | null
  target_rep_max: number | null
  notes: string | null
  sort_order: number
  sets: WorkoutSet[]
}

export type WorkoutSessionDetail = WorkoutSession & {
  exercises: WorkoutSessionExercise[]
}

export type MachineSetup = {
  user_id: string
  exercise_id: string
  machine_setting: string
  updated_at: string
}

export type LastPerformance = {
  session_id: string
  performed_at: string
  weight_lb: number | null
  machine_setting: string | null
  sets: WorkoutSet[]
}
