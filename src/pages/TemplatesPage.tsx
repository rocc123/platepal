import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useUser } from '../components/AuthGate'
import { ConfirmDelete } from '../components/ConfirmDelete'
import { applyStarterPlan, deleteTemplate, fetchTemplates } from '../lib/workoutStore'
import { kindLabel } from '../lib/workouts'
import type { WorkoutTemplate } from '../lib/types'

export function TemplatesPage() {
  const user = useUser()
  const navigate = useNavigate()
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    setTemplates(await fetchTemplates(user.id))
  }

  useEffect(() => {
    let active = true
    fetchTemplates(user.id)
      .then((rows) => {
        if (active) setTemplates(rows)
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load templates.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [user.id])

  async function onStarter() {
    setBusy(true)
    setError(null)
    try {
      await applyStarterPlan(user.id)
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the starter plan.')
    } finally {
      setBusy(false)
    }
  }

  async function onDelete(id: string) {
    setBusy(true)
    setError(null)
    try {
      await deleteTemplate(id, user.id)
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete template.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <div className="top">
        <h1>Templates</h1>
        <Link className="text-back" to="/train">
          Train
        </Link>
      </div>
      <p className="lede">Reusable sessions. Edit names, exercises, sets, and targets whenever the plan changes.</p>
      {loading ? <p className="status">Loading…</p> : null}
      {error ? <p className="error">{error}</p> : null}
      <Link className="btn linkish" to="/train/templates/new">
        New template
      </Link>
      {!loading && templates.length === 0 ? (
        <section className="card page">
          <p className="status">No templates yet. Create your own, or copy a starter plan you can edit.</p>
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => void onStarter()}>
            {busy ? 'Adding…' : 'Add starter plan'}
          </button>
        </section>
      ) : (
        <div className="meal-list">
          {templates.map((template) => (
            <article className="card saved-row" key={template.id}>
              <button type="button" className="saved-main" onClick={() => navigate(`/train/templates/${template.id}`)}>
                <strong>{template.name}</strong>
                <span className="muted">
                  {kindLabel(template.kind)}
                  {template.exercises.length ? ` · ${template.exercises.length} exercises` : ''}
                </span>
              </button>
              <div className="row-actions two">
                <button type="button" className="btn-secondary" onClick={() => navigate(`/train/templates/${template.id}`)}>
                  Edit
                </button>
                <ConfirmDelete
                  label="Delete"
                  prompt={`Delete “${template.name}”?`}
                  disabled={busy}
                  onConfirm={() => void onDelete(template.id)}
                />
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
