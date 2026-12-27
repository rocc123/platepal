import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useUser } from '../components/AuthGate'
import { formatDayLabel, fromUtc } from '../lib/dates'
import { fetchExerciseHistory, fetchExercises } from '../lib/workoutStore'
import { historyFromRows, trimNumber } from '../lib/workouts'
import type { Exercise } from '../lib/types'

export function HistoryPage() {
  const { exerciseId } = useParams()
  const user = useUser()
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [points, setPoints] = useState<ReturnType<typeof historyFromRows>>([])

  useEffect(() => {
    let active = true
    setLoading(true)
    const work = exerciseId
      ? Promise.all([fetchExercises(user.id), fetchExerciseHistory(user.id, exerciseId)]).then(([rows, history]) => {
          if (!active) return
          setExercises(rows)
          setPoints(historyFromRows(history))
        })
      : fetchExercises(user.id).then((rows) => {
          if (active) setExercises(rows)
        })
    work
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load progress.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [exerciseId, user.id])

  const exercise = exercises.find((row) => row.id === exerciseId)
  const maxWeight = useMemo(() => Math.max(1, ...points.map((point) => point.weightLb ?? 0)), [points])

  if (!exerciseId) {
    return (
      <div className="page">
        <div className="top">
          <h1>Progress</h1>
          <Link className="text-back" to="/train">
            Train
          </Link>
        </div>
        <p className="lede">Open an exercise to see weight and reps over time.</p>
        {loading ? <p className="status">Loading…</p> : null}
        {error ? <p className="error">{error}</p> : null}
        {!loading && exercises.length === 0 ? <p className="status">Add exercises to start a history.</p> : null}
        <div className="meal-list">
          {exercises.map((row) => (
            <Link className="card saved-main" key={row.id} to={`/train/history/${row.id}`}>
              <strong>{row.name}</strong>
              <span className="muted">Weight and reps</span>
            </Link>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <Link className="text-back" to="/train/history">
        Progress
      </Link>
      <h1>{exercise?.name ?? 'Exercise'}</h1>
      {loading ? <p className="status">Loading…</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {!loading && points.length === 0 ? <p className="status">No logged sets for this exercise yet.</p> : null}
      {points.length ? (
        <section className="card chart-card">
          <div className="goal-head">
            <span className="goal-label">Weight</span>
            <span className="muted">lb</span>
          </div>
          <div
            className="chart history-chart"
            style={{ gridTemplateColumns: `repeat(${Math.max(points.length, 7)}, minmax(0, 1fr))` }}
          >
            {points.map((point) => {
              const height = point.weightLb == null ? 0 : Math.min(100, (point.weightLb / maxWeight) * 100)
              return (
                <div className="chart-col" key={point.sessionId}>
                  <div className="chart-track">
                    <div className="chart-fill protein" style={{ height: `${height}%` }} />
                  </div>
                  <span>{fromUtc(point.performedAt, point.tzName).toFormat('LLL d')}</span>
                  <span className="chart-num">{point.weightLb == null ? '–' : trimNumber(point.weightLb)}</span>
                </div>
              )
            })}
          </div>
        </section>
      ) : null}
      <div className="meal-list">
        {points
          .slice()
          .reverse()
          .map((point) => (
            <article className="card" key={point.sessionId}>
              <strong>{formatDayLabel(fromUtc(point.performedAt, point.tzName).toJSDate())}</strong>
              <p className="muted">
                {point.weightLb == null ? 'No weight' : `${trimNumber(point.weightLb)} lb`}
                {' · '}
                {point.reps.map((rep) => (rep == null ? '–' : String(rep))).join(' / ')}
              </p>
              {point.machineSetting ? <p className="muted">{point.machineSetting}</p> : null}
            </article>
          ))}
      </div>
    </div>
  )
}
