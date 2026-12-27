import { getSupabase, usingLocalData } from './supabase'
import { STARTER_ACTIVITIES, STARTER_WEEK } from './starterPlan'
import { isActivityCategory } from './workouts'
import type { Activity, ActivityCategory, ActivityLog, WeeklyPlanSlot } from './types'

const DB_KEY = 'plate-pal-training'

type LocalTrainingDb = {
  activities: Activity[]
  weekly_slots: WeeklyPlanSlot[]
  logs: ActivityLog[]
}

function emptyDb(): LocalTrainingDb {
  return { activities: [], weekly_slots: [], logs: [] }
}

function readDb(): LocalTrainingDb {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (!raw) return emptyDb()
    return { ...emptyDb(), ...JSON.parse(raw) } as LocalTrainingDb
  } catch {
    return emptyDb()
  }
}

function writeDb(db: LocalTrainingDb) {
  localStorage.setItem(DB_KEY, JSON.stringify(db))
}

function asNumber(value: unknown): number | null {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function normalizeActivity(row: Record<string, unknown>): Activity {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name ?? '').trim(),
    category: isActivityCategory(row.category) ? row.category : 'aerobic',
    default_duration_minutes: asNumber(row.default_duration_minutes),
    created_at: String(row.created_at ?? new Date().toISOString()),
  }
}

function normalizeSlot(row: Record<string, unknown>): WeeklyPlanSlot {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    weekday: Number(row.weekday ?? 0),
    activity_id: String(row.activity_id),
    sort_order: Number(row.sort_order ?? 0),
  }
}

function normalizeLog(row: Record<string, unknown>): ActivityLog {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    activity_id: String(row.activity_id),
    performed_at: String(row.performed_at),
    tz_name: String(row.tz_name ?? 'UTC'),
    tz_offset_minutes: Number(row.tz_offset_minutes ?? 0),
    duration_minutes: Number(row.duration_minutes ?? 0),
    notes: (row.notes as string | null) ?? null,
    created_at: String(row.created_at ?? new Date().toISOString()),
  }
}

export async function fetchActivities(userId: string): Promise<Activity[]> {
  if (usingLocalData) {
    return readDb()
      .activities.filter((row) => row.user_id === userId)
      .sort((a, b) => a.name.localeCompare(b.name))
  }
  const { data, error } = await getSupabase().from('activities').select('*').eq('user_id', userId).order('name')
  if (error) throw new Error(error.message)
  return ((data ?? []) as Record<string, unknown>[]).map(normalizeActivity)
}

export type ActivityInput = {
  name: string
  category: ActivityCategory
  default_duration_minutes: number | null
}

export async function createActivity(userId: string, input: ActivityInput): Promise<Activity> {
  const name = input.name.trim()
  if (!name) throw new Error('Name the activity.')
  if (usingLocalData) {
    const row: Activity = {
      id: crypto.randomUUID(),
      user_id: userId,
      name,
      category: input.category,
      default_duration_minutes: input.default_duration_minutes,
      created_at: new Date().toISOString(),
    }
    const db = readDb()
    db.activities.push(row)
    writeDb(db)
    return row
  }
  const { data, error } = await getSupabase()
    .from('activities')
    .insert({
      user_id: userId,
      name,
      category: input.category,
      default_duration_minutes: input.default_duration_minutes,
    })
    .select('*')
    .single()
  if (error || !data) throw new Error(error?.message ?? 'Could not save activity.')
  return normalizeActivity(data as Record<string, unknown>)
}

export async function updateActivity(id: string, userId: string, input: ActivityInput): Promise<void> {
  const name = input.name.trim()
  if (!name) throw new Error('Name the activity.')
  if (usingLocalData) {
    const db = readDb()
    const found = db.activities.find((row) => row.id === id && row.user_id === userId)
    if (!found) throw new Error('Activity not found.')
    found.name = name
    found.category = input.category
    found.default_duration_minutes = input.default_duration_minutes
    writeDb(db)
    return
  }
  const { data, error } = await getSupabase()
    .from('activities')
    .update({ name, category: input.category, default_duration_minutes: input.default_duration_minutes })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
  if (error) throw new Error(error.message)
  if (!data?.length) throw new Error('Activity not found.')
}

