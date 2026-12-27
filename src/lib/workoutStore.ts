import { getSupabase, usingLocalData } from './supabase'
import { STARTER_EXERCISES, STARTER_TEMPLATES, STARTER_WEEK } from './starterPlan'
import type {
  Exercise,
  LastPerformance,
  MachineSetup,
  WeeklyPlanSlot,
  WorkoutKind,
  WorkoutSession,
  WorkoutSessionDetail,
  WorkoutSessionExercise,
  WorkoutSet,
  WorkoutTemplate,
  WorkoutTemplateExercise,
} from './types'

const DB_KEY = 'plate-pal-workouts'

type LocalWorkoutDb = {
  exercises: Exercise[]
  templates: Array<Omit<WorkoutTemplate, 'exercises'>>
  template_exercises: Array<WorkoutTemplateExercise & { id: string; template_id: string }>
  weekly_slots: WeeklyPlanSlot[]
  sessions: WorkoutSession[]
  session_exercises: Array<Omit<WorkoutSessionExercise, 'sets'> & { id: string; session_id: string }>
  sets: Array<WorkoutSet & { id: string; session_exercise_id: string }>
  machine_setups: MachineSetup[]
}

function emptyDb(): LocalWorkoutDb {
  return {
    exercises: [],
    templates: [],
    template_exercises: [],
    weekly_slots: [],
    sessions: [],
    session_exercises: [],
    sets: [],
    machine_setups: [],
  }
}

function readDb(): LocalWorkoutDb {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (!raw) return emptyDb()
    return { ...emptyDb(), ...JSON.parse(raw) } as LocalWorkoutDb
  } catch {
    return emptyDb()
  }
}

function writeDb(db: LocalWorkoutDb) {
  localStorage.setItem(DB_KEY, JSON.stringify(db))
}

function asNumber(value: unknown): number | null {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function asBool(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  return fallback
}

function normalizeExercise(row: Record<string, unknown>): Exercise {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name ?? '').trim(),
    track_weight: asBool(row.track_weight, true),
    track_machine_setting: asBool(row.track_machine_setting, false),
    track_tut: asBool(row.track_tut, false),
    notes: (row.notes as string | null) ?? null,
    created_at: String(row.created_at ?? new Date().toISOString()),
  }
}

function normalizeTemplate(row: Record<string, unknown>, exercises: WorkoutTemplateExercise[]): WorkoutTemplate {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name ?? '').trim(),
    kind: (row.kind as WorkoutKind) ?? 'strength',
    notes: (row.notes as string | null) ?? null,
    default_duration_minutes: asNumber(row.default_duration_minutes),
    default_rounds: asNumber(row.default_rounds),
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: String(row.updated_at ?? new Date().toISOString()),
    exercises,
  }
}

function normalizeTemplateExercise(row: Record<string, unknown>): WorkoutTemplateExercise {
  return {
    id: String(row.id),
    template_id: String(row.template_id),
    exercise_id: String(row.exercise_id),
    sort_order: Number(row.sort_order ?? 0),
    set_count: Number(row.set_count ?? 3),
    target_rep_min: asNumber(row.target_rep_min),
    target_rep_max: asNumber(row.target_rep_max),
    notes: (row.notes as string | null) ?? null,
  }
}

function normalizeSlot(row: Record<string, unknown>): WeeklyPlanSlot {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    weekday: Number(row.weekday ?? 0),
    template_id: String(row.template_id),
    sort_order: Number(row.sort_order ?? 0),
  }
}

function normalizeSession(row: Record<string, unknown>): WorkoutSession {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    template_id: row.template_id == null ? null : String(row.template_id),
    name: String(row.name ?? '').trim() || 'Workout',
    kind: (row.kind as WorkoutKind) ?? 'strength',
    performed_at: String(row.performed_at),
    tz_name: String(row.tz_name ?? 'UTC'),
    tz_offset_minutes: Number(row.tz_offset_minutes ?? 0),
    duration_minutes: asNumber(row.duration_minutes),
    rounds: asNumber(row.rounds),
    rpe: asNumber(row.rpe),
    notes: (row.notes as string | null) ?? null,
    created_at: String(row.created_at ?? new Date().toISOString()),
  }
}

