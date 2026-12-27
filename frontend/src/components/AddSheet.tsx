import {
  Baby, Bath, CalendarPlus, Droplets, HeartPulse, Milk, Moon, Pill, Ruler, Star, Sun, Syringe, Thermometer, type LucideIcon,
} from 'lucide-react'
import { useBaby } from '../lib/baby'
import type { EntityId } from '../lib/entities'
import { Sheet } from './Sheet'
import { t } from '../lib/i18n'

const ITEMS: { entity: EntityId; label: string; icon: LucideIcon }[] = [
  { entity: 'feeding', label: t('Biberón'), icon: Milk },
  { entity: 'breast', label: t('Pecho'), icon: Baby },
  { entity: 'diaper', label: t('Pañal'), icon: Droplets },
  { entity: 'sleep', label: t('Sueño'), icon: Moon },
  { entity: 'bath', label: t('Baño'), icon: Bath },
  { entity: 'vitamin', label: t('Vitamina D'), icon: Sun },
  { entity: 'medicine', label: t('Medicina'), icon: Pill },
  { entity: 'temperature', label: t('Temperatura'), icon: Thermometer },
  { entity: 'symptom', label: t('Síntoma'), icon: HeartPulse },
  { entity: 'growth', label: t('Medidas'), icon: Ruler },
  { entity: 'appointment', label: t('Cita'), icon: CalendarPlus },
  { entity: 'vaccine', label: t('Vacuna'), icon: Syringe },
  { entity: 'milestone', label: t('Hito'), icon: Star },
]

export const AddSheet = ({ onClose }: { onClose: () => void }) => {
  const { data, openForm, openBottle } = useBaby()
  const choose = (entity: EntityId) => {
    onClose()
    if (entity === 'feeding') openBottle()
    // Sin medicinas dadas de alta, primero hay que crear una.
    else if (entity === 'medicine' && data.medications.length === 0) openForm({ entity: 'medication' })
    else openForm({ entity })
  }
  return (
    <Sheet title={t('Apuntar')} onClose={onClose}>
      <div className="grid grid-cols-3 gap-2">
        {ITEMS.map(({ entity, label, icon: Icon }) => (
          <button key={entity} className="choice flex flex-col items-center gap-2 text-sm font-bold" onClick={() => choose(entity)}>
            <Icon className="text-brand-accent" /> {label}
          </button>
        ))}
      </div>
    </Sheet>
  )
}
