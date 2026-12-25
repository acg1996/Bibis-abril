import { useState } from 'react'
import { Palette } from 'lucide-react'
import { MODES, PALETTES, readAppearance, saveAppearance, type Appearance } from '../lib/appearance'

export const AppearanceSettings = () => {
  const [appearance, setAppearance] = useState(readAppearance)
  const change = (part: Partial<Appearance>) => {
    const next = { ...appearance, ...part }
    setAppearance(next)
    saveAppearance(next)
  }
  return (
    <section className="card space-y-4">
      <h2 className="flex items-center gap-2 text-lg font-bold"><Palette size={18} /> Colores y aspecto</h2>
      <div role="group" aria-label="Colores" className="grid grid-cols-3 gap-2">
        {PALETTES.map(({ id, label }) => (
          // El atributo hace que cada muestra se pinte con su propia paleta.
          <button key={id} type="button" data-palette={id} aria-pressed={appearance.palette === id} onClick={() => change({ palette: id })}
            className={`p-3 rounded-[12px] border-2 bg-brand-primary text-sm font-bold transition-transform active:scale-95 ${appearance.palette === id ? 'border-brand-accent' : 'border-brand-secondary'}`}>
            <span className="flex justify-center mb-2">
              <span className="size-7 rounded-full bg-brand-fill" />
              <span className="size-7 -ml-2 rounded-full bg-brand-soft border border-brand-accent" />
            </span>
            {label}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Modo" className="flex flex-wrap gap-2">
        {MODES.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={appearance.mode === id} onClick={() => change({ mode: id })}
            className={`chip ${appearance.mode === id ? 'selected' : ''}`}>{label}</button>
        ))}
      </div>
      <p className="text-sm text-brand-muted">Solo cambia en este móvil. Para mover los widgets, toca el botón de arriba a la derecha en Inicio.</p>
    </section>
  )
}
