import { useEffect, useState } from 'react'
import type { PreviousFood } from '../lib/previousFoods'
import { fetchPreviousFoods } from '../lib/supabase'

export function usePreviousFoods(userId: string) {
  const [foods, setFoods] = useState<PreviousFood[]>([])

  useEffect(() => {
    let active = true
    fetchPreviousFoods(userId)
      .then((rows) => {
        if (active) setFoods(rows)
      })
      .catch(() => {
        if (active) setFoods([])
      })
    return () => {
      active = false
    }
  }, [userId])

  return foods
}
