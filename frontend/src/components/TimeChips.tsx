import { toLocalInput } from '../utils/dateHelpers'
import { t } from '../lib/i18n'

const OPTIONS = [[t('Ahora'), 0], [t('15 min'), 15], [t('30 min'), 30], ['1 h', 60]] as const

const ago = (minutes: number) => toLocalInput(new Date(Date.now() - minutes * 60000))

/** Horas habituales de un toque, para no abrir el selector de fecha. */
export const TimeChips = ({ value, onPick }: { value: string; onPick: (value: string) => void }) => (
  <div className="grid grid-cols-4 gap-2 mt-2">
    {OPTIONS.map(([label, minutes]) => {
      const on = value === ago(minutes)
      return <button key={label} type="button" aria-pressed={on} aria-label={minutes ? t('Hace {0}', label) : label} className={`chip px-0 ${on ? 'selected' : ''}`} onClick={() => onPick(ago(minutes))}>{minutes ? `-${label}` : label}</button>
    })}
  </div>
)
