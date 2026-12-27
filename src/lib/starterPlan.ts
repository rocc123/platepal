/** Optional starter data. Copied into the user's activities; every row stays editable. */
import type { ActivityCategory } from './types.ts'

export type StarterActivity = {
  key: string
  name: string
  category: ActivityCategory
  default_duration_minutes: number
}

export type StarterSlot = {
  weekday: number
  activityKey: string
}

export const STARTER_ACTIVITIES: StarterActivity[] = [
  { key: 'lift', name: 'Lift weights', category: 'strength', default_duration_minutes: 40 },
  { key: 'recovery', name: 'Recovery circuit', category: 'strength', default_duration_minutes: 25 },
  { key: 'jump_rope', name: 'Jump rope', category: 'aerobic', default_duration_minutes: 10 },
  { key: 'walk', name: 'Walk', category: 'aerobic', default_duration_minutes: 40 },
]

export const STARTER_WEEK: StarterSlot[] = [
  { weekday: 0, activityKey: 'lift' },
  { weekday: 0, activityKey: 'walk' },
  { weekday: 1, activityKey: 'recovery' },
  { weekday: 1, activityKey: 'jump_rope' },
  { weekday: 1, activityKey: 'walk' },
  { weekday: 2, activityKey: 'lift' },
  { weekday: 2, activityKey: 'walk' },
  { weekday: 3, activityKey: 'recovery' },
  { weekday: 3, activityKey: 'walk' },
  { weekday: 4, activityKey: 'lift' },
  { weekday: 4, activityKey: 'walk' },
  { weekday: 5, activityKey: 'recovery' },
  { weekday: 5, activityKey: 'jump_rope' },
  { weekday: 5, activityKey: 'walk' },
  { weekday: 6, activityKey: 'recovery' },
  { weekday: 6, activityKey: 'walk' },
]
