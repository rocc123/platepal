import { useState } from 'react'
import { AddFoodPanel } from './AddFoodPanel'
import { ConfirmDelete } from './ConfirmDelete'
import { MealWhen, whenSummary } from './MealWhen'
import { PortionField } from './PortionField'
import { mergeMealItems } from '../lib/analyzeGrouping'
import { appendMealItems, namedMealItems } from '../lib/mealItems'
import type { Lookups } from '../lib/lookups'
import { setItemGrams, setItemMeasure, setItemNutrition, setItemQuantity } from '../lib/portions'
import { formatFocusLine, formatOtherLine, sumItems } from '../lib/totals'
import type { MealItem } from '../lib/types'

type MealEditorProps = {
  name: string
  note: string
  items: MealItem[]
  date: string
  time: string
  durationMinutes: number
  periodId: number
  lookups: Lookups
  confidence: number | null
  assumptions: string
  saveAsSavedMeal: boolean
  showSavedMealCheckbox: boolean
  savedMealName: string
  showWhen?: boolean
  saveLabel?: string
  deleteLabel?: string
  deletePrompt?: string
  saving: boolean
  error: string | null
  onNameChange: (name: string) => void
  onNoteChange: (note: string) => void
  onItemsChange: (items: MealItem[]) => void
  onDateChange: (date: string) => void
  onTimeChange: (time: string) => void
  onDurationChange: (minutes: number) => void
  onPeriodChange: (periodId: number) => void
  onSaveAsSavedMealChange: (checked: boolean) => void
  onSavedMealNameChange: (name: string) => void
  onSave: () => void
  onCancel: () => void
  onDelete?: () => void
}

/** Below this, the reasons are worth reading before saving. */
const LOW_CONFIDENCE = 0.5

function parseNumber(value: string): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