function normalizeSessionExercise(
  row: Record<string, unknown>,
  sets: WorkoutSet[],
): WorkoutSessionExercise {
  return {
    id: String(row.id),
    session_id: String(row.session_id),
    exercise_id: row.exercise_id == null ? null : String(row.exercise_id),
    name: String(row.name ?? '').trim() || 'Exercise',
    machine_setting: (row.machine_setting as string | null) ?? null,
    weight_lb: asNumber(row.weight_lb),
    target_rep_min: asNumber(row.target_rep_min),
    target_rep_max: asNumber(row.target_rep_max),
    notes: (row.notes as string | null) ?? null,
    sort_order: Number(row.sort_order ?? 0),
    sets,
  }
}

function normalizeSet(row: Record<string, unknown>): WorkoutSet {
  return {
    id: String(row.id),
    session_exercise_id: String(row.session_exercise_id),
    set_index: Number(row.set_index ?? 1),
    reps: asNumber(row.reps),
    tut_seconds: asNumber(row.tut_seconds),
    notes: (row.notes as string | null) ?? null,
  }
}

function hydrateLocalTemplate(db: LocalWorkoutDb, template: Omit<WorkoutTemplate, 'exercises'>): WorkoutTemplate {
  const exercises = db.template_exercises
    .filter((row) => row.template_id === template.id)
    .sort((a, b) => a.sort_order - b.sort_order)
  return { ...template, exercises }
}

function hydrateLocalSession(db: LocalWorkoutDb, session: WorkoutSession): WorkoutSessionDetail {
  const exercises = db.session_exercises
    .filter((row) => row.session_id === session.id)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((row) => ({
      ...row,
      sets: db.sets
        .filter((set) => set.session_exercise_id === row.id)
        .sort((a, b) => a.set_index - b.set_index),
    }))
  return { ...session, exercises }
}

export async function fetchExercises(userId: string): Promise<Exercise[]> {
  if (usingLocalData) {
    return readDb()
      .exercises.filter((row) => row.user_id === userId)
      .sort((a, b) => a.name.localeCompare(b.name))
  }
  const { data, error } = await getSupabase().from('exercises').select('*').eq('user_id', userId).order('name')
  if (error) throw new Error(error.message)
  return ((data ?? []) as Record<string, unknown>[]).map(normalizeExercise)
}

export type ExerciseInput = {
  name: string
  track_weight: boolean
  track_machine_setting: boolean
  track_tut: boolean
  notes: string | null
}

export async function createExercise(userId: string, input: ExerciseInput): Promise<Exercise> {
  const name = input.name.trim()
  if (!name) throw new Error('Name the exercise.')
  if (usingLocalData) {
    const row: Exercise = {
      id: crypto.randomUUID(),
      user_id: userId,
      ...input,
      name,
      created_at: new Date().toISOString(),
    }
    const db = readDb()
    db.exercises.push(row)
    writeDb(db)
    return row
  }
  const { data, error } = await getSupabase()
    .from('exercises')
    .insert({ user_id: userId, ...input, name })
    .select('*')
    .single()
  if (error || !data) throw new Error(error?.message ?? 'Could not save exercise.')
  return normalizeExercise(data as Record<string, unknown>)
}

export async function updateExercise(id: string, userId: string, input: ExerciseInput): Promise<void> {
  const name = input.name.trim()
  if (!name) throw new Error('Name the exercise.')
  if (usingLocalData) {
    const db = readDb()
    const found = db.exercises.find((row) => row.id === id && row.user_id === userId)
    if (!found) throw new Error('Exercise not found.')
    Object.assign(found, { ...input, name })
    writeDb(db)
    return
  }
  const { data, error } = await getSupabase()
    .from('exercises')
    .update({ ...input, name })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
  if (error) throw new Error(error.message)
  if (!data?.length) throw new Error('Exercise not found.')
}

