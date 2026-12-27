import { useState, type ReactNode } from 'react'
import { GripVertical, Maximize2, Minimize2, Minus, Plus } from 'lucide-react'
import { DEFAULT_LAYOUT, QUICK_ACTIONS, WIDGETS, type HomeLayout, type QuickId, type WidgetId } from '../lib/homeLayout'
import { useSortable } from '../lib/sortable'
import { QuickIcon } from './HomeWidgets'
import { Sheet } from './Sheet'
import { t } from '../lib/i18n'

const info = (id: WidgetId) => WIDGETS.find(widget => widget.id === id)!
const quickLabel = (id: QuickId) => QUICK_ACTIONS.find(action => action.id === id)!.label

const QuickSheet = ({ quick, onChange, onClose }: { quick: QuickId[]; onChange: (quick: QuickId[]) => void; onClose: () => void }) => {
  const sortable = useSortable(quick, onChange)
  const others = QUICK_ACTIONS.filter(action => !quick.includes(action.id))
  return (
    <Sheet title={t('Botones rápidos')} onClose={onClose}>
      <p className="text-sm text-brand-muted mb-3">{t('Arrastra desde los puntos para cambiar el orden.')}</p>
      <ul className="grid gap-2">
        {quick.map(id => (
          <li key={id} {...sortable.item(id)} className="flex items-center gap-2 pl-1 bg-brand-primary rounded-[12px] border border-brand-secondary">
            <button type="button" className="edit-button text-red-700" aria-label={t('Quitar botón {0}', quickLabel(id))}
              onClick={() => onChange(quick.filter(other => other !== id))}><Minus size={20} /></button>
            <QuickIcon id={id} />
            <span className="flex-1 font-bold">{quickLabel(id)}</span>
            <button type="button" {...sortable.handle(id)} aria-label={t('Mover botón {0}', quickLabel(id))}><GripVertical size={20} /></button>
          </li>
        ))}
      </ul>
      {quick.length === 0 && <p className="text-brand-muted">{t('No hay ningún botón elegido.')}</p>}
      {others.length > 0 && (
        <>
          <h3 className="mt-6 mb-3">{t('Añadir')}</h3>
          <div className="flex flex-wrap gap-2">
            {others.map(({ id, label }) => (
              <button key={id} type="button" className="chip flex items-center gap-2" aria-label={t('Añadir botón {0}', label)} onClick={() => onChange([...quick, id])}>
                <QuickIcon id={id} /> {label}
              </button>
            ))}
          </div>
        </>
      )}
      <button type="button" className="btn-primary w-full mt-6" onClick={onClose}>{t('Hecho')}</button>
    </Sheet>
  )
}

interface HomeEditorProps {
  layout: HomeLayout
  onChange: (layout: HomeLayout) => void
  onClose: () => void
  preview: (id: WidgetId) => ReactNode
}

export const HomeEditor = ({ layout, onChange, onClose, preview }: HomeEditorProps) => {
  const [choosing, setChoosing] = useState(false)
  const { widgets } = layout
  const setWidgets = (next: HomeLayout['widgets']) => onChange({ ...layout, widgets: next })
  const sortable = useSortable(widgets.map(w => w.id), ids => setWidgets(ids.map(id => widgets.find(w => w.id === id)!)))
  const others = WIDGETS.filter(widget => !widgets.some(w => w.id === widget.id))

  return (
    <div className="p-4 max-w-md mx-auto space-y-5">
      <header className="sticky top-[env(safe-area-inset-top)] z-20 -mx-4 px-4 py-2 flex justify-between items-center bg-brand-primary">
        <h1 className="text-2xl font-bold">{t('Editar Inicio')}</h1>
        <button className="btn-small" onClick={onClose}>{t('Listo')}</button>
      </header>
      <p className="text-sm text-brand-muted">{t('Arrastra desde los puntos para mover. Los cambios se guardan solos y solo en este móvil.')}</p>

      <ul className="grid grid-cols-2 gap-3">
        {widgets.map(({ id, wide }) => {
          const { label, big } = info(id)
          return (
            <li key={id} {...sortable.item(id)} className={`edit-tile min-w-0 ${wide ? 'col-span-2' : ''}`}>
              <div className="flex items-center">
                <button className="edit-button text-red-700" aria-label={t('Quitar {0}', label)} onClick={() => setWidgets(widgets.filter(w => w.id !== id))}><Minus size={20} /></button>
                <span className="flex-1 min-w-0 truncate text-sm font-bold">{wide && label}</span>
                {!big && (
                  <button className="edit-button text-brand-muted" aria-label={`${wide ? t('Hacer pequeño') : t('Hacer grande')} ${label}`}
                    onClick={() => setWidgets(widgets.map(w => w.id === id ? { id, wide: !wide } : w))}>
                    {wide ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                  </button>
                )}
                {id === 'quick' && <button className="btn-small btn-quiet" onClick={() => setChoosing(true)}>{t('Elegir botones')}</button>}
                <button {...sortable.handle(id)} aria-label={t('Mover {0}', label)}><GripVertical size={20} /></button>
              </div>
              <div className="edit-preview" inert>{preview(id)}</div>
            </li>
          )
        })}
      </ul>
      {widgets.length === 0 && <p className="text-center text-brand-muted">{t('Inicio está vacío. Añade algo de la lista.')}</p>}

      {others.length > 0 && (
        <section className="card">
          <h2 className="text-lg font-bold mb-3">{t('Añadir widgets')}</h2>
          <ul>
            {others.map(({ id, label, hint, big }) => (
              <li key={id}>
                <button className="row" aria-label={t('Añadir {0}', label)} onClick={() => setWidgets([...widgets, { id, wide: big }])}>
                  <span className="flex-1">
                    <span className="block font-bold">{label}</span>
                    <span className="block text-sm text-brand-muted">{hint}</span>
                  </span>
                  <Plus size={22} className="text-brand-accent" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <button className="btn-secondary w-full" onClick={() => { if (window.confirm(t('¿Dejar Inicio como venía al principio?'))) onChange(DEFAULT_LAYOUT) }}>
        {t('Dejarlo como al principio')}
      </button>
      {choosing && <QuickSheet quick={layout.quick} onChange={quick => onChange({ ...layout, quick })} onClose={() => setChoosing(false)} />}
    </div>
  )
}
