import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useUser } from '../components/AuthGate'
import { ConfirmDelete } from '../components/ConfirmDelete'
import { defaultWhenForDay, parseLocalDayKey, zoneStamp } from '../lib/dates'
import {
  createExercise,
  createSession,
  deleteSession,
  fetchExercises,
  fetchLastPerformances,
  fetchMachineSetups,
  fetchSession,
  fetchTemplate,
  fetchTemplates,
  updateSession,
} from '../lib/workoutStore'
import {
  clampRpe,
  emptySets,
  formatLastPerformance,
  kindLabel,
  parseOptionalInt,
  parseOptionalNumber,
  readyToProgress,
  sessionDraftFromTemplate,
} from '../lib/workouts'
import type {
  Exercise,
  LastPerformance,
  WorkoutKind,
  WorkoutSessionExercise,
  WorkoutTemplate,
} from '../lib/types'

type DraftSet = { reps: string; tut: string; notes: string }
type DraftExercise = {
  exercise_id: string | null
  name: string
  machine_setting: string
  weight: string
  target_rep_min: number | null
  target_rep_max: number | null
  notes: string
  track_weight: boolean
  track_machine_setting: boolean
  track_tut: boolean
  lastLabel: string | null
  sets: DraftSet[]
}

function toDraft(
  exercise: WorkoutSessionExercise,
  catalog: Exercise[],
  last: LastPerformance | null,
): DraftExercise {
  const meta = catalog.find((row) => row.id === exercise.exercise_id)
  return {
    exercise_id: exercise.exercise_id,
    name: exercise.name,
    machine_setting: exercise.machine_setting ?? '',
    weight: exercise.weight_lb == null ? '' : String(exercise.weight_lb),
    target_rep_min: exercise.target_rep_min,
    target_rep_max: exercise.target_rep_max,
    notes: exercise.notes ?? '',
    track_weight: meta?.track_weight ?? exercise.weight_lb != null,
    track_machine_setting: meta?.track_machine_setting ?? Boolean(exercise.machine_setting),
    track_tut: meta?.track_tut ?? exercise.sets.some((set) => set.tut_seconds != null),
    lastLabel: formatLastPerformance(last),
    sets: (exercise.sets.length ? exercise.sets : emptySets(3)).map((set) => ({
      reps: set.reps == null ? '' : String(set.reps),
      tut: set.tut_seconds == null ? '' : String(set.tut_seconds),
      notes: set.notes ?? '',
    })),
  }
}

