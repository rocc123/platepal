import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useUser } from '../components/AuthGate'
import { fetchActivities, fetchWeeklyPlan, saveWeeklyPlan } from '../lib/workoutStore'
import { addableActivities, WEEKDAY_LABELS } from '../lib/workouts'
import type { Activity, WeeklyPlanSlot } from '../lib/types'

type DraftSlot = Pick<WeeklyPlanSlot, 'id' | 'weekday' | 'activity_id' | 'sort_order'>

export function WeeklyPlanPage() {
  const user = useUser()
  const [activities, setActivities] = useState<Activity[]>([])
  const [slots, setSlots] = useState<DraftSlot[]>([])
  /** What is stored. Null until it loads, so a failed load can never be saved over the real schedule. */
  const [storedSlots, setStoredSlots] = useState<DraftSlot[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([fetchActivities(user.id), fetchWeeklyPlan(user.id)])
      .then(([nextActivities, nextSlots]) => {
        if (!active) return
        setActivities(nextActivities)
        const current = nextSlots.filter((slot) => slot.ends_on == null)
        setSlots(current)
        setStoredSlots(current)
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load the week plan.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [user.id])

  function addSlot(weekday: number, activityId: string) {
    if (!activityId) return
    setSlots((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        weekday,
        activity_id: activityId,
        sort_order: Math.max(-1, ...current.map((slot) => slot.sort_order)) + 1,
      },
    ])
    setSaved(false)
  }

  function removeSlot(id: string) {
    setSlots((current) => current.filter((slot) => slot.id !== id))
    setSaved(false)
  }

  async function onSave() {
    if (!storedSlots) return
    setSaving(true)
    setError(null)
    try {
      const draftIds = new Set(slots.map((slot) => slot.id))
      const storedIds = new Set(storedSlots.map((slot) => slot.id))
      await saveWeeklyPlan(user.id, {
        removedIds: storedSlots.filter((slot) => !draftIds.has(slot.id)).map((slot) => slot.id),
        added: slots
          .filter((slot) => !storedIds.has(slot.id))
          .map(({ id, weekday, activity_id, sort_order }) => ({ id, weekday, activity_id, sort_order })),
      })
      setStoredSlots(slots)
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the week plan.')
    } finally {
      setSaving(false)
    }
  }

  const pickable = activities.filter((activity) => activity.archived_at == null)
  const activityById = new Map(activities.map((row) => [row.id, row]))

  return (
    <div className="page">
      <div className="top">
        <h1>Schedule</h1>
        <Link className="text-back" to="/train">
          Train
        </Link>
      </div>
      <p className="lede">Set what you owe each day. A planned item that is still open after the day ends counts as missed. Changes apply from today.</p>
      {loading ? <p className="status">Loading…</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {storedSlots && pickable.length === 0 ? (
        <p className="status">
          Create an activity first. <Link to="/train/activities">Open activities</Link>
        </p>
      ) : null}
      {storedSlots && WEEKDAY_LABELS.map((label, weekday) => {
        const daySlots = slots.filter((slot) => slot.weekday === weekday)
        const addable = addableActivities(activities, slots, weekday)
        return (
          <section className="card page" key={label}>
            <strong>{label}</strong>
            {daySlots.length === 0 ? <p className="status">Rest or unplanned.</p> : null}
            {daySlots.map((slot) => {
              const activity = activityById.get(slot.activity_id)
              return (
                <div className="plan-row" key={slot.id}>
                  <div>
                    <strong>{activity?.name ?? 'Missing activity'}</strong>
                  </div>
                  <button type="button" className="btn-secondary" onClick={() => removeSlot(slot.id)}>
                    Remove
                  </button>
                </div>
              )
            })}
            {addable.length ? (
              <label className="field">
                <span>Add activity</span>
                <select
                  defaultValue=""
                  onChange={(event) => {
                    const value = event.target.value
                    event.target.value = ''
                    addSlot(weekday, value)
                  }}
                >
                  <option value="">Choose</option>
                  {addable.map((activity) => (
                    <option key={activity.id} value={activity.id}>
                      {activity.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </section>
        )
      })}
      {saved ? <p className="status">Schedule saved.</p> : null}
      <button type="button" className="btn" disabled={saving || !storedSlots} onClick={() => void onSave()}>
        {saving ? 'Saving…' : 'Save schedule'}
      </button>
    </div>
  )
}
