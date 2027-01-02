import { useMemo, useState } from 'react'
import { filterPreviousFoods, previousFoodDetail, type PreviousFood } from '../lib/previousFoods'
import type { MealItem } from '../lib/types'

const RECENT_SHOWN = 5

export function PreviousFoodPicker({
  foods,
  onPick,
}: {
  foods: PreviousFood[]
  onPick: (item: MealItem) => void
}) {
  const [query, setQuery] = useState('')
  const shown = useMemo(
    () => (query.trim() ? filterPreviousFoods(foods, query) : foods.slice(0, RECENT_SHOWN)),
    [foods, query],
  )

  if (!foods.length) return null

  return (
    <section className="reuse">
      <h2 className="composer-kicker">Recent foods</h2>
      {foods.length > RECENT_SHOWN ? (
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a food you logged"
          aria-label="Find a food you logged"
          autoComplete="off"
        />
      ) : null}
      {shown.length ? (
        <ul className="hit-list">
          {shown.map((food) => (
            <li key={food.key}>
              <button type="button" className="hit saved-hit" onClick={() => onPick(food.item)}>
                <strong>{food.item.name}</strong>
                <span>{previousFoodDetail(food.item)}</span>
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
