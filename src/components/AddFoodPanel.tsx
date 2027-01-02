import { useEffect, useState } from 'react'
import { analyzeMeal, resizeImageToJpeg } from '../lib/analyze'
import { blankMealItem } from '../lib/mealItems'
import type { MealItem } from '../lib/types'
import { useUser } from './AuthGate'
import { BarcodePicker } from './BarcodePicker'
import { FoodSearch } from './FoodSearch'
import { MethodRow, type Helper } from './MethodRow'
import { PhotoPicker } from './PhotoPicker'
import { PreviousFoodPicker } from './PreviousFoodPicker'
import { usePreviousFoods } from './usePreviousFoods'

export function AddFoodPanel({
  onAdd,
  onClose,
}: {
  onAdd: (items: MealItem[]) => void
  onClose: () => void
}) {
  const user = useUser()
  const previousFoods = usePreviousFoods(user.id)
  const [helper, setHelper] = useState<Helper | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  function toggleHelper(next: Helper) {
    setHelper((current) => (current === next ? null : next))
    setError(null)
  }

  function pickFile(next: File) {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setFile(next)
    setPreviewUrl(URL.createObjectURL(next))
    setHelper('photo')
    setError(null)
  }

  function clearFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setFile(null)
    setPreviewUrl(null)
  }

  async function onAnalyzePhoto() {
    if (!file || analyzing) return
    setAnalyzing(true)
    setError(null)
    try {
      const resized = await resizeImageToJpeg(file)
      const result = await analyzeMeal({
        imageBase64: resized.base64,
        mimeType: 'image/jpeg',
      })
      onAdd(result.items.length ? result.items : [blankMealItem()])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analyze failed.')
    } finally {
      setAnalyzing(false)
    }
  }

  return (
    <div className="add-food-panel">
      <MethodRow methods={['photo', 'search', 'barcode']} helper={helper} onPick={toggleHelper} />

      {helper === 'photo' ? (
        <div className="helper-panel nested">
          <PhotoPicker previewUrl={previewUrl} onPick={pickFile} onClear={clearFile} />
          <button
            type="button"
            className="btn"
            disabled={!file || analyzing}
            onClick={() => void onAnalyzePhoto()}
          >
            {analyzing ? 'Reading the plate…' : 'Analyze this photo'}
          </button>
        </div>
      ) : null}

      {helper === 'search' ? (
        <div className="helper-panel nested">
          <FoodSearch
            label="Search your foods or USDA"
            previousFoods={previousFoods}
            onPick={(item) => {
              onAdd([item])
            }}
          />
        </div>
      ) : null}

      {helper === 'barcode' ? (
        <div className="helper-panel nested">
          <BarcodePicker
            onPick={(item) => {
              onAdd([item])
            }}
          />
        </div>
      ) : null}

      {error ? <p className="error">{error}</p> : null}

      <PreviousFoodPicker foods={previousFoods} onPick={(item) => onAdd([item])} />

      <div className="row-actions two">
        <button
          type="button"
          className="btn-secondary"
          disabled={analyzing}
          onClick={() => onAdd([blankMealItem()])}
        >
          Blank row
        </button>
        <button type="button" className="btn-secondary" disabled={analyzing} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}
