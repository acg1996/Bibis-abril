import {
  Baby, Bath, CalendarPlus, Droplets, HeartPulse, Milk, Moon, Pill, Ruler, Star, Sun, Syringe, Thermometer, type LucideIcon,
} from 'lucide-react'
import { useBaby } from '../lib/baby'
import type { EntityId } from '../lib/entities'
import { Sheet } from './Sheet'

const ITEMS: { entity: EntityId; label: string; icon: LucideIcon }[] = [
  { entity: 'feeding', label: 'Biberón', icon: Milk },
  { entity: 'breast', label: 'Pecho', icon: Baby },
  { entity: 'diaper', label: 'Pañal', icon: Droplets },
  { entity: 'sleep', label: 'Sueño', icon: Moon },
  { entity: 'bath', label: 'Baño', icon: Bath },
  { entity: 'vitamin', label: 'Vitamina D', icon: Sun },
  { entity: 'medicine', label: 'Medicina', icon: Pill },
  { entity: 'temperature', label: 'Temperatura', icon: Thermometer },
  { entity: 'symptom', label: 'Síntoma', icon: HeartPulse },
  { entity: 'growth', label: 'Medidas', icon: Ruler },
  { entity: 'appointment', label: 'Cita', icon: CalendarPlus },
  { entity: 'vaccine', label: 'Vacuna', icon: Syringe },
  { entity: 'milestone', label: 'Hito', icon: Star },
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
    <Sheet title="Apuntar" onClose={onClose}>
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
