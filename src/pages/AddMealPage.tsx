import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { BarcodePicker } from '../components/BarcodePicker'
import { FoodSearch } from '../components/FoodSearch'
import { MealEditor } from '../components/MealEditor'
import { MethodRow, type Helper } from '../components/MethodRow'
import { PhotoPicker } from '../components/PhotoPicker'
import { PreviousFoodPicker } from '../components/PreviousFoodPicker'
import { usePreviousFoods } from '../components/usePreviousFoods'
import { SavedMealPicker } from '../components/SavedMealPicker'
import { useUser } from '../components/AuthGate'
import { analyzeMeal, resizeImageToJpeg } from '../lib/analyze'
import {
  dateTimeFromInputs,
  dayPath,
  defaultWhenForDay,
  inferPeriodFromWhen,
  localDateInput,
  localTimeInput,
  parseLocalDayKey,
  zoneStamp,
} from '../lib/dates'
import { DEFAULT_MEAL_DURATION_MINUTES, parseDurationMinutes } from '../lib/fasting'
import { getLookups, periodById, sourceIdByCode } from '../lib/lookups'
import { appendMealItems, blankMealItem } from '../lib/mealItems'
import { mealNameFromItems } from '../lib/mealNames'
import { defaultSavedMealName, itemsFromSavedMeal } from '../lib/savedMeals'
import { portionAssumption } from '../lib/foods'
import { previousFoodAssumption } from '../lib/previousFoods'
import { createSavedMeal, fetchSavedMeals, loadLookups, saveMeal } from '../lib/supabase'
import { sumItems } from '../lib/totals'
import type { MealItem, SavedMeal } from '../lib/types'

type Step = 'capture' | 'review'