export async function deleteExercise(id: string, userId: string): Promise<void> {
  if (usingLocalData) {
    const db = readDb()
    const used = db.template_exercises.some((row) => row.exercise_id === id)
    if (used) throw new Error('Remove this exercise from templates before deleting it.')
    db.exercises = db.exercises.filter((row) => !(row.id === id && row.user_id === userId))
    db.machine_setups = db.machine_setups.filter((row) => row.exercise_id !== id)
    writeDb(db)
    return
  }
  const { error } = await getSupabase().from('exercises').delete().eq('id', id).eq('user_id', userId)
  if (error) {
    if (error.message.toLowerCase().includes('restrict') || error.code === '23503') {
      throw new Error('Remove this exercise from templates before deleting it.')
    }
    throw new Error(error.message)
  }
}

export async function fetchTemplates(userId: string): Promise<WorkoutTemplate[]> {
  if (usingLocalData) {
    const db = readDb()
    return db.templates
      .filter((row) => row.user_id === userId)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((row) => hydrateLocalTemplate(db, row))
  }
  const { data, error } = await getSupabase()
    .from('workout_templates')
    .select('*')
    .eq('user_id', userId)
    .order('name')
  if (error) throw new Error(error.message)
  const templates = (data ?? []) as Record<string, unknown>[]
  if (!templates.length) return []
  const { data: rows, error: rowError } = await getSupabase()
    .from('workout_template_exercises')
    .select('*')
    .in(
      'template_id',
      templates.map((row) => String(row.id)),
    )
    .order('sort_order')
  if (rowError) throw new Error(rowError.message)
  const grouped = new Map<string, WorkoutTemplateExercise[]>()
  for (const row of (rows ?? []) as Record<string, unknown>[]) {
    const item = normalizeTemplateExercise(row)
    const list = grouped.get(String(row.template_id)) ?? []
    list.push(item)
    grouped.set(String(row.template_id), list)
  }
  return templates.map((row) => normalizeTemplate(row, grouped.get(String(row.id)) ?? []))
}

export async function fetchTemplate(id: string, userId: string): Promise<WorkoutTemplate | null> {
  const templates = await fetchTemplates(userId)
  return templates.find((row) => row.id === id) ?? null
}

export type TemplateInput = {
  name: string
  kind: WorkoutKind
  notes: string | null
  default_duration_minutes: number | null
  default_rounds: number | null
  exercises: Array<Omit<WorkoutTemplateExercise, 'id' | 'template_id'>>
}

function templateExerciseRows(templateId: string, exercises: TemplateInput['exercises']) {
  return exercises.map((row, index) => ({
    template_id: templateId,
    exercise_id: row.exercise_id,
    sort_order: index,
    set_count: row.set_count,
    target_rep_min: row.target_rep_min,
    target_rep_max: row.target_rep_max,
    notes: row.notes,
  }))
}

export async function createTemplate(userId: string, input: TemplateInput): Promise<WorkoutTemplate> {
  const name = input.name.trim()
  if (!name) throw new Error('Name the template.')
  const now = new Date().toISOString()
  if (usingLocalData) {
    const id = crypto.randomUUID()
    const db = readDb()
    const template = {
      id,
      user_id: userId,
      name,
      kind: input.kind,
      notes: input.notes,
      default_duration_minutes: input.default_duration_minutes,
      default_rounds: input.default_rounds,
      created_at: now,
      updated_at: now,
    }
    db.templates.push(template)
    for (const row of templateExerciseRows(id, input.exercises)) {
      db.template_exercises.push({ ...row, id: crypto.randomUUID() })
    }
    writeDb(db)
    return hydrateLocalTemplate(db, template)
  }
  const { data, error } = await getSupabase()
    .from('workout_templates')
    .insert({
      user_id: userId,
      name,
      kind: input.kind,
      notes: input.notes,
      default_duration_minutes: input.default_duration_minutes,
      default_rounds: input.default_rounds,
    })
    .select('*')
    .single()
  if (error || !data) throw new Error(error?.message ?? 'Could not save template.')
  const rows = templateExerciseRows(String(data.id), input.exercises)
  if (rows.length) {
    const { error: rowError } = await getSupabase().from('workout_template_exercises').insert(rows)
    if (rowError) throw new Error(rowError.message)
  }
  const saved = await fetchTemplate(String(data.id), userId)
  if (!saved) throw new Error('Could not save template.')
  return saved
}

