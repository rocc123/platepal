import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { MealEditor } from '../components/MealEditor'
import { useUser } from '../components/AuthGate'
import { dateTimeFromInputs, dayPath, fromUtc, inferPeriodFromWhen, localDateInput, localTimeInput, zoneStamp } from '../lib/dates'
import { DEFAULT_MEAL_DURATION_MINUTES, parseDurationMinutes } from '../lib/fasting'
import { getLookups, periodById } from '../lib/lookups'
import { mealNameFromItems } from '../lib/mealNames'
import { defaultSavedMealName } from '../lib/savedMeals'
import { createSavedMeal, deleteMeal, fetchMealWithItems, loadLookups, saveMeal } from '../lib/supabase'
import { sumItems } from '../lib/totals'
import type { Meal, MealItem } from '../lib/types'

export function EditMealPage() {
  const { id } = useParams()
  const user = useUser()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const backTo = dayPath(searchParams.get('d'))
  const [meal, setMeal] = useState<Meal | null>(null)
  const [note, setNote] = useState('')
  const [mealName, setMealName] = useState('')
  const [mealNameTouched, setMealNameTouched] = useState(false)
  const [items, setItems] = useState<MealItem[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lookups, setLookupsState] = useState(getLookups)
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [durationMinutes, setDurationMinutes] = useState(DEFAULT_MEAL_DURATION_MINUTES)
  const [periodId, setPeriodId] = useState(0)
  const [periodTouched, setPeriodTouched] = useState(false)
  const [saveAsSavedMeal, setSaveAsSavedMeal] = useState(false)
  const [savedMealName, setSavedMealName] = useState('')
  const [savedMealNameTouched, setSavedMealNameTouched] = useState(false)

  useEffect(() => {
    if (!id) return
    let active = true
    fetchMealWithItems(id, user.id)
      .then((row) => {
        if (!active) return
        if (!row) {
          setError('Meal not found.')
          return
        }
        setMeal(row.meal)
        setMealName(row.meal.name ?? '')
        setMealNameTouched(Boolean(row.meal.name?.trim()))
        setNote(row.meal.note ?? '')
        setItems(row.items)
        const when = fromUtc(row.meal.eaten_at, row.meal.tz_name)
        setDate(localDateInput(when))
        setTime(localTimeInput(when))
        setDurationMinutes(parseDurationMinutes(row.meal.duration_minutes))
        setPeriodId(row.meal.meal_period_id)
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Could not load meal.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id, user.id])

  useEffect(() => {
    loadLookups().then(setLookupsState)
  }, [])

  const suggestedSavedName = defaultSavedMealName(items, note, periodById(periodId, lookups)?.label)
  const resolvedSavedName = savedMealNameTouched ? savedMealName : suggestedSavedName
  const suggestedMealName = mealNameFromItems(items, {
    note,
    fallback: periodById(periodId, lookups)?.label,
  })
  const resolvedMealName = mealNameTouched ? mealName : suggestedMealName

  async function onSave() {
    if (!meal) return
    const named = items.filter((item) => item.name.trim())
    if (!named.length) {
      setError('Add at least one food.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const totals = sumItems(named)
      const stamp = zoneStamp(dateTimeFromInputs(date, time))
      await saveMeal(meal.id, user.id, {
        name: resolvedMealName.trim() || suggestedMealName,
        note: note.trim() || null,
        source_id: meal.source_id,
        meal_period_id: periodId,
        duration_minutes: parseDurationMinutes(durationMinutes),
        confidence: meal.confidence,
        items: named,
        ...stamp,
        ...totals,
      })
      if (saveAsSavedMeal) {
        await createSavedMeal(user.id, {
          name: resolvedSavedName.trim() || suggestedSavedName,
          note: note.trim() || null,
          items: named,
          ...totals,
        })
      }
      navigate(backTo, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save meal.')
      setSaving(false)
    }
  }

  async function onDelete() {
    if (!meal) return
    setSaving(true)
    setError(null)
    try {
      await deleteMeal(meal.id, user.id)
      navigate(backTo, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete meal.')
      setSaving(false)
    }
  }

  if (loading) {
    return <p className="status">Loading…</p>
  }

  if (!meal) {
    return (
      <div className="page">
        <p className="error">{error ?? 'Meal not found.'}</p>
        <button type="button" className="btn-secondary" onClick={() => navigate(backTo)}>
          Back
        </button>
      </div>
    )
  }

  return (
    <div className="page">
      <h1>Edit meal</h1>
      <MealEditor
        name={resolvedMealName}
        note={note}
        items={items}
        date={date}
        time={time}
        durationMinutes={durationMinutes}
        periodId={periodId}
        lookups={lookups}
        confidence={meal.confidence}
        assumptions=""
        saveAsSavedMeal={saveAsSavedMeal}
        showSavedMealCheckbox
        savedMealName={resolvedSavedName}
        saving={saving}
        error={error}
        onNameChange={(next) => {
          setMealNameTouched(true)
          setMealName(next)
        }}
        onNoteChange={setNote}
        onItemsChange={setItems}
        onDateChange={(next) => {
          setDate(next)
          if (!periodTouched) {
            try {
              setPeriodId(inferPeriodFromWhen(dateTimeFromInputs(next, time)))
            } catch {
              /* keep */
            }
          }
        }}
        onTimeChange={(next) => {
          setTime(next)
          if (!periodTouched) {
            try {
              setPeriodId(inferPeriodFromWhen(dateTimeFromInputs(date, next)))
            } catch {
              /* keep */
            }
          }
        }}
        onDurationChange={setDurationMinutes}
        onPeriodChange={(next) => {
          setPeriodId(next)
          setPeriodTouched(true)
        }}
        onSaveAsSavedMealChange={setSaveAsSavedMeal}
        onSavedMealNameChange={(next) => {
          setSavedMealNameTouched(true)
          setSavedMealName(next)
        }}
        onSave={onSave}
        onCancel={() => navigate(backTo)}
        onDelete={onDelete}
      />
    </div>
  )
}
