import type { ReactNode } from 'react'

export type Helper = 'photo' | 'describe' | 'search' | 'barcode'

const METHODS: Record<Helper, { label: string; icon: ReactNode }> = {
  photo: {
    label: 'Photo',
    icon: (
      <>
        <path d="M4 8.5h3l1.4-2h7.2l1.4 2H20a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18v-8A1.5 1.5 0 0 1 4 8.5Z" />
        <circle cx="12" cy="13.2" r="2.6" />
      </>
    ),
  },
  describe: {
    label: 'Describe',
    icon: <path d="M4 20l1-4L16.5 4.5a1.8 1.8 0 0 1 2.6 0l.4.4a1.8 1.8 0 0 1 0 2.6L8 19l-4 1Z" strokeLinejoin="round" />,
  },
  search: {
    label: 'Look up',
    icon: (
      <>
        <circle cx="11" cy="11" r="6" />
        <path d="M16 16l4.5 4.5" strokeLinecap="round" />
      </>
    ),
  },
  barcode: {
    label: 'Barcode',
    icon: <path d="M5 6v12M8 6v12M10 6v12M13 6v12M15.5 6v12M19 6v12" strokeLinecap="round" />,
  },
}

export function MethodRow({
  methods,
  helper,
  onPick,
}: {
  methods: Helper[]
  helper: Helper | null
  onPick: (next: Helper) => void
}) {
  return (
    <div
      className="method-row"
      role="group"
      aria-label="Ways to add food"
      style={{ gridTemplateColumns: `repeat(${methods.length}, minmax(0, 1fr))` }}
    >
      {methods.map((method) => (
        <button
          key={method}
          type="button"
          className={helper === method ? 'method-tile on' : 'method-tile'}
          aria-pressed={helper === method}
          onClick={() => onPick(method)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            {METHODS[method].icon}
          </svg>
          <strong>{METHODS[method].label}</strong>
        </button>
      ))}
    </div>
  )
}
