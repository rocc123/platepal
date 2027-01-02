import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useUser } from '../components/AuthGate'
import { FastingChart } from '../components/FastingChart'
import { DAYS_PER_WEEK, average, buildDays, weeklyAverages, type DayPoint, type RangeDays } from '../lib/charts'
import { addDays, formatShortDate, startOfLocalDay, startOfNextLocalDay, weekdayShort } from '../lib/dates'
import { ensureProfile, fetchMealsForRange } from '../lib/supabase'
import type { NutritionTotals } from '../lib/totals'
import type { Meal, Profile } from '../lib/types'

const RANGES: Array<{ days: RangeDays; label: string }> = [
  { days: 7, label: '1 week' },
  { days: 14, label: '2 weeks' },
  { days: 28, label: '4 weeks' },
]

function Chart({
  label,
  unit,
  points,
  goal,
  variant,
  nutrient,
}: {
  label: string
  unit: string
  points: DayPoint[]
  goal?: number
  variant: 'protein' | 'fiber' | 'calories' | 'carbs' | 'fat'
  nutrient: keyof NutritionTotals
}) {
  const valueOf = (point: DayPoint) => point.totals?.[nutrient] ?? null
  const max = Math.max(goal ?? 0, ...points.map((point) => valueOf(point) ?? 0), 1)
  // Past a week the columns are narrower than the numbers, so weekly averages carry them.
  const weeks = points.length > DAYS_PER_WEEK ? weeklyAverages(points, valueOf) : []
  return (
    <section className="card chart-card">
      <div className="goal-head">
        <span className={`goal-label ${variant}`}>{label}</span>
        <span className="muted">{goal != null ? `Goal ${goal}${unit}` : ''}</span>
      </div>
      <div
        className={weeks.length ? 'chart bars-only' : 'chart'}
        style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
      >
        {points.map((point) => {
          const value = valueOf(point)
          const title = `${weekdayShort(point.date)} ${formatShortDate(point.date)}: ${
            value == null ? 'not logged' : `${Math.round(value)}${unit}`
          }`
          return (
            <Link key={point.key} className="chart-col" to={`/?d=${point.key}`} title={title} aria-label={title}>
              <div className={value == null ? 'chart-track unlogged' : 'chart-track'}>
                {goal != null ? <div className="chart-goal-line" style={{ bottom: `${(goal / max) * 100}%` }} /> : null}
                <div className={`chart-fill ${variant}`} style={{ height: `${((value ?? 0) / max) * 100}%` }} />
              </div>
              {weeks.length ? null : (
                <>
                  <span>{weekdayShort(point.date)}</span>
                  <span className="chart-num">{value == null ? '–' : Math.round(value)}</span>
                </>
              )}
            </Link>
          )
        })}
      </div>
      {weeks.length ? (
        <div className="chart-weeks" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }}>
          {weeks.map((week) => (
            <span key={week.start.getTime()}>
              <strong>{week.average == null ? '–' : `${Math.round(week.average)}${unit}`}</strong>
              {formatShortDate(week.start)}–{formatShortDate(week.end)}
            </span>
          ))}
        </div>
      ) : null}
    </section>
  )
}

export function ChartsPage() {
  const user = useUser()
  const [range, setRange] = useState<RangeDays>(7)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [meals, setMeals] = useState<Meal[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const start = startOfLocalDay(addDays(new Date(), -(range - 1)))
    const lookback = addDays(start, -7)
    const end = startOfNextLocalDay(new Date())
    setLoading(true)
    Promise.all([ensureProfile(user), fetchMealsForRange(user.id, lookback, end)])
      .then(([nextProfile, nextMeals]) => {
        if (!active) return
        setProfile(nextProfile)
        setMeals(nextMeals)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Could not load charts.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [user, range])

  const points = useMemo(() => buildDays(range, meals), [range, meals])
  const logged = points.flatMap((point) => point.totals ?? [])
  const proteinHits = profile ? logged.filter((day) => day.protein_g >= profile.protein_goal_g).length : 0
  const fiberHits = profile ? logged.filter((day) => day.fiber_g >= profile.fiber_goal_g).length : 0
  const overnightAvg = average(points.map((point) => point.overnightMinutes))

  return (
    <div className="page">
      <h1>Charts</h1>
      <div className="range-toggle" role="group" aria-label="Date range">
        {RANGES.map(({ days, label }) => (
          <button
            key={days}
            type="button"
            aria-pressed={range === days}
            className={range === days ? 'btn' : 'btn-secondary'}
            onClick={() => setRange(days)}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? <p className="status">Loading…</p> : null}
      {error ? <p className="error">{error}</p> : null}

      {!loading && !error && logged.length === 0 ? (
        <p className="status">No meals logged in this stretch.</p>
      ) : null}

      {profile && !loading && logged.length > 0 ? (
        <>
          <p className="lede">
            {logged.length} day{logged.length === 1 ? '' : 's'} logged · protein goal hit {proteinHits} · fiber goal
            hit {fiberHits}
            {overnightAvg != null ? ` · ${Math.round(overnightAvg / 60)}h average overnight fast` : ''}
          </p>
          <Chart
            label="Protein"
            unit="g"
            points={points}
            goal={profile.protein_goal_g}
            variant="protein"
            nutrient="protein_g"
          />
          <Chart
            label="Fiber"
            unit="g"
            points={points}
            goal={profile.fiber_goal_g}
            variant="fiber"
            nutrient="fiber_g"
          />
          <FastingChart points={points} meals={meals} />
          {profile.calorie_goal ? (
            <Chart
              label="Calories"
              unit=" cal"
              points={points}
              goal={profile.calorie_goal}
              variant="calories"
              nutrient="calories"
            />
          ) : null}
          <Chart
            label="Carbs"
            unit="g"
            points={points}
            variant="carbs"
            nutrient="carbs_g"
          />
          <Chart
            label="Fat"
            unit="g"
            points={points}
            variant="fat"
            nutrient="fat_g"
          />
        </>
      ) : null}
    </div>
  )
}
