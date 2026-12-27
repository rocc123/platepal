import { DateTime } from 'luxon'
import { appZone, fromUtc, localDayKey } from './dates.ts'
import type {
  Exercise,
  LastPerformance,
  WeeklyPlanSlot,
  WorkoutKind,
  WorkoutSession,
  WorkoutSessionExercise,
  WorkoutSet,
  WorkoutTemplate,
  WorkoutTemplateExercise,
} from './types.ts'

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
export const DEFAULT_STRENGTH_SETS = 3
export const PROGRESS_STEP_LB = 5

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

export function parseOptionalNumber(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const n = Number(trimmed)
  return Number.isFinite(n) ? n : null
}

export function parseOptionalInt(value: string): number | null {
  const n = parseOptionalNumber(value)
  if (n == null) return null
  return Math.round(n)
}

export function clampRpe(value: number | null): number | null {
  if (value == null || !Number.isFinite(value)) return null
  return Math.min(10, Math.max(1, Math.round(value)))
}

export function clampSetCount(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value)) return DEFAULT_STRENGTH_SETS
  return Math.min(12, Math.max(1, Math.round(value)))
}

export function emptySets(count: number): WorkoutSet[] {
  return Array.from({ length: clampSetCount(count) }, (_, index) => ({
    set_index: index + 1,
    reps: null,
    tut_seconds: null,
    notes: null,
  }))
}

export function readyToProgress(
  sets: Array<Pick<WorkoutSet, 'reps'>>,
  targetRepMax: number | null,
  setCount = sets.length,
): boolean {
  if (targetRepMax == null || targetRepMax <= 0) return false
  const needed = clampSetCount(setCount)
  if (sets.length < needed) return false
  return sets.slice(0, needed).every((set) => set.reps != null && set.reps >= targetRepMax)
}

export function trimNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10)
}

export function formatLastPerformance(last: LastPerformance | null): string | null {
  if (!last) return null
  const reps = last.sets
    .slice()
    .sort((a, b) => a.set_index - b.set_index)
    .map((set) => (set.reps == null ? '–' : String(set.reps)))
  const hasReps = last.sets.some((set) => set.reps != null)
  if (last.weight_lb == null && !hasReps) return null
  const weight = last.weight_lb == null ? null : `${trimNumber(last.weight_lb)} lb`
  if (weight && hasReps) return `${weight} · ${reps.join(' / ')}`
  if (weight) return weight
  return reps.join(' / ')
}

export function kindLabel(kind: WorkoutKind): string {
  if (kind === 'strength') return 'Strength'
  if (kind === 'circuit') return 'Circuit'
  return 'Cardio'
}

export function sessionsOnDay(sessions: WorkoutSession[], dayKey: string): WorkoutSession[] {
  return sessions
    .filter((session) => workoutDayKey(session.performed_at, session.tz_name) === dayKey)
    .sort((a, b) => a.performed_at.localeCompare(b.performed_at))
}

export function slotsForWeekday(slots: WeeklyPlanSlot[], weekday: number): WeeklyPlanSlot[] {
  return slots
    .filter((slot) => slot.weekday === weekday)
    .sort((a, b) => a.sort_order - b.sort_order)
}

export function isSlotDone(slot: WeeklyPlanSlot, daySessions: WorkoutSession[]): boolean {
  return daySessions.some((session) => session.template_id === slot.template_id)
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
  sessions: WorkoutSession[],
  weekStart: Date,
  zone = appZone(),
): DayPlanStatus[] {
  return trainingWeekDays(weekStart, zone).map((date) => {
    const dayKey = localDayKey(date, zone)
    const weekday = weekdayIndex(date, zone)
    const daySlots = slotsForWeekday(slots, weekday)
    const daySessions = sessionsOnDay(sessions, dayKey)
    return {
      date,
      dayKey,
      weekday,
      weekdayLabel: WEEKDAY_LABELS[weekday],
      slots: daySlots,
      doneCount: daySlots.filter((slot) => isSlotDone(slot, daySessions)).length,
    }
  })
}

export function sessionDraftFromTemplate(
  template: WorkoutTemplate,
  catalog: Exercise[],
  lastByExercise: Map<string, LastPerformance>,
  setups: Map<string, string>,
): WorkoutSessionExercise[] {
  const byId = new Map(catalog.map((exercise) => [exercise.id, exercise]))
  return template.exercises
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((row, index) => {
      const exercise = byId.get(row.exercise_id)
      const last = lastByExercise.get(row.exercise_id)
      const setup = setups.get(row.exercise_id) ?? last?.machine_setting ?? null
      const setCount = template.kind === 'circuit' ? 1 : row.set_count
      return {
        exercise_id: row.exercise_id,
        name: exercise?.name ?? 'Exercise',
        machine_setting: exercise?.track_machine_setting ? setup : null,
        weight_lb: exercise?.track_weight ? (last?.weight_lb ?? null) : null,
        target_rep_min: row.target_rep_min,
        target_rep_max: row.target_rep_max,
        notes: row.notes,
        sort_order: index,
        sets: emptySets(setCount),
      }
    })
}

export function templateExerciseLabel(
  row: WorkoutTemplateExercise,
  catalog: Exercise[],
): string {
  return catalog.find((exercise) => exercise.id === row.exercise_id)?.name ?? 'Exercise'
}

export type HistoryPoint = {
  sessionId: string
  performedAt: string
  tzName: string
  weightLb: number | null
  reps: Array<number | null>
  machineSetting: string | null
}

export function historyFromRows(
  rows: Array<{ session: WorkoutSession; exercise: WorkoutSessionExercise }>,
): HistoryPoint[] {
  return rows
    .slice()
    .sort((a, b) => a.session.performed_at.localeCompare(b.session.performed_at))
    .map((row) => ({
      sessionId: row.session.id,
      performedAt: row.session.performed_at,
      tzName: row.session.tz_name,
      weightLb: row.exercise.weight_lb,
      reps: row.exercise.sets
        .slice()
        .sort((a, b) => a.set_index - b.set_index)
        .map((set) => set.reps),
      machineSetting: row.exercise.machine_setting,
    }))
}
