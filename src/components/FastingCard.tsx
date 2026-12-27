import { DateTime } from 'luxon'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { DayRhythmBar } from './DayRhythmBar'
import { formatClockOnDay, formatTime } from '../lib/dates'
import {
  collectRhythmMeals,
  currentFasting,
  fastingDayNumber,
  formatFastDuration,
  isMultiDayFast,
  isUntracked,
  mealEndedAt,
  mealStartedAt,
  overnightFastMinutes,
  splitFastSeconds,
} from '../lib/fasting'
import { getLookups, periodById } from '../lib/lookups'
import type { Meal } from '../lib/types'

type FastingCardProps = {
  viewingToday: boolean
  lastMeal: Meal | null
  previousMeal: Meal | null
  /** First meal after the viewed day. Only loaded for days other than today. */
  nextMeal: Meal | null
  firstMeal: Meal | null
  meals: Meal[]
  dayKey: string
  addHref: string
}

function periodLabel(meal: Meal): string {
  return periodById(meal.meal_period_id, getLookups())?.label ?? 'meal'
}

function FastClock({ totalSeconds, label }: { totalSeconds: number; label: string }) {
  const { hours, minutes, seconds } = splitFastSeconds(totalSeconds)
  return (
    <p className="fast-clock" aria-live="polite" aria-label={label}>
      {hours > 0 ? (
        <span className="fast-unit">
          <strong>{hours}</strong>
          <em>h</em>
        </span>
      ) : null}
      <span className="fast-unit">
        <strong>{hours > 0 ? String(minutes).padStart(2, '0') : minutes}</strong>
        <em>m</em>
      </span>
      <span className="fast-unit">
        <strong>{String(seconds).padStart(2, '0')}</strong>
        <em>s</em>
      </span>
    </p>
  )
}

export function FastingCard({
  viewingToday,
  lastMeal,
  previousMeal,
  nextMeal,
  firstMeal,
  meals,
  dayKey,
  addHref,
}: FastingCardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!viewingToday) return
    const id = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [viewingToday])

  const now = DateTime.fromMillis(nowMs)
  const rhythmMeals = useMemo(
    () => collectRhythmMeals(meals, [previousMeal, lastMeal]),
    [meals, previousMeal, lastMeal],
  )
  const untracked = meals.length === 0 && isUntracked(lastMeal ?? previousMeal, nextMeal, now)
  const fastStartedAt = untracked
    ? null
    : lastMeal
      ? mealEndedAt(lastMeal)
      : previousMeal
        ? mealEndedAt(previousMeal)
        : null
  const bar = (
    <DayRhythmBar
      meals={rhythmMeals}
      dayKey={dayKey}
      now={viewingToday ? now : undefined}
      linkMeals
      untracked={untracked}
      fastStartedAt={fastStartedAt}
    />
  )

  if (viewingToday) {
    const status = currentFasting(lastMeal, now)
    if (status.kind === 'none') {
      return (
        <section className="card last-ate fasting-card fasting-empty">
          <p className="composer-kicker">Fasting</p>
          <p className="last-ate-label">Enter your last meal</p>
          <p className="muted">
            The clock starts when that meal ends. Add what you last ate — even if it was yesterday —
            and we’ll count from there.
          </p>
          <Link className="btn linkish" to={addHref}>
            Add last meal
          </Link>
          {bar}
        </section>
      )
    }

    if (status.kind === 'gap') {
      return (
        <section className="card last-ate fasting-card fasting-empty">
          <p className="composer-kicker">Fasting</p>
          <p className="last-ate-label">Welcome back</p>
          <p className="muted">
            Your last logged meal was {formatClockOnDay(mealStartedAt(status.meal), now)}, so the clock is paused.
            Add what you last ate and we’ll count from there. The days in between won’t count as fasting.
          </p>
          <Link className="btn linkish" to={addHref}>
            Add last meal
          </Link>
          {bar}
        </section>
      )
    }

    const end = mealEndedAt(status.meal)
    if (status.kind === 'eating') {
      const remainingSeconds = Math.max(0, Math.round(end.diff(now, 'seconds').seconds))
      return (
        <section className="card last-ate fasting-card">
          <p className="composer-kicker">Eating</p>
          <FastClock
            totalSeconds={remainingSeconds}
            label={`${formatFastDuration(status.remainingMinutes)} left in this meal`}
          />
          <p className="muted">
            {periodLabel(status.meal)} · fast starts {formatClockOnDay(end, now)}
          </p>
          {bar}
        </section>
      )
    }

    const elapsedSeconds = Math.max(0, Math.round(now.diff(end, 'seconds').seconds))
    const dayNumber = fastingDayNumber(status.elapsedMinutes)
    return (
      <section className="card last-ate fasting-card">
        <p className="composer-kicker">
          {dayNumber >= 2 ? `Fasting · day ${dayNumber}` : 'Fasting'}
        </p>
        <FastClock
          totalSeconds={elapsedSeconds}
          label={`Fasting ${formatFastDuration(status.elapsedMinutes)}`}
        />
        <p className="muted">
          Since {periodLabel(status.meal).toLowerCase()} {formatClockOnDay(end, now)}
        </p>
        {bar}
      </section>
    )
  }

  const overnight = overnightFastMinutes(previousMeal, firstMeal)
  const multiDay = overnight != null && isMultiDayFast(overnight)
  const previousEnd = previousMeal ? mealEndedAt(previousMeal) : null

  if (overnight != null && firstMeal && previousMeal && previousEnd) {
    const until = `until ${periodLabel(firstMeal).toLowerCase()} at ${formatTime(firstMeal.eaten_at, firstMeal.tz_name)}`
    return (
      <section className="card last-ate fasting-card">
        <p className="composer-kicker">{multiDay ? `Fasting · day ${fastingDayNumber(overnight)}` : 'Overnight'}</p>
        <p className="last-ate-label">Fasted {formatFastDuration(overnight)}</p>
        <p className="muted">
          {multiDay
            ? `From ${periodLabel(previousMeal).toLowerCase()} ${formatClockOnDay(previousEnd, mealStartedAt(firstMeal))} ${until}`
            : `Until ${periodLabel(firstMeal).toLowerCase()} at ${formatTime(firstMeal.eaten_at, firstMeal.tz_name)}`}
        </p>
        {bar}
      </section>
    )
  }

  if (untracked) {
    return (
      <section className="card last-ate fasting-card">
        <p className="composer-kicker">Fasting</p>
        <p className="last-ate-label">Not logged</p>
        <p className="muted">No meals were logged around this day, so it doesn’t count as a fast.</p>
        {bar}
      </section>
    )
  }

  if (previousMeal && previousEnd && !firstMeal) {
    const viewedDay = DateTime.fromISO(dayKey, { zone: previousEnd.zoneName || undefined }).set({ hour: 12 })
    return (
      <section className="card last-ate fasting-card">
        <p className="composer-kicker">Fasting</p>
        <p className="last-ate-label">Fasted all day</p>
        <p className="muted">
          Since {periodLabel(previousMeal).toLowerCase()} {formatClockOnDay(previousEnd, viewedDay)}
        </p>
        {bar}
      </section>
    )
  }

  return (
    <section className="card last-ate fasting-card">
      <p className="composer-kicker">Day</p>
      <p className="muted">Eating and fasting for this day.</p>
      {bar}
    </section>
  )
}
