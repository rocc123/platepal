import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useUser } from '../components/AuthGate'
import { addDays, localDayKey, startOfLocalDay, startOfNextLocalDay, weekdayShort } from '../lib/dates'
import { fetchActivities, fetchLogsForRange, fetchWeeklyPlan } from '../lib/workoutStore'
import { accountabilityStartKey, dailyCategoryMinutes, missedPlannedItems, totalsByCategory } from '../lib/workouts'
import type { Activity, ActivityLog, WeeklyPlanSlot } from '../lib/types'

type RangeDays = 7 | 14 | 30

function CategoryChart({
  label,
  points,
  valueOf,
  variant,
}: {
  label: string
  points: ReturnType<typeof dailyCategoryMinutes>
  valueOf: (point: ReturnType<typeof dailyCategoryMinutes>[number]) => number
  variant: 'protein' | 'fiber'
}) {
  const values = points.map(valueOf)
  const max = Math.max(...values, 1)
  return (
    <section className="card chart-card">
      <div className="goal-head">
        <span className={`goal-label ${variant}`}>{label}</span>
        <span className="muted">min</span>
      </div>
      <div className="chart" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
        {points.map((point, index) => {
          const value = values[index] ?? 0
          const height = Math.min(100, (value / max) * 100)
          return (
            <div className="chart-col" key={point.dayKey} title={`${label} ${Math.round(value)} min`}>
              <div className="chart-track">
                <div className={`chart-fill ${variant}`} style={{ height: `${height}%` }} />
              </div>
              <span>{weekdayShort(point.date)}</span>
              <span className="chart-num">{value ? Math.round(value) : '–'}</span>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function TrainReportsPage() {
  const user = useUser()
  const [range, setRange] = useState<RangeDays>(7)
  const [activities, setActivities] = useState<Activity[]>([])
  const [logs, setLogs] = useState<ActivityLog[]>([])
  const [slots, setSlots] = useState<WeeklyPlanSlot[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const start = startOfLocalDay(addDays(new Date(), -(range - 1)))
    const end = startOfNextLocalDay(new Date())
    setLoading(true)
    Promise.all([fetchActivities(user.id), fetchLogsForRange(user.id, start, end), fetchWeeklyPlan(user.id)])
      .then(([nextActivities, nextLogs, nextSlots]) => {
        if (!active) return
        setActivities(nextActivities)
        setLogs(nextLogs)
        setSlots(nextSlots)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Could not load reports.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [user.id, range])

  const start = startOfLocalDay(addDays(new Date(), -(range - 1)))
  const totals = useMemo(() => totalsByCategory(logs, activities), [logs, activities])
  const points = useMemo(
    () => dailyCategoryMinutes(logs, activities, start, range),
    [logs, activities, start, range],
  )
  const strengthDays = points.filter((point) => point.strengthMinutes > 0).length
  const aerobicDays = points.filter((point) => point.aerobicMinutes > 0).length
  const todayKey = localDayKey(new Date())
  const missed = useMemo(
    () => missedPlannedItems(slots, logs, start, range, todayKey, undefined, accountabilityStartKey(activities)),
    [slots, logs, start, range, todayKey, activities],
  )
  const activityById = useMemo(() => new Map(activities.map((activity) => [activity.id, activity])), [activities])

  return (
    <div className="page">
      <div className="top">
        <h1>Training reports</h1>
        <Link className="text-back" to="/train">
          Train
        </Link>
      </div>
      <div className="range-toggle" role="tablist" aria-label="Date range">
        {([7, 14, 30] as RangeDays[]).map((value) => (
          <button
            key={value}
            type="button"
            className={range === value ? 'btn' : 'btn-secondary'}
            onClick={() => setRange(value)}
          >
            {value}d
          </button>
        ))}
      </div>

      {loading ? <p className="status">Loading…</p> : null}
      {error ? <p className="error">{error}</p> : null}

      {!loading ? (
        <>
          <p className="lede">
            Strength {Math.round(totals.strengthMinutes)} min across {totals.strengthSessions} sessions
            {' · '}
            Aerobic {Math.round(totals.aerobicMinutes)} min across {totals.aerobicSessions} sessions
            {' · '}
            {missed.length} missed
          </p>
          {missed.length ? (
            <section className="card page">
              <span className="goal-label">Missed</span>
              {missed.map((item) => (
                <div className="plan-row" key={`${item.dayKey}-${item.activityId}`}>
                  <div>
                    <strong>{activityById.get(item.activityId)?.name ?? 'Activity'}</strong>
                    <span className="muted">{weekdayShort(item.date)} · {item.dayKey}</span>
                  </div>
                </div>
              ))}
            </section>
          ) : (
            <p className="status">No missed planned workouts in this stretch.</p>
          )}
          <section className="card goal-stack">
            <div className="other-macros other-macros-two">
              <span>
                <em className="goal-label protein">Strength</em>
                <strong>{Math.round(totals.strengthMinutes)}</strong>
                <em>{strengthDays} days</em>
              </span>
              <span>
                <em className="goal-label fiber">Aerobic</em>
                <strong>{Math.round(totals.aerobicMinutes)}</strong>
                <em>{aerobicDays} days</em>
              </span>
            </div>
          </section>
          {logs.length === 0 ? <p className="status">No training logged in this stretch.</p> : null}
          <CategoryChart
            label="Strength"
            points={points}
            variant="protein"
            valueOf={(point) => point.strengthMinutes}
          />
          <CategoryChart
            label="Aerobic"
            points={points}
            variant="fiber"
            valueOf={(point) => point.aerobicMinutes}
          />
        </>
      ) : null}
    </div>
  )
}
