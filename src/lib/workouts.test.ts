import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DateTime } from 'luxon'
import {
  emptySets,
  formatLastPerformance,
  isSlotDone,
  readyToProgress,
  sessionDraftFromTemplate,
  startOfTrainingWeek,
  weekdayIndex,
  weekPlanStatus,
} from './workouts.ts'
import type { Exercise, LastPerformance, WeeklyPlanSlot, WorkoutSession, WorkoutTemplate } from './types.ts'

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

describe('readyToProgress', () => {
  it('flags when every working set hits the top of the range', () => {
    assert.equal(
      readyToProgress(
        [
          { reps: 12 },
          { reps: 12 },
          { reps: 12 },
        ],
        12,
        3,
      ),
      true,
    )
  })

  it('does not flag a short set', () => {
    assert.equal(readyToProgress([{ reps: 12 }, { reps: 11 }, { reps: 12 }], 12, 3), false)
  })
})

describe('formatLastPerformance', () => {
  it('shows last weight and reps', () => {
    const last: LastPerformance = {
      session_id: 's1',
      performed_at: utcIso('2026-12-20T10:00'),
      weight_lb: 180,
      machine_setting: 'Seat 4',
      sets: [
        { set_index: 1, reps: 12, tut_seconds: 40, notes: null },
        { set_index: 2, reps: 11, tut_seconds: null, notes: null },
        { set_index: 3, reps: 10, tut_seconds: null, notes: null },
      ],
    }
    assert.equal(formatLastPerformance(last), '180 lb · 12 / 11 / 10')
  })
})

describe('weekPlanStatus', () => {
  it('marks a planned template done when that template was logged', () => {
    const weekStart = DateTime.fromISO('2026-12-20', { zone }).toJSDate()
    const slots: WeeklyPlanSlot[] = [
      { id: 'p1', user_id: 'u1', weekday: 0, template_id: 'lift', sort_order: 0 },
      { id: 'p2', user_id: 'u1', weekday: 0, template_id: 'walk', sort_order: 1 },
    ]
    const sessions: WorkoutSession[] = [
      {
        id: 's1',
        user_id: 'u1',
        template_id: 'lift',
        name: 'Machine lift',
        kind: 'strength',
        performed_at: utcIso('2026-12-20T09:00'),
        tz_name: zone,
        tz_offset_minutes: -360,
        duration_minutes: 40,
        rounds: null,
        rpe: null,
        notes: null,
        created_at: utcIso('2026-12-20T09:40'),
      },
    ]
    const week = weekPlanStatus(slots, sessions, weekStart, zone)
    assert.equal(week[0]?.doneCount, 1)
    assert.equal(week[0]?.slots.length, 2)
    assert.equal(isSlotDone(slots[0]!, sessions), true)
    assert.equal(isSlotDone(slots[1]!, sessions), false)
  })
})

describe('sessionDraftFromTemplate', () => {
  it('carries last weight and machine setting into a new session', () => {
    const catalog: Exercise[] = [
      {
        id: 'leg',
        user_id: 'u1',
        name: 'Leg press',
        track_weight: true,
        track_machine_setting: true,
        track_tut: true,
        notes: null,
        created_at: utcIso('2026-12-01T00:00'),
      },
    ]
    const template: WorkoutTemplate = {
      id: 't1',
      user_id: 'u1',
      name: 'Machine lift',
      kind: 'strength',
      notes: null,
      default_duration_minutes: 40,
      default_rounds: null,
      created_at: utcIso('2026-12-01T00:00'),
      updated_at: utcIso('2026-12-01T00:00'),
      exercises: [
        {
          exercise_id: 'leg',
          sort_order: 0,
          set_count: 3,
          target_rep_min: 8,
          target_rep_max: 12,
          notes: null,
        },
      ],
    }
    const last = new Map<string, LastPerformance>([
      [
        'leg',
        {
          session_id: 's1',
          performed_at: utcIso('2026-12-20T09:00'),
          weight_lb: 200,
          machine_setting: 'Seat 3 · back pad 2',
          sets: emptySets(3),
        },
      ],
    ])
    const draft = sessionDraftFromTemplate(template, catalog, last, new Map([['leg', 'Seat 3 · back pad 2']]))
    assert.equal(draft[0]?.weight_lb, 200)
    assert.equal(draft[0]?.machine_setting, 'Seat 3 · back pad 2')
    assert.equal(draft[0]?.sets.length, 3)
    assert.equal(draft[0]?.sets[0]?.reps, null)
  })
})
