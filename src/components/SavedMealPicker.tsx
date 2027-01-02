import { useMemo, useState } from 'react'
import { filterSavedMeals } from '../lib/savedMeals'
import { formatFocusLine } from '../lib/totals'
import type { SavedMeal } from '../lib/types'

const SEARCH_FROM = 6

export function SavedMealPicker({ meals, onPick }: { meals: SavedMeal[]; onPick: (meal: SavedMeal) => void }) {
  const [query, setQuery] = useState('')
  const filtered = useMemo(() => filterSavedMeals(meals, query), [meals, query])

  if (!meals.length) return null

  return (
    <section className="reuse">
      <h2 className="composer-kicker">Saved meals</h2>
      {meals.length >= SEARCH_FROM ? (
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a saved meal"
          aria-label="Find a saved meal"
          autoComplete="off"
        />
      ) : null}
      {filtered.length ? (
        <ul className="hit-list saved-hits">
          {filtered.map((meal) => (
            <li key={meal.id}>
              <button type="button" className="hit saved-hit" onClick={() => onPick(meal)}>
                <strong>{meal.name}</strong>
                <span>{formatFocusLine(meal.protein_g, meal.fiber_g)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="helper-copy">No match.</p>
      )}
    </section>
  )
}
