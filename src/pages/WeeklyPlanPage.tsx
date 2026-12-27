import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useUser } from '../components/AuthGate'
import { fetchActivities, fetchWeeklyPlan, saveWeeklyPlan } from '../lib/workoutStore'
import { WEEKDAY_LABELS } from '../lib/workouts'
import type { Activity, WeeklyPlanSlot } from '../lib/types'

type DraftSlot = { weekday: number; activity_id: string }

export function WeeklyPlanPage() {
  const user = useUser()
  const [activities, setActivities] = useState<Activity[]>([])
  const [slots, setSlots] = useState<DraftSlot[]>([])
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
        setSlots(nextSlots.map((slot: WeeklyPlanSlot) => ({ weekday: slot.weekday, activity_id: slot.activity_id })))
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
    setSlots((current) => [...current, { weekday, activity_id: activityId }])
    setSaved(false)
  }

  function removeSlot(weekday: number, indexInDay: number) {
    setSlots((current) => {
      let seen = 0
      return current.filter((slot) => {
        if (slot.weekday !== weekday) return true
        const keep = seen !== indexInDay
        seen += 1
        return keep
      })
    })
    setSaved(false)
  }

  async function onSave() {
    setSaving(true)
    setError(null)
    try {
      const counters = new Map<number, number>()
      await saveWeeklyPlan(
        user.id,
        slots.map((slot) => {
          const sort = counters.get(slot.weekday) ?? 0
          counters.set(slot.weekday, sort + 1)
          return { weekday: slot.weekday, activity_id: slot.activity_id, sort_order: sort }
        }),
      )
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the week plan.')
    } finally {
      setSaving(false)
    }
  }

  const activityById = new Map(activities.map((row) => [row.id, row]))

  return (
    <div className="page">
      <div className="top">
        <h1>Schedule</h1>
        <Link className="text-back" to="/train">
          Train
        </Link>
      </div>
      <p className="lede">Set what you owe each day. A planned item that is still open after the day ends counts as missed.</p>
      {loading ? <p className="status">Loading…</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {activities.length === 0 && !loading ? (
        <p className="status">
          Create an activity first. <Link to="/train/activities">Open activities</Link>
        </p>
      ) : null}
      {WEEKDAY_LABELS.map((label, weekday) => {
        const daySlots = slots.filter((slot) => slot.weekday === weekday)
        return (
          <section className="card page" key={label}>
            <strong>{label}</strong>
            {daySlots.length === 0 ? <p className="status">Rest or unplanned.</p> : null}
            {daySlots.map((slot, index) => {
              const activity = activityById.get(slot.activity_id)
              return (
                <div className="plan-row" key={`${weekday}-${index}-${slot.activity_id}`}>
                  <div>
                    <strong>{activity?.name ?? 'Missing activity'}</strong>
                  </div>
                  <button type="button" className="btn-secondary" onClick={() => removeSlot(weekday, index)}>
                    Remove
                  </button>
                </div>
              )
            })}
            {activities.length ? (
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
                  {activities.map((activity) => (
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
      <button type="button" className="btn" disabled={saving || loading} onClick={() => void onSave()}>
        {saving ? 'Saving…' : 'Save schedule'}
      </button>
    </div>
  )
}
