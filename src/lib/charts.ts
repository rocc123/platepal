import { addDays, localDayKey, mealDayKey, startOfLocalDay } from './dates.ts'
import { firstMealOfDay, isOvernight, lastMealBefore, overnightFast } from './fasting.ts'
import { sumMeals, type NutritionTotals } from './totals.ts'
import type { Meal } from './types.ts'

export const DAYS_PER_WEEK = 7

export type RangeDays = 7 | 14 | 28

export type DayPoint = {
  key: string
  date: Date
  /** Null when nothing was logged, which is not the same as eating 0 g. */
  totals: NutritionTotals | null
  /** The night before the day's first meal. Null when it was not a single night. */
  overnightMinutes: number | null
}

export type WeekAverage = {
  start: Date
  end: Date
  average: number | null
}

export function buildDays(range: RangeDays, meals: Meal[], now: Date = new Date()): DayPoint[] {
  const start = addDays(startOfLocalDay(now), -(range - 1))
  const byDay = new Map<string, Meal[]>()
  for (const meal of meals) {
    const key = mealDayKey(meal.eaten_at, meal.tz_name)
    byDay.set(key, [...(byDay.get(key) ?? []), meal])
  }
  return Array.from({ length: range }, (_, index) => {
    const date = addDays(start, index)
    const key = localDayKey(date)
    const dayMeals = byDay.get(key)
    const first = firstMealOfDay(meals, key)
    const fast = first ? overnightFast(lastMealBefore(meals, first.eaten_at), first) : null
    return {
      key,
      date,
      totals: dayMeals ? sumMeals(dayMeals) : null,
      overnightMinutes: fast && isOvernight(fast) ? fast.minutes : null,
    }
  })
}

/** Average of the days that have a value. Null when none do. */
export function average(values: Array<number | null>): number | null {
  const known = values.filter((value): value is number => value != null)
  return known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : null
}

export function weeklyAverages(points: DayPoint[], valueOf: (point: DayPoint) => number | null): WeekAverage[] {
  const weeks: WeekAverage[] = []
  for (let index = 0; index < points.length; index += DAYS_PER_WEEK) {
    const week = points.slice(index, index + DAYS_PER_WEEK)
    weeks.push({ start: week[0].date, end: week[week.length - 1].date, average: average(week.map(valueOf)) })
  }
  return weeks
}
