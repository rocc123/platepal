import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { localDayKey, parseLocalDayKey, startOfLocalDay, startOfNextLocalDay } from '../lib/dates'
import { fetchActivities, fetchLogsForRange, fetchWeeklyPlan } from '../lib/workoutStore'
import { formatDoneVsPlanned, loggedMinutes, logsOnDay, plannedMinutes, slotsForDay } from '../lib/workouts'

/** Loads on its own, so a training problem never hides the day's meals. */
export function ExerciseLine({ userId, dayKey }: { userId: string; dayKey: string }) {
  const [result, setResult] = useState<{ dayKey: string; text: string } | null>(null)

  useEffect(() => {
    let active = true
    const day = parseLocalDayKey(dayKey) ?? new Date()
    Promise.all([
      fetchActivities(userId),
      fetchWeeklyPlan(userId),
      fetchLogsForRange(userId, startOfLocalDay(day), startOfNextLocalDay(day)),
    ])
      .then(([activities, slots, logs]) =>
        formatDoneVsPlanned(
          loggedMinutes(logsOnDay(logs, dayKey)),
          plannedMinutes(slotsForDay(slots, dayKey), activities),
        ),
      )
      .catch(() => 'Could not load')
      .then((text) => {
        if (active) setResult({ dayKey, text })
      })
    return () => {
      active = false
    }
  }, [userId, dayKey])

  const isToday = dayKey === localDayKey(new Date())
  return (
    <Link className="card exercise-line" to={isToday ? '/train' : `/train?d=${dayKey}`}>
      <span className="goal-label">Exercise</span>
      <span>{result?.dayKey === dayKey ? result.text : '…'}</span>
    </Link>
  )
}
