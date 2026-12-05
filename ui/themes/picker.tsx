import { useEffect, useRef, useState } from 'react'
import { themes, type Theme, type ThemeId } from './index.ts'

export function ThemePicker({ theme, onChoose }: { theme: Theme; onChoose: (id: ThemeId) => void }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div className="theme-picker" ref={root}>
      <button ref={trigger} type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="swatches">{theme.swatches.map((color) => <i key={color} style={{ background: color }} />)}</span>
        {theme.name}
      </button>
      {open && (
        <div className="menu" role="menu" aria-label="面板主题">
          {themes.map((option) => (
            <button key={option.id} type="button" role="menuitemradio" aria-checked={option.id === theme.id}
              className="option" onClick={() => { onChoose(option.id); setOpen(false) }}>
              <span className="swatches">{option.swatches.map((color) => <i key={color} style={{ background: color }} />)}</span>
              <b>{option.name}</b>
              <span>{option.description}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
