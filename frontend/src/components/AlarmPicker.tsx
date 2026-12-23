import { AlarmClock } from 'lucide-react'
import type { Parent } from '../types'

interface AlarmPickerProps {
  parents: Parent[]
  selected: string[]
  onToggle: (userId: string, on: boolean) => void
  disabled?: boolean
}

/** Botones para elegir a qué padre le sonará la alarma. */
export const AlarmPicker = ({ parents, selected, onToggle, disabled }: AlarmPickerProps) => (
  <div className="flex gap-2">
    {parents.map(parent => {
      const on = selected.includes(parent.user_id)
      return (
        <button
          key={parent.user_id}
          type="button"
          disabled={disabled}
          aria-pressed={on}
          onClick={() => onToggle(parent.user_id, !on)}
          className={`choice flex-1 font-bold flex items-center justify-center gap-2 ${on ? 'selected' : ''}`}
        >
          <AlarmClock size={16} /> {parent.name}
        </button>
      )
    })}
  </div>
)
