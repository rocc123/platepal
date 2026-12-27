import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useUser } from '../components/AuthGate'
import { ConfirmDelete } from '../components/ConfirmDelete'
import {
  createExercise,
  deleteExercise,
  fetchExercises,
  updateExercise,
} from '../lib/workoutStore'
import type { Exercise } from '../lib/types'

export function ExercisesPage() {
  const user = useUser()
  const navigate = useNavigate()
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    fetchExercises(user.id)
      .then((rows) => {
        if (active) setExercises(rows)
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load exercises.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [user.id])

  return (
    <div className="page">
      <div className="top">
        <h1>Exercises</h1>
        <Link className="text-back" to="/train">
          Train
        </Link>
      </div>
      <p className="lede">Your library. Tracking flags decide which fields show up while logging.</p>
      {loading ? <p className="status">Loading…</p> : null}
      {error ? <p className="error">{error}</p> : null}
      <Link className="btn linkish" to="/train/exercises/new">
        New exercise
      </Link>
      {!loading && exercises.length === 0 ? <p className="status">No exercises yet.</p> : null}
      <div className="meal-list">
        {exercises.map((exercise) => (
          <button
            key={exercise.id}
            type="button"
            className="card saved-main"
            onClick={() => navigate(`/train/exercises/${exercise.id}`)}
          >
            <strong>{exercise.name}</strong>
            <span className="muted">
              {[
                exercise.track_weight ? 'Weight' : null,
                exercise.track_machine_setting ? 'Machine setup' : null,
                exercise.track_tut ? 'Time under tension' : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'Reps only'}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function ExerciseEditorPage() {
  const { id } = useParams()
  const isNew = !id || id === 'new'
  const user = useUser()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [trackWeight, setTrackWeight] = useState(true)
  const [trackSetup, setTrackSetup] = useState(false)
  const [trackTut, setTrackTut] = useState(false)
  const [notes, setNotes] = useState('')
  const [loading, setLoading] = useState(!isNew)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isNew) return
    let active = true
    fetchExercises(user.id)
      .then((rows) => {
        if (!active) return
        const found = rows.find((row) => row.id === id)
        if (!found) {
          setError('Exercise not found.')
          return
        }
        setName(found.name)
        setTrackWeight(found.track_weight)
        setTrackSetup(found.track_machine_setting)
        setTrackTut(found.track_tut)
        setNotes(found.notes ?? '')
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load exercise.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id, isNew, user.id])

  async function onSave(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    const input = {
      name,
      track_weight: trackWeight,
      track_machine_setting: trackSetup,
      track_tut: trackTut,
      notes: notes.trim() || null,
    }
    try {
      if (isNew) await createExercise(user.id, input)
      else if (id) await updateExercise(id, user.id, input)
      navigate('/train/exercises')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save exercise.')
    } finally {
      setSaving(false)
    }
  }

  async function onDelete() {
    if (!id || isNew) return
    setSaving(true)
    try {
      await deleteExercise(id, user.id)
      navigate('/train/exercises')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete exercise.')
      setSaving(false)
    }
  }

  return (
    <div className="page">
      <button type="button" className="text-back" onClick={() => navigate('/train/exercises')}>
        Exercises
      </button>
      <h1>{isNew ? 'New exercise' : 'Edit exercise'}</h1>
      {loading ? <p className="status">Loading…</p> : null}
      <form className="card page" onSubmit={onSave}>
        <label className="field">
          <span>Name</span>
          <input type="text" value={name} onChange={(event) => setName(event.target.value)} required />
        </label>
        <label className="check">
          <input type="checkbox" checked={trackWeight} onChange={(event) => setTrackWeight(event.target.checked)} />
          Track weight
        </label>
        <label className="check">
          <input type="checkbox" checked={trackSetup} onChange={(event) => setTrackSetup(event.target.checked)} />
          Track machine / seat / pad setting
        </label>
        <label className="check">
          <input type="checkbox" checked={trackTut} onChange={(event) => setTrackTut(event.target.checked)} />
          Track time under tension
        </label>
        <label className="field">
          <span>
            Notes <em>optional</em>
          </span>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
        </label>
        {error ? <p className="error">{error}</p> : null}
        <button className="btn" type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save exercise'}
        </button>
      </form>
      {!isNew ? (
        <>
          <Link className="btn-secondary linkish" to={`/train/history/${id}`}>
            View progress
          </Link>
          <ConfirmDelete label="Delete exercise" prompt={`Delete “${name}”?`} disabled={saving} onConfirm={() => void onDelete()} />
        </>
      ) : null}
    </div>
  )
}
