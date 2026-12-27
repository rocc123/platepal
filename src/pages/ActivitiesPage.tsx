import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useUser } from '../components/AuthGate'
import { ConfirmDelete } from '../components/ConfirmDelete'
import { archiveActivity, createActivity, fetchActivities, restoreActivity, updateActivity } from '../lib/workoutStore'
import { ACTIVITY_CATEGORIES, categoryLabel, parseDurationMinutes } from '../lib/workouts'
import type { Activity, ActivityCategory } from '../lib/types'

export function ActivitiesPage() {
  const user = useUser()
  const navigate = useNavigate()
  const [activities, setActivities] = useState<Activity[]>([])
  const [restoringId, setRestoringId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    fetchActivities(user.id)
      .then((rows) => {
        if (active) setActivities(rows)
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load activities.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [user.id])

  async function onRestore(id: string) {
    setRestoringId(id)
    setError(null)
    try {
      await restoreActivity(id, user.id)
      setActivities((current) => current.map((row) => (row.id === id ? { ...row, archived_at: null } : row)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore activity.')
    } finally {
      setRestoringId(null)
    }
  }

  const current = activities.filter((activity) => activity.archived_at == null)
  const archived = activities.filter((activity) => activity.archived_at != null)

  return (
    <div className="page">
      <div className="top">
        <h1>Activities</h1>
        <Link className="text-back" to="/train">
          Train
        </Link>
      </div>
      <p className="lede">Checklist items. Tag each one Strength or Aerobic so reports can split the time.</p>
      {loading ? <p className="status">Loading…</p> : null}
      {error ? <p className="error">{error}</p> : null}
      <Link className="btn linkish" to="/train/activities/new">
        New activity
      </Link>
      {!loading && !error && current.length === 0 ? <p className="status">No activities yet.</p> : null}
      <div className="meal-list">
        {current.map((activity) => (
          <button
            key={activity.id}
            type="button"
            className="card saved-main"
            onClick={() => navigate(`/train/activities/${activity.id}`)}
          >
            <strong>{activity.name}</strong>
            <span className="muted">
              {categoryLabel(activity.category)}
              {activity.default_duration_minutes == null
                ? ''
                : ` · ${activity.default_duration_minutes} min default`}
            </span>
          </button>
        ))}
      </div>
      {archived.length ? (
        <section className="card page">
          <span className="goal-label">Archived</span>
          {archived.map((activity) => (
            <div className="plan-row" key={activity.id}>
              <strong>{activity.name}</strong>
              <button
                type="button"
                className="btn-secondary"
                disabled={restoringId === activity.id}
                onClick={() => void onRestore(activity.id)}
              >
                Restore
              </button>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  )
}

export function ActivityEditorPage() {
  const { id } = useParams()
  const isNew = !id || id === 'new'
  const user = useUser()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [category, setCategory] = useState<ActivityCategory>('strength')
  const [duration, setDuration] = useState('')
  const [loading, setLoading] = useState(!isNew)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isNew) return
    let active = true
    fetchActivities(user.id)
      .then((rows) => {
        if (!active) return
        const found = rows.find((row) => row.id === id)
        if (!found) {
          setError('Activity not found.')
          return
        }
        setName(found.name)
        setCategory(found.category)
        setDuration(found.default_duration_minutes == null ? '' : String(found.default_duration_minutes))
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load activity.')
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
    const defaultDuration = duration.trim() === '' ? null : parseDurationMinutes(duration)
    if (duration.trim() !== '' && defaultDuration == null) {
      setError('Default length must be a number of minutes greater than 0.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const input = { name, category, default_duration_minutes: defaultDuration }
      if (isNew) await createActivity(user.id, input)
      else if (id) await updateActivity(id, user.id, input)
      navigate('/train/activities')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save activity.')
    } finally {
      setSaving(false)
    }
  }

  async function onArchive() {
    if (!id || isNew) return
    setSaving(true)
    try {
      await archiveActivity(id, user.id)
      navigate('/train/activities')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not archive activity.')
      setSaving(false)
    }
  }

  return (
    <div className="page">
      <button type="button" className="text-back" onClick={() => navigate('/train/activities')}>
        Activities
      </button>
      <h1>{isNew ? 'New activity' : 'Edit activity'}</h1>
      {loading ? <p className="status">Loading…</p> : null}
      <form className="card page" onSubmit={onSave}>
        <label className="field">
          <span>Name</span>
          <input type="text" value={name} onChange={(event) => setName(event.target.value)} required />
        </label>
        <div className="category-toggle" role="tablist" aria-label="Activity category">
          {ACTIVITY_CATEGORIES.map((value) => (
            <button
              key={value}
              type="button"
              className={category === value ? 'btn' : 'btn-secondary'}
              onClick={() => setCategory(value)}
            >
              {categoryLabel(value)}
            </button>
          ))}
        </div>
        <label className="field">
          <span>
            Default minutes <em>optional</em>
          </span>
          <input
            type="number"
            inputMode="decimal"
            value={duration}
            onChange={(event) => setDuration(event.target.value)}
          />
        </label>
        {error ? <p className="error">{error}</p> : null}
        <button className="btn" type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save activity'}
        </button>
      </form>
      {!isNew ? (
        <ConfirmDelete
          label="Archive activity"
          prompt={`Archive “${name}”?`}
          note="It comes off your schedule from today. Past sessions stay in your reports."
          confirmLabel="Yes, archive"
          disabled={saving}
          onConfirm={() => void onArchive()}
        />
      ) : null}
    </div>
  )
}
