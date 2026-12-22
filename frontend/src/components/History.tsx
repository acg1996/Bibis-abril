import { Milk, Pill } from 'lucide-react'
import { MILK_LABELS, type Feeding, type VitaminDLog } from '../types'
import { formatTime } from '../utils/dateHelpers'

interface HistoryProps {
  feedings: Feeding[]
  vitaminDLogs: VitaminDLog[]
}

export const History = ({ feedings, vitaminDLogs }: HistoryProps) => {
  const entries = [
    ...feedings.map(f => ({
      key: `toma-${f.id}`,
      at: f.created_at,
      vitamin: false,
      title: `${f.amount_ml} ml`,
      detail: MILK_LABELS[f.milk_type] ?? f.milk_type,
      notes: f.notes,
    })),
    ...vitaminDLogs.map(v => ({
      key: `vitamina-${v.id}`,
      at: v.created_at,
      vitamin: true,
      title: 'Vitamina D',
      detail: 'Suplemento',
      notes: null,
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  if (entries.length === 0) {
    return (
      <div className="p-8 text-center text-brand-muted">
        <Milk size={48} strokeWidth={1.5} className="mx-auto mb-4 opacity-50" />
        <p className="text-lg font-medium">No hay registros hoy</p>
        <p className="text-sm mt-2">Añade la primera toma para ver el historial</p>
      </div>
    )
  }

  return (
    <ul className="p-4 bg-white rounded-[16px] shadow-soft border border-brand-secondary space-y-4">
      {entries.map(entry => (
        <li key={entry.key} className="p-4 bg-brand-primary rounded-[12px] border border-brand-secondary">
          <div className="flex justify-between items-center gap-3">
            <div className="flex items-center gap-3">
              {entry.vitamin
                ? <Pill size={20} className="text-green-600 shrink-0" />
                : <Milk size={20} className="text-brand-accent shrink-0" />}
              <div className="flex flex-col">
                <span className={`text-lg font-bold ${entry.vitamin ? 'text-green-700' : 'text-brand-accent'}`}>{entry.title}</span>
                <span className="text-xs text-brand-muted uppercase tracking-wider">{entry.detail}</span>
              </div>
            </div>
            <time dateTime={entry.at} className="text-sm font-medium text-brand-text">{formatTime(entry.at)}</time>
          </div>
          {entry.notes && <p className="text-sm text-brand-text mt-2 break-words">{entry.notes}</p>}
        </li>
      ))}
    </ul>
  )
}
