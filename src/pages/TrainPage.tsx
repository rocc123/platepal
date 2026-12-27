import { useEffect, useMemo, useState } from 'react'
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
  accountabilityStartKey,
  categoryLabel,
  missedPlannedItems,
  outcomeLabel,
  scheduleScore,
  slotOutcome,
  slotsForWeekday,
  startOfTrainingWeek,
  totalsByCategory,
  weekdayIndex,
  weekPlanStatus,
  workoutDayKey,
} from '../lib/workouts'
import type { Activity, ActivityLog, WeeklyPlanSlot } from '../lib/types'

export function TrainPage() {
  const user = useUser()
  const [searchParams, setSearchParams] = useSearchParams()
  const [day, setDay] = useState(() => parseLocalDayKey(searchParams.get('d')) ?? new Date())
  const [activities, setActivities] = useState<Activity[]>([])
  const [slots, setSlots] = useState<WeeklyPlanSlot[]>([])
  const [logs, setLogs] = useState<ActivityLog[]>([])
  const [minutes, setMinutes] = useState<Record<string, string>>({})
  const [extraActivityId, setExtraActivityId] = useState('')
  const [extraMinutes, setExtraMinutes] = useState('')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const weekStart = startOfTrainingWeek(day)
  const weekStartKey = localDayKey(weekStart)
  const dayKey = localDayKey(day)
  const todayKey = localDayKey(new Date())

  function goTo(next: Date) {
    setDay(next)
    if (isSameLocalDay(next, new Date())) setSearchParams({})
    else setSearchParams({ d: localDayKey(next) })
  }

  async function reload() {
    const start = startOfLocalDay(addDays(weekStart, -7))
    const end = startOfNextLocalDay(addDays(weekStart, 6))
    const [nextActivities, nextSlots, nextLogs] = await Promise.all([
      fetchActivities(user.id),
      fetchWeeklyPlan(user.id),
      fetchLogsForRange(user.id, start, end),
    ])
    setActivities(nextActivities)
    setSlots(nextSlots)
    setLogs(nextLogs)
  }

  useEffect(() => {
    const fromUrl = parseLocalDayKey(searchParams.get('d'))
    if (fromUrl && !isSameLocalDay(fromUrl, day)) setDay(fromUrl)
  }, [searchParams, day])

  useEffect(() => {
    let active = true
    setLoading(true)
    reload()
      .then(() => {
        if (active) setError(null)
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load training.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [user.id, weekStartKey])

  const activityById = useMemo(() => new Map(activities.map((row) => [row.id, row])), [activities])
  const startKey = useMemo(() => accountabilityStartKey(activities), [activities])
  const week = useMemo(
    () => weekPlanStatus(slots, logs, weekStart, undefined, todayKey, startKey),
    [slots, logs, weekStart, todayKey, startKey],
  )
  const score = useMemo(() => scheduleScore(week, todayKey), [week, todayKey])
  const daySlots = slotsForWeekday(slots, weekdayIndex(day))
  const dayLogs = logsOnDay(logs, dayKey)
  const plannedIds = new Set(daySlots.map((slot) => slot.activity_id))
  const extraLogs = dayLogs.filter((log) => !plannedIds.has(log.activity_id))
  const weekEndKey = localDayKey(addDays(weekStart, 6))
  const weekLogs = logs.filter((log) => {
    const key = workoutDayKey(log.performed_at, log.tz_name)
    return key >= weekStartKey && key <= weekEndKey
  })
  const weekTotals = totalsByCategory(weekLogs, activities)
  const recentMisses = missedPlannedItems(
    slots,
    logs,
    addDays(new Date(), -6),
    7,
    todayKey,
    undefined,
    startKey,
  )

  function minutesFor(activity: Activity, log: ActivityLog | null): string {
    if (minutes[activity.id] != null) return minutes[activity.id]
    if (log) return String(log.duration_minutes)
    return activity.default_duration_minutes == null ? '' : String(activity.default_duration_minutes)
  }

  async function markDone(activity: Activity, existing: ActivityLog | null, rawMinutes?: string) {
    const duration = parseDurationMinutes(rawMinutes ?? minutesFor(activity, existing))
    if (duration == null) {
      setError('Enter how many minutes.')
      return
    }
    setBusyId(activity.id)
    setError(null)
    try {
      if (existing) {
        await updateLog(existing.id, user.id, { duration_minutes: duration, notes: existing.notes })
      } else {
        const stamp = zoneStamp(defaultWhenForDay(day))
        await createLog(user.id, {
          activity_id: activity.id,
          performed_at: stamp.eaten_at,
          tz_name: stamp.tz_name,
          tz_offset_minutes: stamp.tz_offset_minutes,
          duration_minutes: duration,
          notes: null,
        })
      }
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that activity.')
    } finally {
      setBusyId(null)
    }
  }

  async function undo(log: ActivityLog) {
    setBusyId(log.activity_id)
    setError(null)
    try {
      await deleteLog(log.id, user.id)
      await reload()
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
    await markDone(activity, logForActivity(dayLogs, activity.id), extraMinutes)
    setExtraActivityId('')
    setExtraMinutes('')
  }

  return (
    <div className="page">
      <div className="top">
        <h1>Train</h1>
        <Link className="text-back" to="/train/plan">
          Edit schedule
        </Link>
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

      {!loading && activities.length > 0 ? (
        <section className="card goal-stack">
          <div className="goal-head">
            <span className="goal-label">This week</span>
            <Link className="text-back" to="/train/reports">
              Reports
            </Link>
          </div>
          <p className="lede">
            {score.done} done this week · {recentMisses.length} missed in the last 7 days · {score.remaining} still open
          </p>
        </section>
      ) : null}

      {!loading ? (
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

      {!loading && activities.length === 0 ? (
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

      {!loading && activities.length > 0 ? (
        <>
          {recentMisses.length ? (
            <section className="card page">
              <span className="goal-label missed-label">Missed</span>
              {recentMisses.map((item) => (
                <button
                  key={`${item.dayKey}-${item.activityId}`}
                  type="button"
                  className="miss-row"
                  onClick={() => goTo(item.date)}
                >
                  <strong>{activityById.get(item.activityId)?.name ?? 'Activity'}</strong>
                  <span>{formatDayLabel(item.date)}</span>
                </button>
              ))}
            </section>
          ) : null}

          <section className="card page">
            <div className="goal-head">
              <span className="goal-label">Week schedule</span>
              <Link className="text-back" to="/train/plan">
                Edit schedule
              </Link>
            </div>
            <div className="week-board">
              {week.map((item) => (
                <button
                  key={item.dayKey}
                  type="button"
                  className={`week-board-day${item.dayKey === dayKey ? ' on' : ''}${item.missedCount ? ' missed' : ''}`}
                  onClick={() => goTo(item.date)}
                >
                  <span className="week-board-label">
                    {item.weekdayLabel}
                    {item.slots.length ? ` · ${item.doneCount}/${item.slots.length}` : ''}
                  </span>
                  {item.slots.length === 0 ? (
                    <span className="muted">Rest</span>
                  ) : (
                    item.slots.map((slot) => {
                      const activity = activityById.get(slot.activity_id)
                      const dayLogsForItem = logsOnDay(logs, item.dayKey)
                      const done = isSlotDone(slot, dayLogsForItem)
                      const outcome =
                        startKey && item.dayKey < startKey && !done
                          ? 'upcoming'
                          : slotOutcome(done, item.dayKey, todayKey)
                      return (
                        <span key={slot.id} className={`week-board-item ${outcome}`}>
                          {activity?.name ?? 'Activity'} · {outcomeLabel(outcome)}
                        </span>
                      )
                    })
                  )}
                </button>
              ))}
            </div>
          </section>

          <section className="card page">
            <div className="goal-head">
              <span className="goal-label">Log {formatDayLabel(day)}</span>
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
                  const outcome =
                    startKey && dayKey < startKey && !done ? 'upcoming' : slotOutcome(done, dayKey, todayKey)
                  return (
                    <article className={`check-row${done ? ' done' : ''}${outcome === 'missed' ? ' missed' : ''}`} key={slot.id}>
                      <div>
                        <strong>{activity.name}</strong>
                        <span className={outcome === 'missed' ? 'missed-label' : 'muted'}>
                          {categoryLabel(activity.category)}
                          {done
                            ? ` · Done · ${log?.duration_minutes} min`
                            : outcome === 'missed'
                              ? ' · Missed'
                              : outcome === 'upcoming'
                                ? ' · Upcoming'
                                : ' · Due today'}
                        </span>
                      </div>
                      <label className="check-mins">
                        <span>Min</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          value={minutesFor(activity, log)}
                          onChange={(event) =>
                            setMinutes((current) => ({ ...current, [activity.id]: event.target.value }))
                          }
                        />
                      </label>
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
                      ) : (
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
                    <button type="button" className="btn-secondary" onClick={() => void undo(log)}>
                      Undo
                    </button>
                  </div>
                )
              })}
            </section>
          ) : null}

          <section className="card page">
            <span className="goal-label">Log something else</span>
            <label className="field">
              <span>Activity</span>
              <select value={extraActivityId} onChange={(event) => setExtraActivityId(event.target.value)}>
                <option value="">Choose</option>
                {activities.map((activity) => (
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
                onChange={(event) => {
                  setExtraMinutes(event.target.value)
                  if (extraActivityId) {
                    setMinutes((current) => ({ ...current, [extraActivityId]: event.target.value }))
                  }
                }}
              />
            </label>
            <button type="button" className="btn-secondary" onClick={() => void logExtra()}>
              Log
            </button>
          </section>
        </>
      ) : null}

      {!loading && activities.length > 0 ? (
        <p className="lede">
          Strength {Math.round(weekTotals.strengthMinutes)} min · Aerobic {Math.round(weekTotals.aerobicMinutes)} min
        </p>
      ) : null}

      <div className="train-links">
        <Link to="/train/activities">Activities</Link>
        <Link to="/train/plan">Schedule</Link>
        <Link to="/train/reports">Reports</Link>
      </div>
    </div>
  )
}
