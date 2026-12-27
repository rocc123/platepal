import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DateTime } from 'luxon'
import {
  isSlotDone,
  parseDurationMinutes,
  missedPlannedItems,
  scheduleScore,
  slotOutcome,
  startOfTrainingWeek,
  totalsByCategory,
  weekdayIndex,
  weekPlanStatus,
} from './workouts.ts'
import type { Activity, ActivityLog, WeeklyPlanSlot } from './types.ts'

const zone = 'America/Chicago'

function utcIso(local: string): string {
  const iso = DateTime.fromISO(local, { zone }).toUTC().toISO()
  if (!iso) throw new Error(`Could not convert ${local}`)
  return iso
}

describe('training week', () => {
  it('starts on Sunday', () => {
    const wednesday = DateTime.fromISO('2026-12-23T15:00', { zone }).toJSDate()
    const start = startOfTrainingWeek(wednesday, zone)
    assert.equal(DateTime.fromJSDate(start).setZone(zone).toFormat('yyyy-LL-dd'), '2026-12-20')
    assert.equal(weekdayIndex(start, zone), 0)
  })
})

describe('parseDurationMinutes', () => {
  it('accepts a positive duration', () => {
    assert.equal(parseDurationMinutes('40'), 40)
  })

  it('rejects empty or zero', () => {
    assert.equal(parseDurationMinutes(''), null)
    assert.equal(parseDurationMinutes('0'), null)
  })
})

describe('weekPlanStatus', () => {
  it('marks a planned activity done when that activity was logged', () => {
    const weekStart = DateTime.fromISO('2026-12-20', { zone }).toJSDate()
    const slots: WeeklyPlanSlot[] = [
      { id: 'p1', user_id: 'u1', weekday: 0, activity_id: 'lift', sort_order: 0 },
      { id: 'p2', user_id: 'u1', weekday: 0, activity_id: 'walk', sort_order: 1 },
    ]
    const logs: ActivityLog[] = [
      {
        id: 'l1',
        user_id: 'u1',
        activity_id: 'lift',
        performed_at: utcIso('2026-12-20T09:00'),
        tz_name: zone,
        tz_offset_minutes: -360,
        duration_minutes: 40,
        notes: null,
        created_at: utcIso('2026-12-20T09:40'),
      },
    ]
    const week = weekPlanStatus(slots, logs, weekStart, zone, '2026-12-21')
    assert.equal(week[0]?.doneCount, 1)
    assert.equal(week[0]?.slots.length, 2)
    assert.equal(week[0]?.missedCount, 1)
    assert.equal(isSlotDone(slots[0]!, logs), true)
    assert.equal(isSlotDone(slots[1]!, logs), false)
    assert.deepEqual(scheduleScore(week, '2026-12-21'), {
      planned: 2,
      done: 1,
      missed: 1,
      remaining: 0,
    })
  })
})

describe('slotOutcome', () => {
  it('marks an unfinished past plan as missed', () => {
    assert.equal(slotOutcome(false, '2026-12-20', '2026-12-21'), 'missed')
    assert.equal(slotOutcome(false, '2026-12-21', '2026-12-21'), 'due')
    assert.equal(slotOutcome(true, '2026-12-20', '2026-12-21'), 'done')
  })
})

describe('missedPlannedItems', () => {
  it('lists planned activities that were not logged before today', () => {
    const slots: WeeklyPlanSlot[] = [
      { id: 'p1', user_id: 'u1', weekday: 0, activity_id: 'walk', sort_order: 0 },
    ]
    const missed = missedPlannedItems(
      slots,
      [],
      DateTime.fromISO('2026-12-20', { zone }).toJSDate(),
      2,
      '2026-12-21',
      zone,
      '2026-12-20',
    )
    assert.equal(missed.length, 1)
    assert.equal(missed[0]?.activityId, 'walk')
    assert.equal(missed[0]?.dayKey, '2026-12-20')
  })
})

describe('totalsByCategory', () => {
  it('splits logged minutes into strength and aerobic', () => {
    const activities: Activity[] = [
      {
        id: 'lift',
        user_id: 'u1',
        name: 'Lift weights',
        category: 'strength',
        default_duration_minutes: 40,
        created_at: utcIso('2026-12-01T00:00'),
      },
      {
        id: 'walk',
        user_id: 'u1',
        name: 'Walk',
        category: 'aerobic',
        default_duration_minutes: 40,
        created_at: utcIso('2026-12-01T00:00'),
      },
    ]
    const logs: ActivityLog[] = [
      {
        id: 'l1',
        user_id: 'u1',
        activity_id: 'lift',
        performed_at: utcIso('2026-12-20T09:00'),
        tz_name: zone,
        tz_offset_minutes: -360,
        duration_minutes: 42,
        notes: null,
        created_at: utcIso('2026-12-20T09:42'),
      },
      {
        id: 'l2',
        user_id: 'u1',
        activity_id: 'walk',
        performed_at: utcIso('2026-12-20T18:00'),
        tz_name: zone,
        tz_offset_minutes: -360,
        duration_minutes: 35,
        notes: null,
        created_at: utcIso('2026-12-20T18:35'),
      },
    ]
    assert.deepEqual(totalsByCategory(logs, activities), {
      strengthMinutes: 42,
      aerobicMinutes: 35,
      strengthSessions: 1,
      aerobicSessions: 1,
    })
  })
})
