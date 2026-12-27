import {
  Baby, Bath, Droplets, HeartPulse, Milk, Moon, Pill, Ruler, Star, Sun, Thermometer, type LucideIcon,
} from 'lucide-react'
import { useBaby } from '../lib/baby'
import type { Entry } from '../lib/describe'
import type { Row } from '../lib/db'
import type { EntityId } from '../lib/entities'
import { formatDate, formatTime } from '../utils/dateHelpers'
import { t } from '../lib/i18n'

const ICONS: Partial<Record<EntityId, [LucideIcon, string]>> = {
  feeding: [Milk, 'text-brand-accent'],
  breast: [Baby, 'text-brand-accent'],
  vitamin: [Sun, 'text-green-600'],
  diaper: [Droplets, 'text-sky-600'],
  sleep: [Moon, 'text-indigo-500'],
  bath: [Bath, 'text-teal-600'],
  medicine: [Pill, 'text-green-600'],
  temperature: [Thermometer, 'text-red-600'],
  symptom: [HeartPulse, 'text-red-600'],
  growth: [Ruler, 'text-sky-600'],
  milestone: [Star, 'text-amber-600'],
}

/** Lista de registros, del más reciente al más antiguo. Al tocar uno se corrige. */
export const Timeline = ({ entries, showDate, empty }: { entries: Entry[]; showDate?: boolean; empty: string }) => {
  const { openForm, nameOf } = useBaby()
  if (entries.length === 0) return <p className="p-6 text-center text-brand-muted">{empty}</p>
  return (
    <ul className="space-y-2">
      {entries.toReversed().map(entry => {
        const [Icon, color] = ICONS[entry.entity] ?? [Star, '']
        const who = nameOf(entry.loggedBy)
        return (
          <li key={entry.key}>
            <button className="row" onClick={() => openForm({ entity: entry.entity, record: entry.record as unknown as Row & { id: string } })}>
              <Icon size={20} className={`${color} shrink-0`} />
              <span className="flex-1 min-w-0">
                <span className="block font-bold">{entry.title}</span>
                <span className="block text-sm text-brand-muted">{[entry.detail, who, 'pending' in entry.record && t('Sin enviar')].filter(Boolean).join(' · ')}</span>
                {entry.notes && <span className="block text-sm break-words">{entry.notes}</span>}
              </span>
              <time dateTime={entry.at} className="text-sm font-medium text-right">
                {showDate && <span className="block">{formatDate(entry.at)}</span>}
                {formatTime(entry.at)}
              </time>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