export async function updateTemplate(id: string, userId: string, input: TemplateInput): Promise<void> {
  const name = input.name.trim()
  if (!name) throw new Error('Name the template.')
  if (usingLocalData) {
    const db = readDb()
    const found = db.templates.find((row) => row.id === id && row.user_id === userId)
    if (!found) throw new Error('Template not found.')
    Object.assign(found, {
      name,
      kind: input.kind,
      notes: input.notes,
      default_duration_minutes: input.default_duration_minutes,
      default_rounds: input.default_rounds,
      updated_at: new Date().toISOString(),
    })
    db.template_exercises = db.template_exercises.filter((row) => row.template_id !== id)
    for (const row of templateExerciseRows(id, input.exercises)) {
      db.template_exercises.push({ ...row, id: crypto.randomUUID() })
    }
    writeDb(db)
    return
  }
  const { data, error } = await getSupabase()
    .from('workout_templates')
    .update({
      name,
      kind: input.kind,
      notes: input.notes,
      default_duration_minutes: input.default_duration_minutes,
      default_rounds: input.default_rounds,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
  if (error) throw new Error(error.message)
  if (!data?.length) throw new Error('Template not found.')
  const { error: deleteError } = await getSupabase().from('workout_template_exercises').delete().eq('template_id', id)
  if (deleteError) throw new Error(deleteError.message)
  const rows = templateExerciseRows(id, input.exercises)
  if (rows.length) {
    const { error: rowError } = await getSupabase().from('workout_template_exercises').insert(rows)
    if (rowError) throw new Error(rowError.message)
  }
}

export async function deleteTemplate(id: string, userId: string): Promise<void> {
  if (usingLocalData) {
    const db = readDb()
    db.templates = db.templates.filter((row) => !(row.id === id && row.user_id === userId))
    db.template_exercises = db.template_exercises.filter((row) => row.template_id !== id)
    db.weekly_slots = db.weekly_slots.filter((row) => row.template_id !== id)
    writeDb(db)
    return
  }
  const { error } = await getSupabase().from('workout_templates').delete().eq('id', id).eq('user_id', userId)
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
  slots: Array<Pick<WeeklyPlanSlot, 'weekday' | 'template_id' | 'sort_order'>>,
): Promise<void> {
  if (usingLocalData) {
    const db = readDb()
    db.weekly_slots = db.weekly_slots.filter((row) => row.user_id !== userId)
    for (const slot of slots) {
      db.weekly_slots.push({
        id: crypto.randomUUID(),
        user_id: userId,
        weekday: slot.weekday,
        template_id: slot.template_id,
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

export async function fetchSessionsForRange(userId: string, start: Date, end: Date): Promise<WorkoutSession[]> {
  const startIso = start.toISOString()
  const endIso = end.toISOString()
  if (usingLocalData) {
    return readDb()
      .sessions.filter(
        (row) => row.user_id === userId && row.performed_at >= startIso && row.performed_at < endIso,
      )
      .sort((a, b) => a.performed_at.localeCompare(b.performed_at))
  }
  const { data, error } = await getSupabase()
    .from('workout_sessions')
    .select('*')
    .eq('user_id', userId)
    .gte('performed_at', startIso)
    .lt('performed_at', endIso)
    .order('performed_at', { ascending: true })
  if (error) throw new Error(error.message)
  return ((data ?? []) as Record<string, unknown>[]).map(normalizeSession)
}

export async function fetchSession(id: string, userId: string): Promise<WorkoutSessionDetail | null> {
  if (usingLocalData) {
    const db = readDb()
    const session = db.sessions.find((row) => row.id === id && row.user_id === userId)
    return session ? hydrateLocalSession(db, session) : null
  }
  const { data, error } = await getSupabase()
    .from('workout_sessions')
    .select('*')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const session = normalizeSession(data as Record<string, unknown>)
  const { data: exercises, error: exerciseError } = await getSupabase()
    .from('workout_session_exercises')
    .select('*')
    .eq('session_id', id)
    .order('sort_order')
  if (exerciseError) throw new Error(exerciseError.message)
  const exerciseRows = (exercises ?? []) as Record<string, unknown>[]
  let sets: WorkoutSet[] = []
  if (exerciseRows.length) {
    const { data: setRows, error: setError } = await getSupabase()
      .from('workout_sets')
      .select('*')
      .in(
        'session_exercise_id',
        exerciseRows.map((row) => String(row.id)),
      )
      .order('set_index')
    if (setError) throw new Error(setError.message)
    sets = ((setRows ?? []) as Record<string, unknown>[]).map(normalizeSet)
  }
  return {
    ...session,
    exercises: exerciseRows.map((row) =>
      normalizeSessionExercise(
        row,
        sets.filter((set) => set.session_exercise_id === String(row.id)),
      ),
    ),
  }
}

export type SessionInput = {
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
  exercises: WorkoutSessionExercise[]
}

function sessionFields(input: SessionInput) {
  return {
    template_id: input.template_id,
    name: input.name.trim() || 'Workout',
    kind: input.kind,
    performed_at: input.performed_at,
    tz_name: input.tz_name,
    tz_offset_minutes: input.tz_offset_minutes,
    duration_minutes: input.duration_minutes,
    rounds: input.rounds,
    rpe: input.rpe,
    notes: input.notes,
  }
}

async function persistMachineSetups(userId: string, exercises: WorkoutSessionExercise[]) {
  const rows = exercises
    .filter((exercise) => exercise.exercise_id && exercise.machine_setting?.trim())
    .map((exercise) => ({
      user_id: userId,
      exercise_id: exercise.exercise_id as string,
      machine_setting: exercise.machine_setting!.trim(),
      updated_at: new Date().toISOString(),
    }))
  if (!rows.length) return
  if (usingLocalData) {
    const db = readDb()
    for (const row of rows) {
      const index = db.machine_setups.findIndex(
        (setup) => setup.user_id === userId && setup.exercise_id === row.exercise_id,
      )
      if (index === -1) db.machine_setups.push(row)
      else db.machine_setups[index] = row
    }
    writeDb(db)
    return
  }
  const { error } = await getSupabase().from('machine_setups').upsert(rows)
  if (error) throw new Error(error.message)
}

function writeLocalSessionExercises(db: LocalWorkoutDb, sessionId: string, exercises: WorkoutSessionExercise[]) {
  const oldIds = db.session_exercises.filter((row) => row.session_id === sessionId).map((row) => row.id)
  db.session_exercises = db.session_exercises.filter((row) => row.session_id !== sessionId)
  db.sets = db.sets.filter((set) => !oldIds.includes(set.session_exercise_id))
  exercises.forEach((exercise, index) => {
    const id = crypto.randomUUID()
    db.session_exercises.push({
      id,
      session_id: sessionId,
      exercise_id: exercise.exercise_id,
      name: exercise.name.trim() || 'Exercise',
      machine_setting: exercise.machine_setting,
      weight_lb: exercise.weight_lb,
      target_rep_min: exercise.target_rep_min,
      target_rep_max: exercise.target_rep_max,
      notes: exercise.notes,
      sort_order: index,
    })
    exercise.sets.forEach((set, setIndex) => {
      db.sets.push({
        id: crypto.randomUUID(),
        session_exercise_id: id,
        set_index: setIndex + 1,
        reps: set.reps,
        tut_seconds: set.tut_seconds,
        notes: set.notes,
      })
    })
  })
}

async function writeRemoteSessionExercises(sessionId: string, exercises: WorkoutSessionExercise[]) {
  const { error: deleteError } = await getSupabase().from('workout_session_exercises').delete().eq('session_id', sessionId)
  if (deleteError) throw new Error(deleteError.message)
  for (const [index, exercise] of exercises.entries()) {
    const { data, error } = await getSupabase()
      .from('workout_session_exercises')
      .insert({
        session_id: sessionId,
        exercise_id: exercise.exercise_id,
        name: exercise.name.trim() || 'Exercise',
        machine_setting: exercise.machine_setting,
        weight_lb: exercise.weight_lb,
        target_rep_min: exercise.target_rep_min,
        target_rep_max: exercise.target_rep_max,
        notes: exercise.notes,
        sort_order: index,
      })
      .select('id')
      .single()
    if (error || !data) throw new Error(error?.message ?? 'Could not save exercise.')
    if (!exercise.sets.length) continue
    const { error: setError } = await getSupabase()
      .from('workout_sets')
      .insert(
        exercise.sets.map((set, setIndex) => ({
          session_exercise_id: data.id,
          set_index: setIndex + 1,
          reps: set.reps,
          tut_seconds: set.tut_seconds,
          notes: set.notes,
        })),
      )
    if (setError) throw new Error(setError.message)
  }
}

export async function createSession(userId: string, input: SessionInput): Promise<{ id: string }> {
  if (usingLocalData) {
    const id = crypto.randomUUID()
    const db = readDb()
    db.sessions.push({
      id,
      user_id: userId,
      ...sessionFields(input),
      created_at: new Date().toISOString(),
    })
    writeLocalSessionExercises(db, id, input.exercises)
    writeDb(db)
    await persistMachineSetups(userId, input.exercises)
    return { id }
  }
  const { data, error } = await getSupabase()
    .from('workout_sessions')
    .insert({ user_id: userId, ...sessionFields(input) })
    .select('id')
    .single()
  if (error || !data) throw new Error(error?.message ?? 'Could not save workout.')
  await writeRemoteSessionExercises(String(data.id), input.exercises)
  await persistMachineSetups(userId, input.exercises)
  return { id: String(data.id) }
}

export async function updateSession(id: string, userId: string, input: SessionInput): Promise<void> {
  if (usingLocalData) {
    const db = readDb()
    const index = db.sessions.findIndex((row) => row.id === id && row.user_id === userId)
    if (index === -1) throw new Error('Workout not found.')
    db.sessions[index] = { ...db.sessions[index], ...sessionFields(input) }
    writeLocalSessionExercises(db, id, input.exercises)
    writeDb(db)
    await persistMachineSetups(userId, input.exercises)
    return
  }
  const { data, error } = await getSupabase()
    .from('workout_sessions')
    .update(sessionFields(input))
    .eq('id', id)
    .eq('user_id', userId)
    .select('id')
  if (error) throw new Error(error.message)
  if (!data?.length) throw new Error('Workout not found.')
  await writeRemoteSessionExercises(id, input.exercises)
  await persistMachineSetups(userId, input.exercises)
}

export async function deleteSession(id: string, userId: string): Promise<void> {
  if (usingLocalData) {
    const db = readDb()
    const session = db.sessions.find((row) => row.id === id && row.user_id === userId)
    if (!session) return
    const exerciseIds = db.session_exercises.filter((row) => row.session_id === id).map((row) => row.id)
    db.sessions = db.sessions.filter((row) => row.id !== id)
    db.session_exercises = db.session_exercises.filter((row) => row.session_id !== id)
    db.sets = db.sets.filter((set) => !exerciseIds.includes(set.session_exercise_id))
    writeDb(db)
    return
  }
  const { error } = await getSupabase().from('workout_sessions').delete().eq('id', id).eq('user_id', userId)
  if (error) throw new Error(error.message)
}

export async function fetchMachineSetups(userId: string): Promise<Map<string, string>> {
  if (usingLocalData) {
    return new Map(
      readDb()
        .machine_setups.filter((row) => row.user_id === userId)
        .map((row) => [row.exercise_id, row.machine_setting]),
    )
  }
  const { data, error } = await getSupabase().from('machine_setups').select('*').eq('user_id', userId)
  if (error) throw new Error(error.message)
  return new Map(
    ((data ?? []) as MachineSetup[]).map((row) => [row.exercise_id, row.machine_setting]),
  )
}

export async function fetchLastPerformances(
  userId: string,
  exerciseIds: string[],
  exceptSessionId?: string,
): Promise<Map<string, LastPerformance>> {
  const result = new Map<string, LastPerformance>()
  if (!exerciseIds.length) return result

  if (usingLocalData) {
    const db = readDb()
    const sessions = db.sessions
      .filter((row) => row.user_id === userId && row.id !== exceptSessionId)
      .sort((a, b) => b.performed_at.localeCompare(a.performed_at))
    for (const exerciseId of exerciseIds) {
      for (const session of sessions) {
        const exercise = db.session_exercises.find(
          (row) => row.session_id === session.id && row.exercise_id === exerciseId,
        )
        if (!exercise) continue
        result.set(exerciseId, {
          session_id: session.id,
          performed_at: session.performed_at,
          weight_lb: exercise.weight_lb,
          machine_setting: exercise.machine_setting,
          sets: db.sets
            .filter((set) => set.session_exercise_id === exercise.id)
            .sort((a, b) => a.set_index - b.set_index),
        })
        break
      }
    }
    return result
  }

  const { data: sessions, error } = await getSupabase()
    .from('workout_sessions')
    .select('id, performed_at')
    .eq('user_id', userId)
    .order('performed_at', { ascending: false })
    .limit(80)
  if (error) throw new Error(error.message)
  const sessionRows = ((sessions ?? []) as Array<{ id: string; performed_at: string }>).filter(
    (row) => row.id !== exceptSessionId,
  )
  if (!sessionRows.length) return result
  const { data: exercises, error: exerciseError } = await getSupabase()
    .from('workout_session_exercises')
    .select('*')
    .in(
      'session_id',
      sessionRows.map((row) => row.id),
    )
    .in('exercise_id', exerciseIds)
  if (exerciseError) throw new Error(exerciseError.message)
  const exerciseRows = (exercises ?? []) as Record<string, unknown>[]
  if (!exerciseRows.length) return result
  const { data: setRows, error: setError } = await getSupabase()
    .from('workout_sets')
    .select('*')
    .in(
      'session_exercise_id',
      exerciseRows.map((row) => String(row.id)),
    )
  if (setError) throw new Error(setError.message)
  const sets = ((setRows ?? []) as Record<string, unknown>[]).map(normalizeSet)
  const sessionOrder = new Map(sessionRows.map((row, index) => [row.id, index]))
  const ranked = exerciseRows
    .slice()
    .sort((a, b) => (sessionOrder.get(String(a.session_id)) ?? 99) - (sessionOrder.get(String(b.session_id)) ?? 99))
  for (const row of ranked) {
    const exerciseId = row.exercise_id == null ? null : String(row.exercise_id)
    if (!exerciseId || result.has(exerciseId)) continue
    const session = sessionRows.find((item) => item.id === String(row.session_id))
    if (!session) continue
    result.set(exerciseId, {
      session_id: session.id,
      performed_at: session.performed_at,
      weight_lb: asNumber(row.weight_lb),
      machine_setting: (row.machine_setting as string | null) ?? null,
      sets: sets.filter((set) => set.session_exercise_id === String(row.id)),
    })
  }
  return result
}

export async function fetchExerciseHistory(
  userId: string,
  exerciseId: string,
): Promise<Array<{ session: WorkoutSession; exercise: WorkoutSessionExercise }>> {
  if (usingLocalData) {
    const db = readDb()
    return db.sessions
      .filter((session) => session.user_id === userId)
      .flatMap((session) => {
        const exercise = db.session_exercises.find(
          (row) => row.session_id === session.id && row.exercise_id === exerciseId,
        )
        if (!exercise) return []
        return [
          {
            session,
            exercise: {
              ...exercise,
              sets: db.sets
                .filter((set) => set.session_exercise_id === exercise.id)
                .sort((a, b) => a.set_index - b.set_index),
            },
          },
        ]
      })
      .sort((a, b) => a.session.performed_at.localeCompare(b.session.performed_at))
  }

  const { data: exercises, error } = await getSupabase()
    .from('workout_session_exercises')
    .select('*')
    .eq('exercise_id', exerciseId)
  if (error) throw new Error(error.message)
  const exerciseRows = (exercises ?? []) as Record<string, unknown>[]
  if (!exerciseRows.length) return []
  const sessionIds = [...new Set(exerciseRows.map((row) => String(row.session_id)))]
  const { data: sessions, error: sessionError } = await getSupabase()
    .from('workout_sessions')
    .select('*')
    .eq('user_id', userId)
    .in('id', sessionIds)
  if (sessionError) throw new Error(sessionError.message)
  const sessionMap = new Map(
    ((sessions ?? []) as Record<string, unknown>[]).map((row) => [String(row.id), normalizeSession(row)]),
  )
  const { data: setRows, error: setError } = await getSupabase()
    .from('workout_sets')
    .select('*')
    .in(
      'session_exercise_id',
      exerciseRows.map((row) => String(row.id)),
    )
  if (setError) throw new Error(setError.message)
  const sets = ((setRows ?? []) as Record<string, unknown>[]).map(normalizeSet)
  return exerciseRows
    .flatMap((row) => {
      const session = sessionMap.get(String(row.session_id))
      if (!session) return []
      return [
        {
          session,
          exercise: normalizeSessionExercise(
            row,
            sets.filter((set) => set.session_exercise_id === String(row.id)),
          ),
        },
      ]
    })
    .sort((a, b) => a.session.performed_at.localeCompare(b.session.performed_at))
}

export async function applyStarterPlan(userId: string): Promise<void> {
  const existing = await fetchTemplates(userId)
  if (existing.length) throw new Error('Templates already exist. Edit those, or add new ones.')

  const exerciseIds = new Map<string, string>()
  for (const exercise of STARTER_EXERCISES) {
    const created = await createExercise(userId, {
      name: exercise.name,
      track_weight: exercise.track_weight,
      track_machine_setting: exercise.track_machine_setting,
      track_tut: exercise.track_tut,
      notes: null,
    })
    exerciseIds.set(exercise.key, created.id)
  }

  const templateIds = new Map<string, string>()
  for (const template of STARTER_TEMPLATES) {
    const created = await createTemplate(userId, {
      name: template.name,
      kind: template.kind,
      notes: template.notes,
      default_duration_minutes: template.default_duration_minutes,
      default_rounds: template.default_rounds,
      exercises: template.exercises.map((row, index) => ({
        exercise_id: exerciseIds.get(row.exerciseKey) as string,
        sort_order: index,
        set_count: row.set_count,
        target_rep_min: row.target_rep_min,
        target_rep_max: row.target_rep_max,
        notes: null,
      })),
    })
    templateIds.set(template.key, created.id)
  }

  const counters = new Map<number, number>()
  await saveWeeklyPlan(
    userId,
    STARTER_WEEK.map((slot) => {
      const sort = counters.get(slot.weekday) ?? 0
      counters.set(slot.weekday, sort + 1)
      return {
        weekday: slot.weekday,
        template_id: templateIds.get(slot.templateKey) as string,
        sort_order: sort,
      }
    }),
  )
}
