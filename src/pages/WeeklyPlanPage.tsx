import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useUser } from '../components/AuthGate'
import { fetchTemplates, fetchWeeklyPlan, saveWeeklyPlan } from '../lib/workoutStore'
import { WEEKDAY_LABELS, kindLabel } from '../lib/workouts'
import type { WeeklyPlanSlot, WorkoutTemplate } from '../lib/types'

type DraftSlot = { weekday: number; template_id: string }

export function WeeklyPlanPage() {
  const user = useUser()
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([])
  const [slots, setSlots] = useState<DraftSlot[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([fetchTemplates(user.id), fetchWeeklyPlan(user.id)])
      .then(([nextTemplates, nextSlots]) => {
        if (!active) return
        setTemplates(nextTemplates)
        setSlots(nextSlots.map((slot: WeeklyPlanSlot) => ({ weekday: slot.weekday, template_id: slot.template_id })))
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

  function addSlot(weekday: number, templateId: string) {
    if (!templateId) return
    setSlots((current) => [...current, { weekday, template_id: templateId }])
    setSaved(false)
  }

  function removeSlot(weekday: number, indexInDay: number) {
    setSlots((current) => {
      const daySlots = current.filter((slot) => slot.weekday === weekday)
      const target = daySlots[indexInDay]
      if (!target) return current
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
          return { weekday: slot.weekday, template_id: slot.template_id, sort_order: sort }
        }),
      )
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the week plan.')
    } finally {
      setSaving(false)
    }
  }

  const templateById = new Map(templates.map((row) => [row.id, row]))

  return (
    <div className="page">
      <div className="top">
        <h1>Week plan</h1>
        <Link className="text-back" to="/train">
          Train
        </Link>
      </div>
      <p className="lede">Assign any template to any day. Change this whenever the routine changes.</p>
      {loading ? <p className="status">Loading…</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {templates.length === 0 && !loading ? (
        <p className="status">
          Create a template first. <Link to="/train/templates">Open templates</Link>
        </p>
      ) : null}
      {WEEKDAY_LABELS.map((label, weekday) => {
        const daySlots = slots.filter((slot) => slot.weekday === weekday)
        return (
          <section className="card page" key={label}>
            <strong>{label}</strong>
            {daySlots.length === 0 ? <p className="status">Rest or unplanned.</p> : null}
            {daySlots.map((slot, index) => {
              const template = templateById.get(slot.template_id)
              return (
                <div className="plan-row" key={`${weekday}-${index}-${slot.template_id}`}>
                  <div>
                    <strong>{template?.name ?? 'Missing template'}</strong>
                    <span className="muted">{template ? kindLabel(template.kind) : ''}</span>
                  </div>
                  <button type="button" className="btn-secondary" onClick={() => removeSlot(weekday, index)}>
                    Remove
                  </button>
                </div>
              )
            })}
            {templates.length ? (
              <label className="field">
                <span>Add template</span>
                <select
                  defaultValue=""
                  onChange={(event) => {
                    const value = event.target.value
                    event.target.value = ''
                    addSlot(weekday, value)
                  }}
                >
                  <option value="">Choose</option>
                  {templates.map((template) => (
                    <option key={template.id} value={template.id}>
                      {template.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </section>
        )
      })}
      {saved ? <p className="status">Week plan saved.</p> : null}
      <button type="button" className="btn" disabled={saving || loading} onClick={() => void onSave()}>
        {saving ? 'Saving…' : 'Save week plan'}
      </button>
    </div>
  )
}
