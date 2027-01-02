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
  /** The portion and nutrition last entered, which every amount change scales from. Never saved. */
  basis?: {
    quantity: number
    grams: number | null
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

export type ActivityCategory = 'strength' | 'aerobic'

export type Activity = {
  id: string
  user_id: string
  name: string
  category: ActivityCategory
  default_duration_minutes: number | null
  created_at: string
  /** Set when the activity is retired. Its logs still count in reports. */
  archived_at: string | null
}

export type WeeklyPlanSlot = {
  id: string
  user_id: string
  weekday: number
  activity_id: string
  sort_order: number
  /** First local day this slot counts, yyyy-MM-dd. */
  starts_on: string
  /** First local day it no longer counts, or null while it is current. */
  ends_on: string | null
}

export type ActivityLog = {
  id: string
  user_id: string
  activity_id: string
  performed_at: string
  tz_name: string
  tz_offset_minutes: number
  duration_minutes: number
  notes: string | null
  created_at: string
}