function parseGrams(value: string): number | null {
  if (value.trim() === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function extrasPreview(item: MealItem): string {
  const bits: string[] = []
  if (item.calories) bits.push(`${item.calories} cal`)
  if (item.carbs_g) bits.push(`${item.carbs_g}g carbs`)
  if (item.fat_g) bits.push(`${item.fat_g}g fat`)
  return bits.length ? bits.join(' · ') : 'Calories, carbs, fat, grams'
}

export function MealEditor({
  name,
  note,
  items,
  date,
  time,
  durationMinutes,
  periodId,
  lookups,
  confidence,
  assumptions,
  saveAsSavedMeal,
  showSavedMealCheckbox,
  savedMealName,
  showWhen = true,
  saveLabel = 'Save meal',
  deleteLabel = 'Delete meal',
  deletePrompt = 'Delete this meal?',
  saving,
  error,
  onNameChange,
  onNoteChange,
  onItemsChange,
  onDateChange,
  onTimeChange,
  onDurationChange,
  onPeriodChange,
  onSaveAsSavedMealChange,
  onSavedMealNameChange,
  onSave,
  onCancel,
  onDelete,
}: MealEditorProps) {
  const totals = sumItems(items)
  const [adding, setAdding] = useState(false)

  function updateItem(index: number, next: MealItem) {
    onItemsChange(items.map((item, i) => (i === index ? next : item)))
  }

  const periodLabel = lookups.periods.find((period) => period.id === periodId)?.label ?? 'Meal'

  const nameField = (
    <label className="field">
      <span>Meal name</span>
      <input
        type="text"
        value={name}
        onChange={(event) => onNameChange(event.target.value)}
        placeholder="Chicken rice bowl"
      />
    </label>
  )
  const noteField = (
    <label className="field">
      <span>
        Note <em>optional</em>
      </span>
      <textarea
        value={note}
        onChange={(event) => onNoteChange(event.target.value)}
        placeholder="No bun, extra broccoli"
      />
    </label>
  )

  return (
    <div className="editor">
      {showWhen ? null : nameField}

      {confidence ? (
        <details className="extras" open={confidence < LOW_CONFIDENCE}>
          <summary>
            <span>Estimate, {Math.round(confidence * 100)}% sure</span>
            <em>why</em>
          </summary>
          <p className="helper-copy">{assumptions}</p>
        </details>
      ) : assumptions ? (
        <p className="helper-copy">{assumptions}</p>
      ) : null}

      <div className="editor-items">
        {items.length === 0 ? (
          <p className="muted">No foods yet.</p>
        ) : null}
        {items.filter((row) => row.name.trim()).length > 1 ? (
          <button
            type="button"
            className="text-action combine-all"
            onClick={() => {
              const named = items.filter((row) => row.name.trim())
              onItemsChange([mergeMealItems(named, name.trim() || note.trim() || undefined)])
            }}
          >
            Combine into one food
          </button>
        ) : null}
        {items.map((item, index) => (
          <div className="item-card" key={item.id ?? index}>
            <label className="field">
              <span>Food name</span>
              <input
                type="text"
                value={item.name}
                onChange={(event) => updateItem(index, { ...item, name: event.target.value })}
                placeholder="Chicken breast"
              />
            </label>
            <PortionField
              item={item}
              onQuantityChange={(quantity) => updateItem(index, setItemQuantity(item, quantity))}
              onMeasureChange={(measure) => updateItem(index, setItemMeasure(item, measure))}
            />
            <div className="item-grid tracked-grid">
              <label className="field">
                <span>Protein g</span>
                <input
                  type="number"
                  inputMode="decimal"
                  value={item.protein_g || ''}
                  placeholder="0"
                  onChange={(event) => updateItem(index, setItemNutrition(item, { protein_g: parseNumber(event.target.value) }))}
                />
              </label>
              <label className="field">
                <span>Fiber g</span>
                <input
                  type="number"
                  inputMode="decimal"
                  value={item.fiber_g || ''}
                  placeholder="0"
                  onChange={(event) => updateItem(index, setItemNutrition(item, { fiber_g: parseNumber(event.target.value) }))}
                />
              </label>
            </div>
            <details className="extras">
              <summary>
                <span>{extrasPreview(item)}</span>
                <em>optional</em>
              </summary>
              <div className="item-grid">
                <label className="field">
                  <span>Grams</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={item.grams ?? ''}
                    placeholder="—"
                    onChange={(event) => updateItem(index, setItemGrams(item, parseGrams(event.target.value)))}
                  />
                </label>
                <label className="field">
                  <span>Calories</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={item.calories || ''}
                    placeholder="0"
                    onChange={(event) => updateItem(index, setItemNutrition(item, { calories: parseNumber(event.target.value) }))}
                  />
                </label>
                <label className="field">
                  <span>Carbs g</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={item.carbs_g || ''}
                    placeholder="0"
                    onChange={(event) => updateItem(index, setItemNutrition(item, { carbs_g: parseNumber(event.target.value) }))}
                  />
                </label>
                <label className="field">
                  <span>Fat g</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={item.fat_g || ''}
                    placeholder="0"
                    onChange={(event) => updateItem(index, setItemNutrition(item, { fat_g: parseNumber(event.target.value) }))}
                  />
                </label>
              </div>
            </details>
            <div className="item-actions">
              {index > 0 ? (
                <button
                  type="button"
                  className="text-back combine"
                  onClick={() => {
                    const merged = mergeMealItems([items[index - 1], item])
                    onItemsChange([...items.slice(0, index - 1), merged, ...items.slice(index + 1)])
                  }}
                >
                  Combine with food above
                </button>
              ) : null}
              <button
                type="button"
                className="text-back"
                onClick={() => onItemsChange(items.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>

      {adding ? (
        <AddFoodPanel
          onAdd={(next) => {
            onItemsChange(appendMealItems(namedMealItems(items), next))
            setAdding(false)
          }}
          onClose={() => setAdding(false)}
        />
      ) : (
        <button type="button" className="btn-secondary" onClick={() => setAdding(true)}>
          Add another food
        </button>
      )}

      {showWhen ? (
        <details className="extras meal-details">
          <summary>
            <span>
              <strong>{name}</strong>
              {whenSummary(date, time, periodLabel)}
            </span>
            <em>edit</em>
          </summary>
          <div className="meal-details-fields">
            {nameField}
            <MealWhen
              date={date}
              time={time}
              durationMinutes={durationMinutes}
              periodId={periodId}
              lookups={lookups}
              onDateChange={onDateChange}
              onTimeChange={onTimeChange}
              onDurationChange={onDurationChange}
              onPeriodChange={onPeriodChange}
            />
            {noteField}
          </div>
        </details>
      ) : (
        noteField
      )}

      {showSavedMealCheckbox ? (
        <div className="saved-keep">
          <label className="check">
            <input
              type="checkbox"
              checked={saveAsSavedMeal}
              onChange={(event) => onSaveAsSavedMealChange(event.target.checked)}
            />
            Also keep as a saved meal
          </label>
          {saveAsSavedMeal ? (
            <label className="field">
              <span>Saved meal name</span>
              <input
                type="text"
                value={savedMealName}
                onChange={(event) => onSavedMealNameChange(event.target.value)}
                placeholder="Oat Breakfast"
              />
            </label>
          ) : null}
        </div>
      ) : null}

      <div className="save-bar">
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="totals-line">
          <strong>{formatFocusLine(totals.protein_g, totals.fiber_g)}</strong>
          <span>{formatOtherLine(totals.calories, totals.carbs_g, totals.fat_g)}</span>
        </div>
        <button type="button" className="btn" disabled={saving} onClick={onSave}>
          {saving ? 'Saving…' : saveLabel}
        </button>
      </div>

      <div className="row-actions">
        <button type="button" className="btn-secondary" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
        {onDelete ? (
          <ConfirmDelete label={deleteLabel} prompt={deletePrompt} disabled={saving} onConfirm={onDelete} />
        ) : null}
      </div>
    </div>
  )
}
