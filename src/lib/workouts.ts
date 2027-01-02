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
    .sort((a, b) => a.performed_at.localeCompare(b.performed_at) || a.created_at.localeCompare(b.created_at))
}

/** What was planned on that day, using the schedule as it stood then. */
export function slotsForDay(slots: WeeklyPlanSlot[], dayKey: string): WeeklyPlanSlot[] {
  const weekday = DateTime.fromISO(dayKey, { zone: 'utc' }).weekday % 7
  return slots
    .filter(
      (slot) =>
        slot.weekday === weekday && slot.starts_on <= dayKey && (slot.ends_on == null || dayKey < slot.ends_on),
    )
    .sort((a, b) => a.sort_order - b.sort_order)
}

export type PlanChange = {
  removedIds: string[]
  added: Array<Pick<WeeklyPlanSlot, 'id' | 'weekday' | 'activity_id' | 'sort_order'>>
}

/** Same rules as the save_weekly_plan database function, for local mode. */
export function applyPlanChange(
  slots: WeeklyPlanSlot[],
  userId: string,
  change: PlanChange,
  todayKey: string,
): WeeklyPlanSlot[] {
  const removed = new Set(change.removedIds)
  const kept = slots.flatMap((slot) => {
    if (slot.user_id !== userId || !removed.has(slot.id)) return [slot]
    if (slot.starts_on >= todayKey) return []
    return [slot.ends_on == null ? { ...slot, ends_on: todayKey } : slot]
  })
  const existing = new Set(kept.map((slot) => slot.id))
  const added = change.added
    .filter((slot) => !existing.has(slot.id))
    .map((slot) => ({ ...slot, user_id: userId, starts_on: todayKey, ends_on: null }))
  return [...kept, ...added]
}

export function logForActivity(logs: ActivityLog[], activityId: string): ActivityLog | null {
  return logs.find((log) => log.activity_id === activityId) ?? null
}

export function isSlotDone(slot: WeeklyPlanSlot, dayLogs: ActivityLog[]): boolean {
  return dayLogs.some((log) => log.activity_id === slot.activity_id)
}

export type SlotOutcome = 'done' | 'missed' | 'due' | 'upcoming'

export type DayPlanStatus = {
  date: Date
  dayKey: string
  weekday: number
  weekdayLabel: string
  slots: WeeklyPlanSlot[]
  doneCount: number
  missedCount: number
}

export function slotOutcome(done: boolean, dayKey: string, todayKey: string): SlotOutcome {
  if (done) return 'done'
  if (dayKey < todayKey) return 'missed'
  if (dayKey > todayKey) return 'upcoming'
  return 'due'
}

export function weekPlanStatus(
  slots: WeeklyPlanSlot[],
  logs: ActivityLog[],
  weekStart: Date,
  zone = appZone(),
  todayKey = localDayKey(new Date(), zone),
): DayPlanStatus[] {
  return trainingWeekDays(weekStart, zone).map((date) => {
    const dayKey = localDayKey(date, zone)
    const weekday = weekdayIndex(date, zone)
    const daySlots = slotsForDay(slots, dayKey)
    const dayLogs = logsOnDay(logs, dayKey)
    const doneCount = daySlots.filter((slot) => isSlotDone(slot, dayLogs)).length
    return {
      date,
      dayKey,
      weekday,
      weekdayLabel: WEEKDAY_LABELS[weekday],
      slots: daySlots,
      doneCount,
      missedCount: dayKey < todayKey ? daySlots.length - doneCount : 0,
    }
  })
}

export type ScheduleScore = {
  planned: number
  done: number
  missed: number
}

export function scheduleScore(days: DayPlanStatus[]): ScheduleScore {
  return days.reduce<ScheduleScore>(
    (score, day) => {
      score.planned += day.slots.length
      score.done += day.doneCount
      score.missed += day.missedCount
      return score
    },
    { planned: 0, done: 0, missed: 0 },
  )
}

export type MissedItem = {
  dayKey: string
  date: Date
  activityId: string
}

export function missedPlannedItems(
  slots: WeeklyPlanSlot[],
  logs: ActivityLog[],
  start: Date,
  days: number,
  todayKey: string,
  zone = appZone(),
): MissedItem[] {
  const startDay = DateTime.fromJSDate(start).setZone(zone).startOf('day')
  const missed: MissedItem[] = []
  for (let index = 0; index < days; index += 1) {
    const date = startDay.plus({ days: index })
    const dayKey = date.toFormat('yyyy-LL-dd')
    if (dayKey >= todayKey) continue
    const daySlots = slotsForDay(slots, dayKey)
    const dayLogs = logsOnDay(logs, dayKey)
    for (const slot of daySlots) {
      if (!isSlotDone(slot, dayLogs)) {
        missed.push({ dayKey, date: date.toJSDate(), activityId: slot.activity_id })
      }
    }
  }
  return missed
}

/** An activity with no default length adds nothing, because there is no amount to compare with. */
export function plannedMinutes(slots: WeeklyPlanSlot[], activities: Activity[]): number {
  const defaults = new Map(activities.map((activity) => [activity.id, activity.default_duration_minutes ?? 0]))
  return slots.reduce((total, slot) => total + (defaults.get(slot.activity_id) ?? 0), 0)
}

export function loggedMinutes(logs: ActivityLog[]): number {
  return logs.reduce((total, log) => total + log.duration_minutes, 0)
}

export function formatDoneVsPlanned(done: number, planned: number): string {
  if (planned > 0) return `${Math.round(done)} of ${Math.round(planned)} min planned`
  return done > 0 ? `${Math.round(done)} min logged` : 'Nothing logged'
}

/** Activities that can still be added to a weekday. One log covers an activity, so each is planned once a day. */
export function addableActivities(
  activities: Activity[],
  slots: Array<Pick<WeeklyPlanSlot, 'weekday' | 'activity_id'>>,
  weekday: number,
): Activity[] {
  const planned = new Set(slots.filter((slot) => slot.weekday === weekday).map((slot) => slot.activity_id))
  return activities.filter((activity) => activity.archived_at == null && !planned.has(activity.id))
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
