import type { WorkoutKind } from './types.ts'

/** Optional starter data. Copied into the user's library; every row stays editable. */
export type StarterExercise = {
  key: string
  name: string
  track_weight: boolean
  track_machine_setting: boolean
  track_tut: boolean
}

export type StarterTemplateExercise = {
  exerciseKey: string
  set_count: number
  target_rep_min: number | null
  target_rep_max: number | null
}

export type StarterTemplate = {
  key: string
  name: string
  kind: WorkoutKind
  notes: string | null
  default_duration_minutes: number | null
  default_rounds: number | null
  exercises: StarterTemplateExercise[]
}

export type StarterSlot = {
  weekday: number
  templateKey: string
}

export const STARTER_EXERCISES: StarterExercise[] = [
  { key: 'leg_press', name: 'Leg press', track_weight: true, track_machine_setting: true, track_tut: true },
  { key: 'chest_press', name: 'Chest press', track_weight: true, track_machine_setting: true, track_tut: true },
  { key: 'seated_row', name: 'Seated row', track_weight: true, track_machine_setting: true, track_tut: true },
  { key: 'lat_pulldown', name: 'Lat pulldown', track_weight: true, track_machine_setting: true, track_tut: true },
  { key: 'shoulder_press', name: 'Shoulder press', track_weight: true, track_machine_setting: true, track_tut: true },
  { key: 'triceps', name: 'Triceps', track_weight: true, track_machine_setting: true, track_tut: true },
  { key: 'biceps', name: 'Biceps', track_weight: true, track_machine_setting: true, track_tut: true },
  { key: 'abs', name: 'Abs', track_weight: true, track_machine_setting: true, track_tut: true },
  { key: 'kb_swing', name: 'KB swings', track_weight: true, track_machine_setting: false, track_tut: false },
  { key: 'goblet_squat', name: 'Goblet squats', track_weight: true, track_machine_setting: false, track_tut: false },
  { key: 'push_up', name: 'Push-ups', track_weight: false, track_machine_setting: false, track_tut: false },
  { key: 'plank', name: 'Plank', track_weight: false, track_machine_setting: false, track_tut: true },
  { key: 'kb_row', name: 'KB rows', track_weight: true, track_machine_setting: false, track_tut: false },
  { key: 'kb_press', name: 'KB press', track_weight: true, track_machine_setting: false, track_tut: false },
  { key: 'bw_squat', name: 'Bodyweight squats', track_weight: false, track_machine_setting: false, track_tut: false },
  { key: 'dead_bug', name: 'Dead bug / side plank', track_weight: false, track_machine_setting: false, track_tut: true },
]

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    key: 'machine_lift',
    name: 'Machine lift',
    kind: 'strength',
    notes: 'Full body, machines, work sets taken to failure.',
    default_duration_minutes: 40,
    default_rounds: null,
    exercises: [
      { exerciseKey: 'leg_press', set_count: 3, target_rep_min: 8, target_rep_max: 12 },
      { exerciseKey: 'chest_press', set_count: 3, target_rep_min: 8, target_rep_max: 12 },
      { exerciseKey: 'seated_row', set_count: 3, target_rep_min: 8, target_rep_max: 12 },
      { exerciseKey: 'shoulder_press', set_count: 3, target_rep_min: 8, target_rep_max: 12 },
      { exerciseKey: 'triceps', set_count: 3, target_rep_min: 10, target_rep_max: 15 },
      { exerciseKey: 'biceps', set_count: 3, target_rep_min: 10, target_rep_max: 15 },
      { exerciseKey: 'abs', set_count: 3, target_rep_min: 12, target_rep_max: 20 },
    ],
  },
  {
    key: 'circuit_a',
    name: 'Circuit A',
    kind: 'circuit',
    notes: 'Submaximal recovery work. Keep effort around RPE 4–6.',
    default_duration_minutes: 25,
    default_rounds: 3,
    exercises: [
      { exerciseKey: 'kb_swing', set_count: 1, target_rep_min: null, target_rep_max: null },
      { exerciseKey: 'goblet_squat', set_count: 1, target_rep_min: null, target_rep_max: null },
      { exerciseKey: 'push_up', set_count: 1, target_rep_min: null, target_rep_max: null },
      { exerciseKey: 'plank', set_count: 1, target_rep_min: null, target_rep_max: null },
    ],
  },
  {
    key: 'circuit_b',
    name: 'Circuit B',
    kind: 'circuit',
    notes: 'Submaximal recovery work. Keep effort around RPE 4–6.',
    default_duration_minutes: 25,
    default_rounds: 3,
    exercises: [
      { exerciseKey: 'kb_row', set_count: 1, target_rep_min: null, target_rep_max: null },
      { exerciseKey: 'kb_press', set_count: 1, target_rep_min: null, target_rep_max: null },
      { exerciseKey: 'bw_squat', set_count: 1, target_rep_min: null, target_rep_max: null },
      { exerciseKey: 'dead_bug', set_count: 1, target_rep_min: null, target_rep_max: null },
    ],
  },
  {
    key: 'walk',
    name: 'Walk',
    kind: 'cardio',
    notes: 'Easy pace. Typical target 30–60 minutes.',
    default_duration_minutes: 40,
    default_rounds: null,
    exercises: [],
  },
  {
    key: 'jump_rope',
    name: 'Jump rope',
    kind: 'cardio',
    notes: 'Log minutes, rounds, or interval notes.',
    default_duration_minutes: 10,
    default_rounds: null,
    exercises: [],
  },
]

export const STARTER_WEEK: StarterSlot[] = [
  { weekday: 0, templateKey: 'machine_lift' },
  { weekday: 0, templateKey: 'walk' },
  { weekday: 1, templateKey: 'circuit_a' },
  { weekday: 1, templateKey: 'jump_rope' },
  { weekday: 1, templateKey: 'walk' },
  { weekday: 2, templateKey: 'machine_lift' },
  { weekday: 2, templateKey: 'walk' },
  { weekday: 3, templateKey: 'circuit_b' },
  { weekday: 3, templateKey: 'walk' },
  { weekday: 4, templateKey: 'machine_lift' },
  { weekday: 4, templateKey: 'walk' },
  { weekday: 5, templateKey: 'circuit_a' },
  { weekday: 5, templateKey: 'jump_rope' },
  { weekday: 5, templateKey: 'walk' },
  { weekday: 6, templateKey: 'circuit_b' },
  { weekday: 6, templateKey: 'walk' },
]
