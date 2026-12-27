import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useUser } from '../components/AuthGate'
import { ConfirmDelete } from '../components/ConfirmDelete'
import {
  createExercise,
  createTemplate,
  deleteTemplate,
  fetchExercises,
  fetchTemplate,
  updateTemplate,
} from '../lib/workoutStore'
import { clampSetCount, kindLabel, parseOptionalInt, parseOptionalNumber } from '../lib/workouts'
import type { Exercise, WorkoutKind, WorkoutTemplateExercise } from '../lib/types'

const KINDS: WorkoutKind[] = ['strength', 'circuit', 'cardio']

type DraftRow = {
  exercise_id: string
  set_count: string
  target_rep_min: string
  target_rep_max: string
}

export function TemplateEditorPage() {
  const { id } = useParams()
  const isNew = !id || id === 'new'
  const user = useUser()
  const navigate = useNavigate()
  const [catalog, setCatalog] = useState<Exercise[]>([])
  const [name, setName] = useState('')
  const [kind, setKind] = useState<WorkoutKind>('strength')
  const [notes, setNotes] = useState('')
  const [duration, setDuration] = useState('')
  const [rounds, setRounds] = useState('')
  const [rows, setRows] = useState<DraftRow[]>([])
  const [newExercise, setNewExercise] = useState('')
  const [loading, setLoading] = useState(!isNew)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([fetchExercises(user.id), isNew || !id ? Promise.resolve(null) : fetchTemplate(id, user.id)])
      .then(([exercises, template]) => {
        if (!active) return
        setCatalog(exercises)
        if (!isNew && !template) {
          setError('Template not found.')
          return
        }
        if (template) {
          setName(template.name)
          setKind(template.kind)
          setNotes(template.notes ?? '')
          setDuration(template.default_duration_minutes == null ? '' : String(template.default_duration_minutes))
          setRounds(template.default_rounds == null ? '' : String(template.default_rounds))
          setRows(
            template.exercises.map((row) => ({
              exercise_id: row.exercise_id,
              set_count: String(row.set_count),
              target_rep_min: row.target_rep_min == null ? '' : String(row.target_rep_min),
              target_rep_max: row.target_rep_max == null ? '' : String(row.target_rep_max),
            })),
          )
        }
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load template.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id, isNew, user.id])

  function addExisting(exerciseId: string) {
    if (!exerciseId || rows.some((row) => row.exercise_id === exerciseId)) return
    setRows((current) => [
      ...current,
      {
        exercise_id: exerciseId,
        set_count: kind === 'circuit' ? '1' : '3',
        target_rep_min: kind === 'strength' ? '8' : '',
        target_rep_max: kind === 'strength' ? '12' : '',
      },
    ])
  }

  async function addNamedExercise() {
    const trimmed = newExercise.trim()
    if (!trimmed) return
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
      addExisting(created.id)
      setNewExercise('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add exercise.')
    }
  }

  function move(index: number, delta: number) {
    const next = index + delta
    if (next < 0 || next >= rows.length) return
    setRows((current) => {
      const copy = current.slice()
      const [row] = copy.splice(index, 1)
      copy.splice(next, 0, row!)
      return copy
    })
  }

  async function onSave(event: FormEvent) {
    event.preventDefault()
    const exercises: Array<Omit<WorkoutTemplateExercise, 'id' | 'template_id'>> = rows.map((row, index) => ({
      exercise_id: row.exercise_id,
      sort_order: index,
      set_count: clampSetCount(parseOptionalInt(row.set_count)),
      target_rep_min: parseOptionalInt(row.target_rep_min),
      target_rep_max: parseOptionalInt(row.target_rep_max),
      notes: null,
    }))
    setSaving(true)
    setError(null)
    try {
      const input = {
        name,
        kind,
        notes: notes.trim() || null,
        default_duration_minutes: parseOptionalNumber(duration),
        default_rounds: parseOptionalInt(rounds),
        exercises,
      }
      if (isNew) await createTemplate(user.id, input)
      else if (id) await updateTemplate(id, user.id, input)
      navigate('/train/templates')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save template.')
    } finally {
      setSaving(false)
    }
  }

  async function onDelete() {
    if (!id || isNew) return
    setSaving(true)
    try {
      await deleteTemplate(id, user.id)
      navigate('/train/templates')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete template.')
      setSaving(false)
    }
  }

  const unused = catalog.filter((exercise) => !rows.some((row) => row.exercise_id === exercise.id))

  return (
    <div className="page">
      <div className="review-top">
        <button type="button" className="text-back" onClick={() => navigate('/train/templates')}>
          Templates
        </button>
      </div>
      <h1>{isNew ? 'New template' : 'Edit template'}</h1>
      {loading ? <p className="status">Loading…</p> : null}
      <form className="card page" onSubmit={onSave}>
        <label className="field">
          <span>Name</span>
          <input type="text" value={name} onChange={(event) => setName(event.target.value)} required />
        </label>
        <div className="kind-toggle" role="tablist" aria-label="Template type">
          {KINDS.map((value) => (
            <button
              key={value}
              type="button"
              className={kind === value ? 'btn' : 'btn-secondary'}
              onClick={() => setKind(value)}
            >
              {kindLabel(value)}
            </button>
          ))}
        </div>
        <label className="field">
          <span>
            Notes <em>optional</em>
          </span>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
        </label>
        <div className="item-grid">
          <label className="field">
            <span>
              Default minutes <em>optional</em>
            </span>
            <input type="number" inputMode="decimal" value={duration} onChange={(event) => setDuration(event.target.value)} />
          </label>
          {kind === 'circuit' ? (
            <label className="field">
              <span>
                Default rounds <em>optional</em>
              </span>
              <input type="number" inputMode="numeric" value={rounds} onChange={(event) => setRounds(event.target.value)} />
            </label>
          ) : null}
        </div>

        <div className="editor-items">
            {rows.map((row, index) => {
              const exercise = catalog.find((item) => item.id === row.exercise_id)
              return (
                <article className="item-card" key={`${row.exercise_id}-${index}`}>
                  <strong>{exercise?.name ?? 'Exercise'}</strong>
                  <div className="item-grid">
                    <label className="field">
                      <span>Sets</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={row.set_count}
                        onChange={(event) =>
                          setRows((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, set_count: event.target.value } : item,
                            ),
                          )
                        }
                      />
                    </label>
                    <label className="field">
                      <span>Rep min</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={row.target_rep_min}
                        onChange={(event) =>
                          setRows((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, target_rep_min: event.target.value } : item,
                            ),
                          )
                        }
                      />
                    </label>
                    <label className="field">
                      <span>Rep max</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={row.target_rep_max}
                        onChange={(event) =>
                          setRows((current) =>
                            current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, target_rep_max: event.target.value } : item,
                            ),
                          )
                        }
                      />
                    </label>
                  </div>
                  <div className="item-actions">
                    <button type="button" className="text-back" onClick={() => move(index, -1)}>
                      Up
                    </button>
                    <button type="button" className="text-back" onClick={() => move(index, 1)}>
                      Down
                    </button>
                    <button
                      type="button"
                      className="text-back"
                      onClick={() => setRows((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                    >
                      Remove
                    </button>
                  </div>
                </article>
              )
            })}
            {unused.length ? (
              <label className="field">
                <span>Add from library</span>
                <select
                  defaultValue=""
                  onChange={(event) => {
                    const value = event.target.value
                    event.target.value = ''
                    addExisting(value)
                  }}
                >
                  <option value="">Choose an exercise</option>
                  {unused.map((exercise) => (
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
                value={newExercise}
                onChange={(event) => setNewExercise(event.target.value)}
                placeholder="Lat pulldown"
              />
            </label>
            <button type="button" className="btn-secondary" onClick={() => void addNamedExercise()}>
              Add exercise
            </button>
          </div>
          {kind === 'cardio' ? (
            <p className="status">Cardio sessions can be duration-only. Add exercises if this template needs them.</p>
          ) : null}

        {error ? <p className="error">{error}</p> : null}
        <button className="btn" type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save template'}
        </button>
      </form>
      {!isNew ? (
        <ConfirmDelete label="Delete template" prompt={`Delete “${name}”?`} disabled={saving} onConfirm={() => void onDelete()} />
      ) : null}
    </div>
  )
}