export function AddMealPage() {
  const user = useUser()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const day = parseLocalDayKey(searchParams.get('d')) ?? new Date()
  const dayKey = searchParams.get('d')
  function goBack(replace = false) {
    navigate(dayPath(dayKey), { replace })
  }
  const initialWhen = defaultWhenForDay(day)
  const [lookups, setLookupsState] = useState(getLookups)
  const [step, setStep] = useState<Step>('capture')
  const [helper, setHelper] = useState<Helper>('photo')
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [mealName, setMealName] = useState('')
  const [mealNameTouched, setMealNameTouched] = useState(false)
  const [analyzeTitle, setAnalyzeTitle] = useState('')
  const [items, setItems] = useState<MealItem[] | null>(null)
  const [date, setDate] = useState(() => localDateInput(initialWhen))
  const [time, setTime] = useState(() => localTimeInput(initialWhen))
  const [durationMinutes, setDurationMinutes] = useState(DEFAULT_MEAL_DURATION_MINUTES)
  const [periodId, setPeriodId] = useState(() => inferPeriodFromWhen(initialWhen))
  const [periodTouched, setPeriodTouched] = useState(false)
  const [confidence, setConfidence] = useState<number | null>(null)
  const [assumptions, setAssumptions] = useState('')
  const [sourceId, setSourceId] = useState(() => sourceIdByCode('manual'))
  const [saveAsSavedMeal, setSaveAsSavedMeal] = useState(false)
  const [savedMealName, setSavedMealName] = useState('')
  const [savedMealNameTouched, setSavedMealNameTouched] = useState(false)
  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>([])
  const previousFoods = usePreviousFoods(user.id)
  /** Kept across tries, so saving again after a failure does not log the meal twice. */
  const mealId = useRef<string | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canAnalyze = Boolean(note.trim() || file)
  const namedCount = items?.filter((item) => item.name.trim()).length ?? 0
  const periodLabel = periodById(periodId, lookups)?.label
  const suggestedMealName = mealNameFromItems(items ?? [], {
    title: analyzeTitle,
    note,
    fallback: periodLabel,
  })
  const resolvedMealName = mealNameTouched ? mealName : suggestedMealName
  const suggestedSavedName = defaultSavedMealName(items ?? [], note, periodLabel)
  const resolvedSavedName = savedMealNameTouched ? savedMealName : suggestedSavedName

  useEffect(() => {
    loadLookups().then(setLookupsState)
  }, [])

  useEffect(() => {
    let active = true
    fetchSavedMeals(user.id)
      .then((rows) => {
        if (!active) return
        setSavedMeals(rows)
      })
      .catch(() => {
        if (active) setSavedMeals([])
      })
    return () => {
      active = false
    }
  }, [user.id])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  function applyFirstEstimate(patch: {
    items: MealItem[]
    note?: string
    name?: string
    title?: string
    confidence?: number | null
    assumptions?: string
    sourceCode?: 'photo' | 'text' | 'saved' | 'manual'
  }) {
    const addingToExisting = Boolean(items?.some((item) => item.name.trim()))
    if (!addingToExisting) {
      if (patch.note != null) setNote(patch.note)
      if (patch.title != null) setAnalyzeTitle(patch.title)
      if (patch.name != null) {
        setMealName(patch.name)
        setMealNameTouched(true)
      }
      if (patch.confidence !== undefined) setConfidence(patch.confidence)
      if (patch.assumptions != null) setAssumptions(patch.assumptions)
      if (patch.sourceCode) setSourceId(sourceIdByCode(patch.sourceCode))
    }
    setItems((current) => appendMealItems(current, patch.items))
    setStep('review')
    setError(null)
  }

  function pickFile(next: File) {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setFile(next)
    setPreviewUrl(URL.createObjectURL(next))
    setHelper('photo')
  }

  function clearFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setFile(null)
    setPreviewUrl(null)
  }

  function syncPeriod(nextDate: string, nextTime: string) {
    if (periodTouched) return
    try {
      setPeriodId(inferPeriodFromWhen(dateTimeFromInputs(nextDate, nextTime)))
    } catch {
      // keep current period until the inputs are valid
    }
  }

  function applySavedMeal(saved: SavedMeal) {
    applyFirstEstimate({
      items: itemsFromSavedMeal(saved),
      note: note.trim() || saved.note || undefined,
      name: saved.name,
      confidence: null,
      assumptions: `From saved meal “${saved.name}”. Edit anything before you log it.`,
      sourceCode: 'saved',
    })
    if (!items?.some((item) => item.name.trim())) setSaveAsSavedMeal(false)
  }

  function applyPreviousFood(item: MealItem) {
    applyFirstEstimate({
      items: [item],
      confidence: null,
      assumptions: previousFoodAssumption(item.name),
      sourceCode: 'manual',
    })
  }

  async function onAnalyze() {
    if (!canAnalyze) return
    setAnalyzing(true)
    setError(null)
    try {
      let imageBase64: string | undefined
      if (file) {
        const resized = await resizeImageToJpeg(file)
        imageBase64 = resized.base64
      }
      const result = await analyzeMeal({
        note: note.trim() || undefined,
        imageBase64,
        mimeType: imageBase64 ? 'image/jpeg' : undefined,
      })
      applyFirstEstimate({
        items: result.items.length ? result.items : [blankMealItem()],
        title: result.title?.trim() || undefined,
        confidence: result.confidence,
        assumptions: result.assumptions,
        sourceCode: file ? 'photo' : 'text',
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analyze failed.')
    } finally {
      setAnalyzing(false)
    }
  }

  function onManual() {
    if (items) {
      setStep('review')
      setError(null)
      return
    }
    applyFirstEstimate({
      items: [note.trim() ? { ...blankMealItem(), name: note.trim() } : blankMealItem()],
      confidence: null,
      assumptions: '',
      sourceCode: 'manual',
    })
  }

  async function onSave() {
    if (!items) return
    const named = items.filter((item) => item.name.trim())
    if (!named.length) {
      setError('Add at least one food name.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const stamp = zoneStamp(dateTimeFromInputs(date, time))
      const totals = sumItems(named)
      mealId.current ??= crypto.randomUUID()
      await saveMeal(mealId.current, user.id, {
        name: resolvedMealName.trim() || suggestedMealName,
        note: note.trim() || null,
        source_id: sourceId,
        meal_period_id: periodId,
        duration_minutes: parseDurationMinutes(durationMinutes),
        confidence,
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
      goBack(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save meal.')
      setSaving(false)
    }
  }

  if (step === 'review' && items) {
    return (
      <div className="page add-meal">
        <div className="review-top">
          <button type="button" className="text-back" onClick={() => setStep('capture')}>
            ← Back
          </button>
        </div>
        <h1>Check the numbers</h1>
        <MealEditor
          name={resolvedMealName}
          note={note}
          items={items}
          date={date}
          time={time}
          durationMinutes={durationMinutes}
          periodId={periodId}
          lookups={lookups}
          confidence={confidence}
          assumptions={assumptions}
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
            syncPeriod(next, time)
          }}
          onTimeChange={(next) => {
            setTime(next)
            syncPeriod(date, next)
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
          onCancel={() => goBack()}
        />
      </div>
    )
  }

  const noteBox = (label: string, placeholder: string) => (
    <label className="field">
      <span>{label}</span>
      <textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder={placeholder} />
    </label>
  )
  const analyzeButton = (
    <button
      type="button"
      className="btn"
      disabled={analyzing || !canAnalyze}
      onClick={() => void onAnalyze()}
    >
      {analyzing ? 'Reading the plate…' : file ? 'Analyze photo' : 'Analyze'}
    </button>
  )

  return (
    <div className="page add-meal">
      <div className="review-top">
        <button type="button" className="text-back" onClick={() => goBack()}>
          Cancel
        </button>
      </div>
      <h1>Add meal</h1>

      {items ? (
        <button type="button" className="continue-banner" onClick={() => setStep('review')}>
          <span>
            <strong>
              {namedCount} food{namedCount === 1 ? '' : 's'} in this meal
            </strong>
            <span className="continue-meta">Anything you add joins {namedCount === 1 ? 'it' : 'them'}.</span>
          </span>
          <span className="continue-go">Review →</span>
        </button>
      ) : null}

      <MethodRow methods={['photo', 'describe', 'search', 'barcode']} helper={helper} onPick={setHelper} />

      {helper === 'photo' ? (
        <div className="helper-panel">
          <PhotoPicker previewUrl={previewUrl} onPick={pickFile} onClear={clearFile} />
          {file ? (
            <>
              {noteBox('Anything the photo misses? (optional)', 'No bun, cooked in butter')}
              {analyzeButton}
            </>
          ) : null}
        </div>
      ) : null}

      {helper === 'describe' ? (
        <div className="helper-panel">
          {noteBox('What did you eat?', '200g chicken, rice, and a pile of broccoli')}
          {analyzeButton}
        </div>
      ) : null}

      {helper === 'search' ? (
        <div className="helper-panel">
          <FoodSearch
            label="Search your foods or USDA"
            previousFoods={previousFoods}
            onPick={(item, hit) => {
              if (hit) {
                applyFirstEstimate({
                  items: [item],
                  confidence: 0.7,
                  assumptions: portionAssumption('USDA FoodData Central', hit),
                  sourceCode: 'manual',
                })
                return
              }
              applyPreviousFood(item)
            }}
          />
        </div>
      ) : null}

      {helper === 'barcode' ? (
        <div className="helper-panel">
          <BarcodePicker
            onPick={(item, nextAssumptions, confidence) => {
              applyFirstEstimate({
                items: [item],
                confidence,
                assumptions: nextAssumptions,
                sourceCode: 'manual',
              })
            }}
          />
        </div>
      ) : null}

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}

      <button type="button" className="btn-secondary" disabled={analyzing} onClick={onManual}>
        {items ? 'Back to the numbers' : 'Type the numbers myself'}
      </button>

      <SavedMealPicker meals={savedMeals} onPick={applySavedMeal} />
      <PreviousFoodPicker foods={previousFoods} onPick={applyPreviousFood} />
    </div>
  )
}