export async function deleteActivity(id: string, userId: string): Promise<void> {
  if (usingLocalData) {
    const db = readDb()
    db.activities = db.activities.filter((row) => !(row.id === id && row.user_id === userId))
    db.weekly_slots = db.weekly_slots.filter((row) => row.activity_id !== id)
    db.logs = db.logs.filter((row) => row.activity_id !== id)
    writeDb(db)
    return
  }
  const { error } = await getSupabase().from('activities').delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function fetchWeeklyPlan(userId: string): Promise<WeeklyPlanSlot[]> {
  if (usingLocalData) {
    return readDb()
      .weekly_slots.filter((row) => row.user_id === userId)
      .sort((a, b) => a.weekday - b.weekday || a.sort_order - b.sort_order)
  }
  const { data, error } = await getSupabase()
    .from('weekly_plan_slots')
    .select('*')
    .eq('user_id', userId)
    .order('weekday')
    .order('sort_order')
  if (error) throw new Error(error.message)
  return ((data ?? []) as Record<string, unknown>[]).map(normalizeSlot)
}

export async function saveWeeklyPlan(
  userId: string,
  slots: Array<Pick<WeeklyPlanSlot, 'weekday' | 'activity_id' | 'sort_order'>>,
): Promise<void> {
  if (usingLocalData) {
    const db = readDb()
    db.weekly_slots = db.weekly_slots.filter((row) => row.user_id !== userId)
    for (const slot of slots) {
      db.weekly_slots.push({
        id: crypto.randomUUID(),
        user_id: userId,
        weekday: slot.weekday,
        activity_id: slot.activity_id,
        sort_order: slot.sort_order,
      })
    }
    writeDb(db)
    return
  }
  const { error: deleteError } = await getSupabase().from('weekly_plan_slots').delete().eq('user_id', userId)
  if (deleteError) throw new Error(deleteError.message)
  if (!slots.length) return
  const { error } = await getSupabase()
    .from('weekly_plan_slots')
    .insert(slots.map((slot) => ({ user_id: userId, ...slot })))
  if (error) throw new Error(error.message)
}

export async function fetchLogsForRange(userId: string, start: Date, end: Date): Promise<ActivityLog[]> {
  const startIso = start.toISOString()
  const endIso = end.toISOString()
  if (usingLocalData) {
    return readDb()
      .logs.filter((row) => row.user_id === userId && row.performed_at >= startIso && row.performed_at < endIso)
      .sort((a, b) => a.performed_at.localeCompare(b.performed_at))
  }
  const { data, error } = await getSupabase()
    .from('activity_logs')
    .select('*')
    .eq('user_id', userId)
    .gte('performed_at', startIso)
    .lt('performed_at', endIso)
    .order('performed_at', { ascending: true })
  if (error) throw new Error(error.message)
  return ((data ?? []) as Record<string, unknown>[]).map(normalizeLog)
}

export type LogInput = {
  activity_id: string
  performed_at: string
  tz_name: string
  tz_offset_minutes: number
  duration_minutes: number
  notes: string | null
}

export async function createLog(userId: string, input: LogInput): Promise<ActivityLog> {
  if (input.duration_minutes <= 0) throw new Error('Enter how many minutes.')
  if (usingLocalData) {
    const row: ActivityLog = {
      id: crypto.randomUUID(),
      user_id: userId,
      ...input,
      created_at: new Date().toISOString(),
    }
    const db = readDb()
    db.logs.push(row)
    writeDb(db)
    return row
  }
  const { data, error } = await getSupabase()
    .from('activity_logs')
    .insert({ user_id: userId, ...input })
    .select('*')
    .single()
  if (error || !data) throw new Error(error?.message ?? 'Could not save that activity.')
  return normalizeLog(data as Record<string, unknown>)
}

export async function updateLog(
  id: string,
  userId: string,
  input: Pick<LogInput, 'duration_minutes' | 'notes'>,
): Promise<void> {
  if (input.duration_minutes <= 0) throw new Error('Enter how many minutes.')
  if (usingLocalData) {
    const db = readDb()
    const found = db.logs.find((row) => row.id === id && row.user_id === userId)
    if (!found) throw new Error('Log not found.')
    found.duration_minutes = input.duration_minutes
    found.notes = input.notes
    writeDb(db)
    return
  }
  const { data, error } = await getSupabase()
    .from('activity_logs')
    .update({ duration_minutes: input.duration_minutes, notes: input.notes })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
  if (error) throw new Error(error.message)
  if (!data?.length) throw new Error('Log not found.')
}

export async function deleteLog(id: string, userId: string): Promise<void> {
  if (usingLocalData) {
    const db = readDb()
    db.logs = db.logs.filter((row) => !(row.id === id && row.user_id === userId))
    writeDb(db)
    return
  }
  const { error } = await getSupabase().from('activity_logs').delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function applyStarterPlan(userId: string): Promise<void> {
  const existing = await fetchActivities(userId)
  if (existing.length) throw new Error('Activities already exist. Edit those, or add new ones.')

  const activityIds = new Map<string, string>()
  for (const activity of STARTER_ACTIVITIES) {
    const created = await createActivity(userId, {
      name: activity.name,
      category: activity.category,
      default_duration_minutes: activity.default_duration_minutes,
    })
    activityIds.set(activity.key, created.id)
  }

  const counters = new Map<number, number>()
  await saveWeeklyPlan(
    userId,
    STARTER_WEEK.map((slot) => {
      const sort = counters.get(slot.weekday) ?? 0
      counters.set(slot.weekday, sort + 1)
      return {
        weekday: slot.weekday,
        activity_id: activityIds.get(slot.activityKey) as string,
        sort_order: sort,
      }
    }),
  )
}
