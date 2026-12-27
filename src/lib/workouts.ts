import { DateTime } from 'luxon'
import { appZone, fromUtc, localDayKey } from './dates.ts'
import type { Activity, ActivityCategory, ActivityLog, WeeklyPlanSlot } from './types.ts'

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
export const ACTIVITY_CATEGORIES: ActivityCategory[] = ['strength', 'aerobic']

export function categoryLabel(category: ActivityCategory): string {
  return category === 'strength' ? 'Strength' : 'Aerobic'
}

export function isActivityCategory(value: unknown): value is ActivityCategory {
  return value === 'strength' || value === 'aerobic'
}

export function workoutDayKey(iso: string, zone?: string | null): string {
  return fromUtc(iso, zone).toFormat('yyyy-LL-dd')
}

/** Sunday = 0 … Saturday = 6. */
export function weekdayIndex(date: Date, zone = appZone()): number {
  return DateTime.fromJSDate(date).setZone(zone).weekday % 7
}

export function startOfTrainingWeek(date: Date, zone = appZone()): Date {
  const local = DateTime.fromJSDate(date).setZone(zone).startOf('day')
  return local.minus({ days: weekdayIndex(local.toJSDate(), zone) }).toJSDate()
}

export function trainingWeekDays(weekStart: Date, zone = appZone()): Date[] {
  const start = DateTime.fromJSDate(weekStart).setZone(zone).startOf('day')
  return Array.from({ length: 7 }, (_, index) => start.plus({ days: index }).toJSDate())
}

export function parseDurationMinutes(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const n = Number(trimmed)
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.round(n * 10) / 10
}

export function logsOnDay(logs: ActivityLog[], dayKey: string): ActivityLog[] {
  return logs
    .filter((log) => workoutDayKey(log.performed_at, log.tz_name) === dayKey)
    .sort((a, b) => a.performed_at.localeCompare(b.performed_at))
}

export function slotsForWeekday(slots: WeeklyPlanSlot[], weekday: number): WeeklyPlanSlot[] {
  return slots
    .filter((slot) => slot.weekday === weekday)
    .sort((a, b) => a.sort_order - b.sort_order)
}

export function logForActivity(logs: ActivityLog[], activityId: string): ActivityLog | null {
  return logs.find((log) => log.activity_id === activityId) ?? null
}

export function isSlotDone(slot: WeeklyPlanSlot, dayLogs: ActivityLog[]): boolean {
  return dayLogs.some((log) => log.activity_id === slot.activity_id)
}

export type DayPlanStatus = {
  date: Date
  dayKey: string
  weekday: number
  weekdayLabel: string
  slots: WeeklyPlanSlot[]
  doneCount: number
}

export function weekPlanStatus(
  slots: WeeklyPlanSlot[],
  logs: ActivityLog[],
  weekStart: Date,
  zone = appZone(),
): DayPlanStatus[] {
  return trainingWeekDays(weekStart, zone).map((date) => {
    const dayKey = localDayKey(date, zone)
    const weekday = weekdayIndex(date, zone)
    const daySlots = slotsForWeekday(slots, weekday)
    const dayLogs = logsOnDay(logs, dayKey)
    return {
      date,
      dayKey,
      weekday,
      weekdayLabel: WEEKDAY_LABELS[weekday],
      slots: daySlots,
      doneCount: daySlots.filter((slot) => isSlotDone(slot, dayLogs)).length,
    }
  })
}

export type CategoryTotals = {
  strengthMinutes: number
  aerobicMinutes: number
  strengthSessions: number
  aerobicSessions: number
}

export function totalsByCategory(logs: ActivityLog[], activities: Activity[]): CategoryTotals {
  const categoryById = new Map(activities.map((activity) => [activity.id, activity.category]))
  return logs.reduce<CategoryTotals>(
    (totals, log) => {
      const category = categoryById.get(log.activity_id)
      if (category === 'strength') {
        totals.strengthMinutes += log.duration_minutes
        totals.strengthSessions += 1
      } else if (category === 'aerobic') {
        totals.aerobicMinutes += log.duration_minutes
        totals.aerobicSessions += 1
      }
      return totals
    },
    { strengthMinutes: 0, aerobicMinutes: 0, strengthSessions: 0, aerobicSessions: 0 },
  )
}

export type DayCategoryPoint = {
  dayKey: string
  date: Date
  strengthMinutes: number
  aerobicMinutes: number
}

export function dailyCategoryMinutes(
  logs: ActivityLog[],
  activities: Activity[],
  start: Date,
  days: number,
  zone = appZone(),
): DayCategoryPoint[] {
  const categoryById = new Map(activities.map((activity) => [activity.id, activity.category]))
  const startDay = DateTime.fromJSDate(start).setZone(zone).startOf('day')
  return Array.from({ length: days }, (_, index) => {
    const date = startDay.plus({ days: index })
    const dayKey = date.toFormat('yyyy-LL-dd')
    const dayLogs = logsOnDay(logs, dayKey)
    let strengthMinutes = 0
    let aerobicMinutes = 0
    for (const log of dayLogs) {
      const category = categoryById.get(log.activity_id)
      if (category === 'strength') strengthMinutes += log.duration_minutes
      else if (category === 'aerobic') aerobicMinutes += log.duration_minutes
    }
    return { dayKey, date: date.toJSDate(), strengthMinutes, aerobicMinutes }
  })
}
