import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useUser } from '../components/AuthGate'
import {
  addDays,
  formatDayLabel,
  isSameLocalDay,
  localDayKey,
  parseLocalDayKey,
  startOfLocalDay,
  startOfNextLocalDay,
} from '../lib/dates'
import {
  fetchSessionsForRange,
  fetchTemplates,
  fetchWeeklyPlan,
} from '../lib/workoutStore'
import {
  isSlotDone,
  kindLabel,
  sessionsOnDay,
  slotsForWeekday,
  startOfTrainingWeek,
  weekdayIndex,
  weekPlanStatus,
} from '../lib/workouts'
import type { WeeklyPlanSlot, WorkoutSession, WorkoutTemplate } from '../lib/types'

export function TrainPage() {
  const user = useUser()
  const [searchParams, setSearchParams] = useSearchParams()
  const [day, setDay] = useState(() => parseLocalDayKey(searchParams.get('d')) ?? new Date())
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([])
  const [slots, setSlots] = useState<WeeklyPlanSlot[]>([])
  const [sessions, setSessions] = useState<WorkoutSession[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const weekStart = startOfTrainingWeek(day)
  const weekStartKey = localDayKey(weekStart)
  const dayKey = localDayKey(day)
  const viewingToday = isSameLocalDay(day, new Date())

  function goTo(next: Date) {
    setDay(next)
    if (isSameLocalDay(next, new Date())) setSearchParams({})
    else setSearchParams({ d: localDayKey(next) })
  }

  useEffect(() => {
    const fromUrl = parseLocalDayKey(searchParams.get('d'))
    if (fromUrl && !isSameLocalDay(fromUrl, day)) setDay(fromUrl)
  }, [searchParams, day])

  useEffect(() => {
    let active = true
    setLoading(true)
    const start = startOfLocalDay(weekStart)
    const end = startOfNextLocalDay(addDays(weekStart, 6))
    Promise.all([fetchTemplates(user.id), fetchWeeklyPlan(user.id), fetchSessionsForRange(user.id, start, end)])
      .then(([nextTemplates, nextSlots, nextSessions]) => {
        if (!active) return
        setTemplates(nextTemplates)
        setSlots(nextSlots)
        setSessions(nextSessions)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Could not load training.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [user.id, weekStartKey])

  const templateById = useMemo(() => new Map(templates.map((row) => [row.id, row])), [templates])
  const week = useMemo(() => weekPlanStatus(slots, sessions, weekStart), [slots, sessions, weekStart])
  const daySlots = slotsForWeekday(slots, weekdayIndex(day))
  const daySessions = sessionsOnDay(sessions, dayKey)
  const unplanned = daySessions.filter(
    (session) => !daySlots.some((slot) => slot.template_id === session.template_id),
  )

  return (
    <div className="page">
      <div className="date-nav">
        <button type="button" className="icon-btn" onClick={() => goTo(addDays(day, -1))} aria-label="Previous day">
          ‹
        </button>
        <h1>{formatDayLabel(day)}</h1>
        <button type="button" className="icon-btn" onClick={() => goTo(addDays(day, 1))} aria-label="Next day">
          ›
        </button>
      </div>

      {loading ? <p className="status">Loading…</p> : null}
      {error ? <p className="error">{error}</p> : null}

      {!loading ? (
        <section className="card week-strip" aria-label="This week">
          {week.map((item) => {
            const selected = item.dayKey === dayKey
            const complete = item.slots.length > 0 && item.doneCount === item.slots.length
            return (
              <button
                key={item.dayKey}
                type="button"
                className={`week-day${selected ? ' on' : ''}${complete ? ' done' : ''}`}
                onClick={() => goTo(item.date)}
              >
                <span>{item.weekdayLabel}</span>
                <strong>{item.slots.length ? `${item.doneCount}/${item.slots.length}` : '–'}</strong>
              </button>
            )
          })}
        </section>
      ) : null}

      {!loading && templates.length === 0 ? (
        <section className="card page">
          <p className="lede">Build a weekly plan from templates you control. Nothing is locked to a preset routine.</p>
          <Link className="btn linkish" to="/train/templates/new">
            Create a template
          </Link>
          <Link className="btn-secondary linkish" to="/train/templates">
            Templates and starter plan
          </Link>
        </section>
      ) : null}

      {!loading && templates.length > 0 ? (
        <>
          <section className="card page">
            <div className="goal-head">
              <span className="goal-label">Planned</span>
              <Link className="text-back" to="/train/plan">
                Edit week
              </Link>
            </div>
            {daySlots.length === 0 ? (
              <p className="status">Nothing planned for this day. Assign templates on the week screen.</p>
            ) : (
              <div className="meal-list">
                {daySlots.map((slot) => {
                  const template = templateById.get(slot.template_id)
                  const done = isSlotDone(slot, daySessions)
                  const logged = daySessions.find((session) => session.template_id === slot.template_id)
                  return (
                    <article className="plan-row" key={slot.id}>
                      <div>
                        <strong>{template?.name ?? 'Template'}</strong>
                        <span className="muted">
                          {template ? kindLabel(template.kind) : 'Missing template'}
                          {done ? ' · Logged' : ''}
                        </span>
                      </div>
                      {logged ? (
                        <Link className="btn-secondary linkish" to={`/train/sessions/${logged.id}`}>
                          Open
                        </Link>
                      ) : (
                        <Link
                          className="btn linkish"
                          to={`/train/sessions/new?template=${slot.template_id}${viewingToday ? '' : `&d=${dayKey}`}`}
                        >
                          Start
                        </Link>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          {unplanned.length ? (
            <section className="meal-list">
              {unplanned.map((session) => (
                <Link className="card meal-card" key={session.id} to={`/train/sessions/${session.id}`}>
                  <time dateTime={session.performed_at}>{kindLabel(session.kind)}</time>
                  <strong>{session.name}</strong>
                  <span>Logged outside the plan</span>
                </Link>
              ))}
            </section>
          ) : null}

          <Link
            className="btn-secondary linkish"
            to={`/train/sessions/new${viewingToday ? '' : `?d=${dayKey}`}`}
          >
            Log a session
          </Link>
        </>
      ) : null}

      <div className="train-links">
        <Link to="/train/templates">Templates</Link>
        <Link to="/train/exercises">Exercises</Link>
        <Link to="/train/plan">Week plan</Link>
        <Link to="/train/history">Progress</Link>
      </div>
    </div>
  )
}
