import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DateTime } from 'luxon'
import { average, buildDays, weeklyAverages } from './charts.ts'
import type { Meal } from './types.ts'

const now = DateTime.local(2026, 11, 20, 21).toJSDate()

function meal(day: number, hour: number, protein: number): Meal {
  const when = DateTime.local(2026, 11, day, hour)
  return {
    id: `${day}-${hour}`,
    user_id: 'u1',
    eaten_at: when.toUTC().toISO() ?? '',
    duration_minutes: 0,
    name: 'Meal',
    note: null,
    source_id: 4,
    meal_period_id: 1,
    tz_name: when.zoneName ?? 'UTC',
    tz_offset_minutes: when.offset,
    calories: 0,
    protein_g: protein,
    fiber_g: 0,
    carbs_g: 0,
    fat_g: 0,
    confidence: null,
  }
}

/** Breakfast at 8 and dinner at 19, so every real night is 13 hours. */
const daysEaten = (...days: number[]) => days.flatMap((day) => [meal(day, 8, 40), meal(day, 19, 60)])

describe('charts', () => {
  it('tells an unlogged day apart from a day of 0 g', () => {
    const points = buildDays(7, [...daysEaten(18), meal(19, 12, 0)], now)
    assert.deepEqual(
      points.map((point) => point.totals?.protein_g ?? null),
      [null, null, null, null, 100, 0, null],
    )
  })

  it('averages real nights only when a day went unlogged', () => {
    const points = buildDays(7, daysEaten(14, 15, 17, 18, 19, 20), now)
    assert.equal(average(points.map((point) => point.overnightMinutes)), 13 * 60)
  })

  it('leaves unlogged days out of weekly averages', () => {
    const points = buildDays(14, daysEaten(15, 20), now)
    const weeks = weeklyAverages(points, (point) => point.totals?.protein_g ?? null)
    assert.deepEqual(
      weeks.map((week) => week.average),
      [null, 100],
    )
  })
})
