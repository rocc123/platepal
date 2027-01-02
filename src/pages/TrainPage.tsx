import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useUser } from '../components/AuthGate'
import {
  addDays,
  defaultWhenForDay,
  formatDayLabel,
  isSameLocalDay,
  localDayKey,
  parseLocalDayKey,
  startOfLocalDay,
  startOfNextLocalDay,
  zoneStamp,
} from '../lib/dates'
import {
  applyStarterPlan,
  createLog,
  deleteLog,
  fetchActivities,
  fetchLogsForRange,
  fetchWeeklyPlan,
  updateLog,
} from '../lib/workoutStore'
import {
  isSlotDone,
  logForActivity,
  logsOnDay,
  parseDurationMinutes,
  categoryLabel,
  formatDoneVsPlanned,
  loggedMinutes,
  plannedMinutes,
  scheduleScore,
  slotOutcome,
  slotsForDay,
  startOfTrainingWeek,
  weekPlanStatus,
  workoutDayKey,
} from '../lib/workouts'
import type { Activity, ActivityLog, WeeklyPlanSlot } from '../lib/types'

export function TrainPage() {
  const user = useUser()
  const [searchParams, setSearchParams] = useSearchParams()
  const [activities, setActivities] = useState<Activity[]>([])
  const [slots, setSlots] = useState<WeeklyPlanSlot[]>([])
  const [logs, setLogs] = useState<ActivityLog[]>([])
  const latestLoad = useRef(0)
  const [minutes, setMinutes] = useState<Record<string, string>>({})
  const [extraActivityId, setExtraActivityId] = useState('')
  /** Null until typed, which means the chosen activity's default. */
  const [extraDraft, setExtraDraft] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)

  // The URL is the only record of the open day, so the Train tab (no ?d=) always lands on today.
  const day = parseLocalDayKey(searchParams.get('d')) ?? new Date()
  const weekStart = startOfTrainingWeek(day)
  const weekStartKey = localDayKey(weekStart)
  const dayKey = localDayKey(day)
  const todayKey = localDayKey(new Date())

  function goTo(next: Date) {
    if (isSameLocalDay(next, new Date())) setSearchParams({})
    else setSearchParams({ d: localDayKey(next) })
  }

  async function reload() {
    const loadId = ++latestLoad.current
    const [nextActivities, nextSlots, nextLogs] = await Promise.all([
      fetchActivities(user.id),
      fetchWeeklyPlan(user.id),
      fetchLogsForRange(user.id, startOfLocalDay(weekStart), startOfNextLocalDay(addDays(weekStart, 6))),
    ])
    // A slower load for a week we already left must not replace this one.
    if (loadId !== latestLoad.current) return
    setActivities(nextActivities)
    setSlots(nextSlots)
    setLogs(nextLogs)
  }

  useEffect(() => {
    let active = true
    setLoading(true)
    setLoadFailed(false)
    setError(null)
    reload()
      .catch((err: unknown) => {
        if (!active) return
        setLoadFailed(true)
        setError(err instanceof Error ? err.message : 'Could not load training.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [user.id, weekStartKey, loadAttempt])

  const ready = !loading && !loadFailed
  const pickable = activities.filter((activity) => activity.archived_at == null)
  const activityById = useMemo(() => new Map(activities.map((row) => [row.id, row])), [activities])
  const week = weekPlanStatus(slots, logs, weekStart, undefined, todayKey)
  const score = scheduleScore(week)
  const daySlots = slotsForDay(slots, dayKey)
  const dayLogs = logsOnDay(logs, dayKey)
  const plannedIds = new Set(daySlots.map((slot) => slot.activity_id))
  // The checklist shows the first session of a planned activity; any others are listed on their own.
  const extraLogs = dayLogs.filter(
    (log) => !plannedIds.has(log.activity_id) || logForActivity(dayLogs, log.activity_id) !== log,
  )
  const weekEndKey = localDayKey(addDays(weekStart, 6))
  const weekLogs = logs.filter((log) => {
    const key = workoutDayKey(log.performed_at, log.tz_name)
    return key >= weekStartKey && key <= weekEndKey
  })
  const weekPlanned = plannedMinutes(
    week.flatMap((item) => item.slots),
    activities,
  )

  const extraDefault = activityById.get(extraActivityId)?.default_duration_minutes
  const extraMinutes = extraDraft ?? (extraDefault == null ? '' : String(extraDefault))

  const draftKey = (activityId: string) => `${dayKey}:${activityId}`

  function sessionMinutes(log: ActivityLog | null, activity: Activity): string {
    const done = log?.duration_minutes ?? 0
    const planned = activity.default_duration_minutes
    return planned == null || planned === done ? `${done} min` : `${done} of ${planned} min`
  }

  function clearDraft(activityId: string) {
    setMinutes(({ [draftKey(activityId)]: _cleared, ...rest }) => rest)
  }

  function minutesFor(activity: Activity, log: ActivityLog | null): string {
    const draft = minutes[draftKey(activity.id)]
    if (draft != null) return draft
    if (log) return String(log.duration_minutes)
    return activity.default_duration_minutes == null ? '' : String(activity.default_duration_minutes)
  }

  // Shown straight from the saved row. A refetch that failed here would leave Done on screen to be tapped twice.
  function putLog(log: ActivityLog) {
    setLogs((current) => [...current.filter((row) => row.id !== log.id), log])
  }

  /** Updates `existing`, or logs a new session when it is null. Resolves true once saved. */
  async function saveSession(
    activity: Activity,
    existing: ActivityLog | null,
    rawMinutes: string,
  ): Promise<boolean> {
    const duration = parseDurationMinutes(rawMinutes)
    if (duration == null) {
      setError('Enter how many minutes.')
      return false
    }
    setBusyId(activity.id)
    setError(null)
    try {
      if (existing) {
        await updateLog(existing.id, user.id, { duration_minutes: duration, notes: existing.notes })
        putLog({ ...existing, duration_minutes: duration })
      } else {
        const stamp = zoneStamp(defaultWhenForDay(day))
        const created = await createLog(user.id, {
          activity_id: activity.id,
          performed_at: stamp.eaten_at,
          tz_name: stamp.tz_name,
          tz_offset_minutes: stamp.tz_offset_minutes,
          duration_minutes: duration,
          notes: null,
        })
        putLog(created)
      }
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that activity.')
      return false
    } finally {
      setBusyId(null)
    }
  }

  async function markDone(activity: Activity, existing: ActivityLog | null) {
    if (await saveSession(activity, existing, minutesFor(activity, existing))) clearDraft(activity.id)
  }

  async function undo(log: ActivityLog) {
    setBusyId(log.activity_id)
    setError(null)
    try {
      await deleteLog(log.id, user.id)
      setLogs((current) => current.filter((row) => row.id !== log.id))
      clearDraft(log.activity_id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not undo that activity.')
    } finally {
      setBusyId(null)
    }
  }

  async function onStarter() {
    setBusyId('starter')
    setError(null)
    try {
      await applyStarterPlan(user.id)
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the starter plan.')
    } finally {
      setBusyId(null)
    }
  }

  async function logExtra() {
    const activity = activityById.get(extraActivityId)
    if (!activity) {
      setError('Choose an activity.')
      return
    }
    if (!(await saveSession(activity, null, extraMinutes))) return
    setExtraActivityId('')
    setExtraDraft(null)
  }

  return (
    <div className="page">
      <div className="top">
        <h1>Train</h1>
      </div>
      <div className="date-nav">
        <button type="button" className="icon-btn" onClick={() => goTo(addDays(day, -1))} aria-label="Previous day">
          ‹
        </button>
        <h2 className="train-day">{formatDayLabel(day)}</h2>
        <button type="button" className="icon-btn" onClick={() => goTo(addDays(day, 1))} aria-label="Next day">
          ›
        </button>
      </div>

      {loading ? <p className="status">Loading…</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {loadFailed && !loading ? (
        <button type="button" className="btn-secondary" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>
          Try again
        </button>
      ) : null}

      {ready && activities.length > 0 ? (
        <section className="card goal-stack">
          <div className="goal-head">
            <span className="goal-label">This week</span>
            <Link className="text-back" to="/train/reports">
              Reports
            </Link>
          </div>
          <p className="lede">
            {formatDoneVsPlanned(loggedMinutes(weekLogs), weekPlanned)} · {score.missed} missed
          </p>
        </section>
      ) : null}

      {ready ? (
        <section className="card week-strip" aria-label="This week">
          {week.map((item) => {
            const selected = item.dayKey === dayKey
            const complete = item.slots.length > 0 && item.doneCount === item.slots.length
            const missed = item.missedCount > 0
            return (
              <button
                key={item.dayKey}
                type="button"
                className={`week-day${selected ? ' on' : ''}${complete ? ' done' : ''}${missed ? ' missed' : ''}`}
                onClick={() => goTo(item.date)}
              >
                <span>{item.weekdayLabel}</span>
                <strong>{item.slots.length ? `${item.doneCount}/${item.slots.length}` : '–'}</strong>
              </button>
            )
          })}
        </section>
      ) : null}

      {ready && activities.length === 0 ? (
        <section className="card page">
          <p className="lede">Check off what you did and how long it took. Add your own activities, or copy a starter list you can edit.</p>
          <button type="button" className="btn" disabled={busyId === 'starter'} onClick={() => void onStarter()}>
            {busyId === 'starter' ? 'Adding…' : 'Add starter plan'}
          </button>
          <Link className="btn-secondary linkish" to="/train/activities/new">
            Create an activity
          </Link>
        </section>
      ) : null}

      {ready && activities.length > 0 ? (
        <>
          <section className="card page">
            <div className="goal-head">
              <span className="goal-label">
                {dayKey > todayKey ? 'Planned' : 'Log'} {formatDayLabel(day)}
              </span>
            </div>
            {daySlots.length === 0 ? (
              <p className="status">Nothing planned for this day. Assign activities on the schedule.</p>
            ) : (
              <div className="check-list">
                {daySlots.map((slot) => {
                  const activity = activityById.get(slot.activity_id)
                  if (!activity) return null
                  const log = logForActivity(dayLogs, activity.id)
                  const done = isSlotDone(slot, dayLogs)
                  const outcome = slotOutcome(done, dayKey, todayKey)
                  return (
                    <article className={`check-row${done ? ' done' : ''}${outcome === 'missed' ? ' missed' : ''}`} key={slot.id}>
                      <div>
                        <strong>{activity.name}</strong>
                        <span className={outcome === 'missed' ? 'missed-label' : 'muted'}>
                          {categoryLabel(activity.category)}
                          {done
                            ? ` · Done · ${sessionMinutes(log, activity)}`
                            : outcome === 'missed'
                              ? ' · Missed'
                              : outcome === 'upcoming'
                                ? ' · Upcoming'
                                : ' · Due today'}
                        </span>
                      </div>
                      {outcome === 'upcoming' ? null : (
                        <label className="check-mins">
                          <span>Min</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            value={minutesFor(activity, log)}
                            onChange={(event) =>
                              setMinutes((current) => ({ ...current, [draftKey(activity.id)]: event.target.value }))
                            }
                          />
                        </label>
                      )}
                      {done && log ? (
                        <div className="check-actions">
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={busyId === activity.id}
                            onClick={() => void markDone(activity, log)}
                          >
                            Update
                          </button>
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={busyId === activity.id}
                            onClick={() => void undo(log)}
                          >
                            Undo
                          </button>
                        </div>
                      ) : outcome === 'upcoming' ? null : (
                        <button
                          type="button"
                          className="btn"
                          disabled={busyId === activity.id}
                          onClick={() => void markDone(activity, null)}
                        >
                          Done
                        </button>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          {extraLogs.length ? (
            <section className="card page">
              <span className="goal-label">Also logged</span>
              {extraLogs.map((log) => {
                const activity = activityById.get(log.activity_id)
                return (
                  <div className="plan-row" key={log.id}>
                    <div>
                      <strong>{activity?.name ?? 'Activity'}</strong>
                      <span className="muted">{log.duration_minutes} min</span>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={busyId === log.activity_id}
                      onClick={() => void undo(log)}
                    >
                      Undo
                    </button>
                  </div>
                )
              })}
            </section>
          ) : null}

          {dayKey > todayKey ? null : (
            <section className="card page">
              <span className="goal-label">Log something else</span>
              <label className="field">
                <span>Activity</span>
                <select value={extraActivityId} onChange={(event) => setExtraActivityId(event.target.value)}>
                  <option value="">Choose</option>
                  {pickable.map((activity) => (
                    <option key={activity.id} value={activity.id}>
                      {activity.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Minutes</span>
                <input
                  type="number"
                  inputMode="decimal"
                  value={extraMinutes}
                  onChange={(event) => setExtraDraft(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="btn-secondary"
                disabled={busyId != null}
                onClick={() => void logExtra()}
              >
                Log
              </button>
            </section>
          )}
        </>
      ) : null}

      <div className="train-links">
        <Link to="/train/activities">Activities</Link>
        <Link to="/train/plan">Schedule</Link>
        <Link to="/train/reports">Reports</Link>
      </div>
    </div>
  )
}