export function SessionPage() {
  const { id } = useParams()
  const isNew = !id || id === 'new'
  const user = useUser()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const day = parseLocalDayKey(searchParams.get('d')) ?? new Date()
  const templateParam = searchParams.get('template')

  const [templates, setTemplates] = useState<WorkoutTemplate[]>([])
  const [catalog, setCatalog] = useState<Exercise[]>([])
  const [templateId, setTemplateId] = useState<string | null>(templateParam)
  const [name, setName] = useState('')
  const [kind, setKind] = useState<WorkoutKind>('strength')
  const [duration, setDuration] = useState('')
  const [rounds, setRounds] = useState('')
  const [rpe, setRpe] = useState('')
  const [notes, setNotes] = useState('')
  const [exercises, setExercises] = useState<DraftExercise[]>([])
  const [performed, setPerformed] = useState(() => zoneStamp(defaultWhenForDay(day)))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pickTemplate, setPickTemplate] = useState(isNew && !templateParam)
  const [newExerciseName, setNewExerciseName] = useState('')

  const dayQuery = searchParams.get('d')
  function goBack() {
    navigate(dayQuery ? `/train?d=${dayQuery}` : '/train')
  }

  async function loadFromTemplate(template: WorkoutTemplate, nextCatalog: Exercise[]) {
    const ids = template.exercises.map((row) => row.exercise_id)
    const [last, setups] = await Promise.all([
      fetchLastPerformances(user.id, ids, isNew ? undefined : id),
      fetchMachineSetups(user.id),
    ])
    const draft = sessionDraftFromTemplate(template, nextCatalog, last, setups)
    setTemplateId(template.id)
    setName(template.name)
    setKind(template.kind)
    setDuration(template.default_duration_minutes == null ? '' : String(template.default_duration_minutes))
    setRounds(template.default_rounds == null ? '' : String(template.default_rounds))
    setExercises(draft.map((row) => toDraft(row, nextCatalog, row.exercise_id ? last.get(row.exercise_id) ?? null : null)))
    setPickTemplate(false)
  }

  useEffect(() => {
    let active = true
    async function load() {
      const [nextTemplates, nextCatalog] = await Promise.all([fetchTemplates(user.id), fetchExercises(user.id)])
      if (!active) return
      setTemplates(nextTemplates)
      setCatalog(nextCatalog)
      if (!isNew && id) {
        const session = await fetchSession(id, user.id)
        if (!session) {
          setError('Workout not found.')
          return
        }
        const ids = session.exercises.map((row) => row.exercise_id).filter((value): value is string => Boolean(value))
        const last = await fetchLastPerformances(user.id, ids, session.id)
        if (!active) return
        setTemplateId(session.template_id)
        setName(session.name)
        setKind(session.kind)
        setDuration(session.duration_minutes == null ? '' : String(session.duration_minutes))
        setRounds(session.rounds == null ? '' : String(session.rounds))
        setRpe(session.rpe == null ? '' : String(session.rpe))
        setNotes(session.notes ?? '')
        setPerformed({
          eaten_at: session.performed_at,
          tz_name: session.tz_name,
          tz_offset_minutes: session.tz_offset_minutes,
        })
        setExercises(
          session.exercises.map((row) =>
            toDraft(row, nextCatalog, row.exercise_id ? last.get(row.exercise_id) ?? null : null),
          ),
        )
        setPickTemplate(false)
        return
      }
      if (templateParam) {
        const template = nextTemplates.find((row) => row.id === templateParam) ?? (await fetchTemplate(templateParam, user.id))
        if (template) await loadFromTemplate(template, nextCatalog)
      }
    }
    load()
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load workout.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id, isNew, templateParam, user.id])

  const catalogById = useMemo(() => new Map(catalog.map((row) => [row.id, row])), [catalog])

  async function addExercise(exerciseId: string, known?: Exercise) {
    const exercise = known ?? catalogById.get(exerciseId)
    if (!exercise) return
    const lastMap = await fetchLastPerformances(user.id, [exercise.id], isNew ? undefined : id)
    const last = lastMap.get(exercise.id) ?? null
    const setups = await fetchMachineSetups(user.id)
    setExercises((current) => [
      ...current,
      {
        exercise_id: exercise.id,
        name: exercise.name,
        machine_setting: exercise.track_machine_setting ? (setups.get(exercise.id) ?? last?.machine_setting ?? '') : '',
        weight: exercise.track_weight && last?.weight_lb != null ? String(last.weight_lb) : '',
        target_rep_min: null,
        target_rep_max: null,
        notes: '',
        track_weight: exercise.track_weight,
        track_machine_setting: exercise.track_machine_setting,
        track_tut: exercise.track_tut,
        lastLabel: formatLastPerformance(last),
        sets: emptySets(kind === 'circuit' ? 1 : 3).map(() => ({
          reps: '',
          tut: '',
          notes: '',
        })),
      },
    ])
  }

  async function createAndAdd() {
    const trimmed = newExerciseName.trim()
    if (!trimmed) {
      setError('Name the exercise before adding it.')
      return
    }
    setError(null)
    try {
      const created = await createExercise(user.id, {
        name: trimmed,
        track_weight: kind !== 'cardio',
        track_machine_setting: kind === 'strength',
        track_tut: kind === 'strength',
        notes: null,
      })
      setCatalog((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name)))
      setNewExerciseName('')
      await addExercise(created.id, created)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add exercise.')
    }
  }

  function updateExercise(index: number, patch: Partial<DraftExercise>) {
    setExercises((current) => current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)))
  }

  function updateSet(exerciseIndex: number, setIndex: number, patch: Partial<DraftSet>) {
    setExercises((current) =>
      current.map((row, rowIndex) => {
        if (rowIndex !== exerciseIndex) return row
        return {
          ...row,
          sets: row.sets.map((set, currentSet) => (currentSet === setIndex ? { ...set, ...patch } : set)),
        }
      }),
    )
  }

  async function onSave(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const input = {
        template_id: templateId,
        name,
        kind,
        performed_at: performed.eaten_at,
        tz_name: performed.tz_name,
        tz_offset_minutes: performed.tz_offset_minutes,
        duration_minutes: parseOptionalNumber(duration),
        rounds: parseOptionalInt(rounds),
        rpe: clampRpe(parseOptionalInt(rpe)),
        notes: notes.trim() || null,
        exercises: exercises.map((exercise, index) => ({
          exercise_id: exercise.exercise_id,
          name: exercise.name,
          machine_setting: exercise.machine_setting.trim() || null,
          weight_lb: parseOptionalNumber(exercise.weight),
          target_rep_min: exercise.target_rep_min,
          target_rep_max: exercise.target_rep_max,
          notes: exercise.notes.trim() || null,
          sort_order: index,
          sets: exercise.sets.map((set, setIndex) => ({
            set_index: setIndex + 1,
            reps: parseOptionalNumber(set.reps),
            tut_seconds: parseOptionalNumber(set.tut),
            notes: set.notes.trim() || null,
          })),
        })),
      }
      if (isNew) await createSession(user.id, input)
      else if (id) await updateSession(id, user.id, input)
      goBack()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save workout.')
    } finally {
      setSaving(false)
    }
  }

  async function onDelete() {
    if (!id || isNew) return
    setSaving(true)
    try {
      await deleteSession(id, user.id)
      goBack()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete workout.')
      setSaving(false)
    }
  }

  if (pickTemplate) {
    return (
      <div className="page">
        <button type="button" className="text-back" onClick={goBack}>
          Train
        </button>
        <h1>Log a session</h1>
        {loading ? <p className="status">Loading…</p> : null}
        {error ? <p className="error">{error}</p> : null}
        {templates.map((template) => (
          <button
            key={template.id}
            type="button"
            className="card saved-main"
            onClick={() => void loadFromTemplate(template, catalog)}
          >
            <strong>{template.name}</strong>
            <span className="muted">{kindLabel(template.kind)}</span>
          </button>
        ))}
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            setName('Workout')
            setPickTemplate(false)
          }}
        >
          Blank session
        </button>
      </div>
    )
  }

  return (
    <div className="page">
      <button type="button" className="text-back" onClick={goBack}>
        Train
      </button>
      <h1>{isNew ? 'Log session' : 'Edit session'}</h1>
      {loading ? <p className="status">Loading…</p> : null}
      <form className="page" onSubmit={onSave}>
        <section className="card page">
          <label className="field">
            <span>Name</span>
            <input type="text" value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <div className="item-grid">
            <label className="field">
              <span>Minutes</span>
              <input type="number" inputMode="decimal" value={duration} onChange={(event) => setDuration(event.target.value)} />
            </label>
            <label className="field">
              <span>
                Rounds <em>optional</em>
              </span>
              <input type="number" inputMode="numeric" value={rounds} onChange={(event) => setRounds(event.target.value)} />
            </label>
            <label className="field">
              <span>
                RPE <em>1–10</em>
              </span>
              <input type="number" inputMode="numeric" min={1} max={10} value={rpe} onChange={(event) => setRpe(event.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>
              Notes <em>optional</em>
            </span>
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
          </label>
        </section>

        {exercises.map((exercise, index) => {
          const progress = readyToProgress(
            exercise.sets.map((set) => ({ reps: parseOptionalNumber(set.reps) })),
            exercise.target_rep_max,
            exercise.sets.length,
          )
          return (
            <article className="card page" key={`${exercise.exercise_id ?? exercise.name}-${index}`}>
              <label className="field">
                <span>Exercise</span>
                <input
                  type="text"
                  value={exercise.name}
                  onChange={(event) => updateExercise(index, { name: event.target.value })}
                />
              </label>
              {exercise.lastLabel ? <p className="last-session">Last time · {exercise.lastLabel}</p> : null}
              {exercise.target_rep_min != null || exercise.target_rep_max != null ? (
                <p className="muted">
                  Target {exercise.target_rep_min ?? '–'}–{exercise.target_rep_max ?? '–'} reps
                </p>
              ) : null}
              {progress ? <p className="progress-flag">Ready to add 5 lb / next pin</p> : null}
              {exercise.track_machine_setting ? (
                <label className="field">
                  <span>Machine / seat / pad</span>
                  <input
                    type="text"
                    value={exercise.machine_setting}
                    onChange={(event) => updateExercise(index, { machine_setting: event.target.value })}
                  />
                </label>
              ) : null}
              {exercise.track_weight ? (
                <label className="field">
                  <span>Weight (lb)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={exercise.weight}
                    onChange={(event) => updateExercise(index, { weight: event.target.value })}
                  />
                </label>
              ) : null}
              {exercise.sets.map((set, setIndex) => (
                <div className="set-row" key={setIndex}>
                  <span>Set {setIndex + 1}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    placeholder="Reps"
                    value={set.reps}
                    onChange={(event) => updateSet(index, setIndex, { reps: event.target.value })}
                  />
                  {exercise.track_tut ? (
                    <input
                      type="number"
                      inputMode="numeric"
                      placeholder="TUT sec"
                      value={set.tut}
                      onChange={(event) => updateSet(index, setIndex, { tut: event.target.value })}
                    />
                  ) : null}
                </div>
              ))}
              <label className="field">
                <span>
                  Exercise notes <em>optional</em>
                </span>
                <input
                  type="text"
                  value={exercise.notes}
                  onChange={(event) => updateExercise(index, { notes: event.target.value })}
                />
              </label>
              <button
                type="button"
                className="text-back"
                onClick={() => setExercises((current) => current.filter((_, rowIndex) => rowIndex !== index))}
              >
                Remove exercise
              </button>
            </article>
          )
        })}

        {catalog.length ? (
          <label className="field">
            <span>Add exercise</span>
            <select
              defaultValue=""
              onChange={(event) => {
                const value = event.target.value
                event.target.value = ''
                if (value) void addExercise(value)
              }}
            >
              <option value="">Choose from library</option>
              {catalog.map((exercise) => (
                <option key={exercise.id} value={exercise.id}>
                  {exercise.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="field">
          <span>Or create an exercise</span>
          <input
            type="text"
            value={newExerciseName}
            onChange={(event) => setNewExerciseName(event.target.value)}
            placeholder="Lat pulldown"
          />
        </label>
        <button type="button" className="btn-secondary" onClick={() => void createAndAdd()}>
          Create and add
        </button>

        {error ? <p className="error">{error}</p> : null}
        <button className="btn" type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save session'}
        </button>
      </form>
      {!isNew ? (
        <ConfirmDelete label="Delete session" prompt={`Delete “${name}”?`} disabled={saving} onConfirm={() => void onDelete()} />
      ) : null}
    </div>
  )
}
