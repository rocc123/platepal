import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DateTime } from 'luxon'
import {
  addableActivities,
  applyPlanChange,
  formatDoneVsPlanned,
  isSlotDone,
  parseDurationMinutes,
  plannedMinutes,
  missedPlannedItems,
  scheduleScore,
  slotOutcome,
  slotsForDay,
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
      { id: 'p1', user_id: 'u1', weekday: 0, activity_id: 'lift', sort_order: 0, starts_on: '2026-12-01', ends_on: null },
      { id: 'p2', user_id: 'u1', weekday: 0, activity_id: 'walk', sort_order: 1, starts_on: '2026-12-01', ends_on: null },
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
    assert.deepEqual(scheduleScore(week), {
      planned: 2,
      done: 1,
      missed: 1,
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
      { id: 'p1', user_id: 'u1', weekday: 0, activity_id: 'walk', sort_order: 0, starts_on: '2026-12-01', ends_on: null },
    ]
    const missed = missedPlannedItems(
      slots,
      [],
      DateTime.fromISO('2026-12-20', { zone }).toJSDate(),
      2,
      '2026-12-21',
      zone,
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
        archived_at: null,
      },
      {
        id: 'walk',
        user_id: 'u1',
        name: 'Walk',
        category: 'aerobic',
        default_duration_minutes: 40,
        created_at: utcIso('2026-12-01T00:00'),
        archived_at: null,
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

describe('schedule history', () => {
  // 2026-12-21 and 2026-12-28 are Mondays.
  const walk: WeeklyPlanSlot = {
    id: 'walk-mon',
    user_id: 'u1',
    weekday: 1,
    activity_id: 'walk',
    sort_order: 0,
    starts_on: '2026-12-01',
    ends_on: null,
  }
  const swim = { id: 'swim-mon', weekday: 1, activity_id: 'swim', sort_order: 1 }
  const ids = (slots: WeeklyPlanSlot[], dayKey: string) => slotsForDay(slots, dayKey).map((slot) => slot.activity_id)

  it('does not count a new activity as missed before it was planned', () => {
    const slots = applyPlanChange([walk], 'u1', { removedIds: [], added: [swim] }, '2026-12-28')
    const start = DateTime.fromISO('2026-12-15', { zone }).toJSDate()
    const missed = missedPlannedItems(slots, [], start, 15, '2026-12-29', zone)
    assert.deepEqual(
      missed.map((item) => `${item.dayKey} ${item.activityId}`),
      ['2026-12-21 walk', '2026-12-28 walk', '2026-12-28 swim'],
    )
  })

  it('keeps a removed slot on the days before it was removed', () => {
    const slots = applyPlanChange([walk], 'u1', { removedIds: ['walk-mon'], added: [] }, '2026-12-28')
    assert.deepEqual(ids(slots, '2026-12-21'), ['walk'])
    assert.deepEqual(ids(slots, '2026-12-28'), [])
  })

  it('drops a slot that was added and removed on the same day', () => {
    const added = applyPlanChange([], 'u1', { removedIds: [], added: [swim] }, '2026-12-28')
    assert.deepEqual(applyPlanChange(added, 'u1', { removedIds: ['swim-mon'], added: [] }, '2026-12-28'), [])
  })

  it('adds a slot once when a save is retried', () => {
    const change = { removedIds: [], added: [swim] }
    const once = applyPlanChange([walk], 'u1', change, '2026-12-28')
    assert.deepEqual(applyPlanChange(once, 'u1', change, '2026-12-28'), once)
  })

  it('leaves another user’s slots alone', () => {
    assert.deepEqual(applyPlanChange([walk], 'u2', { removedIds: ['walk-mon'], added: [] }, '2026-12-28'), [walk])
  })
})

describe('done against planned', () => {
  const activity = (id: string, minutes: number | null, archivedAt: string | null = null): Activity => ({
    id,
    user_id: 'u1',
    name: id,
    category: 'aerobic',
    default_duration_minutes: minutes,
    created_at: '2026-12-01T00:00:00Z',
    archived_at: archivedAt,
  })
  const slot = (activityId: string, weekday = 1): WeeklyPlanSlot => ({
    id: `${activityId}-${weekday}`,
    user_id: 'u1',
    weekday,
    activity_id: activityId,
    sort_order: 0,
    starts_on: '2026-12-01',
    ends_on: null,
  })

  it('adds up default lengths, including archived activities, and skips those without one', () => {
    const activities = [activity('walk', 40), activity('rope', 10, '2026-12-20T00:00:00Z'), activity('stretch', null)]
    assert.equal(plannedMinutes([slot('walk'), slot('walk', 2), slot('rope'), slot('stretch')], activities), 90)
  })

  it('shows a short session as short of the plan', () => {
    assert.equal(formatDoneVsPlanned(1, 40), '1 of 40 min planned')
    assert.equal(formatDoneVsPlanned(25, 0), '25 min logged')
    assert.equal(formatDoneVsPlanned(0, 0), 'Nothing logged')
  })

  it('offers an activity once per weekday and never when archived', () => {
    const activities = [activity('walk', 40), activity('rope', 10), activity('old', 10, '2026-12-20T00:00:00Z')]
    const offered = (weekday: number) => addableActivities(activities, [slot('walk')], weekday).map((row) => row.id)
    assert.deepEqual(offered(1), ['rope'])
    assert.deepEqual(offered(2), ['walk', 'rope'])
  })
})
