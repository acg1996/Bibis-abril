import { useState } from 'react'
import { Baby, Check, Plus } from 'lucide-react'
import { useBaby } from '../lib/baby'
import { pendingInvitation } from '../lib/invitation'
import { BabyStart } from './BabyStart'
import { Sheet } from './Sheet'
import { t } from '../lib/i18n'

/** Cambiar de bebé, crear otro o unirse a uno. */
export const BabiesSheet = ({ onClose, onChoose }: { onClose: () => void; onChoose: (id: string) => Promise<void> }) => {
  const { family, baby, user } = useBaby()
  const [adding, setAdding] = useState(() => pendingInvitation() !== '')
  return (
    <Sheet title={adding ? t('Añadir un bebé') : t('Tus bebés')} onClose={onClose}>
      {adding ? <BabyStart myName={user.name} onDone={onChoose} /> : (
        <div className="space-y-3">
          {family.babies.map(({ id, name, members }) => (
            <button key={id} className="row" aria-current={id === baby.id} onClick={() => id === baby.id ? onClose() : void onChoose(id)}>
              <Baby size={20} className="text-brand-accent shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block font-bold">{name}</span>
                <span className="block text-sm text-brand-muted">{members.map(member => member.name).join(', ')}</span>
              </span>
              {id === baby.id && <Check size={20} className="text-green-600" />}
            </button>
          ))}
          <button className="btn-secondary w-full flex items-center justify-center gap-2" onClick={() => setAdding(true)}><Plus size={18} /> {t('Añadir un bebé')}</button>
        </div>
      )}
    </Sheet>
  )
}
