import { Sparkles } from 'lucide-react'
import { useBaby } from '../lib/baby'
import type { PlusFeature } from '../lib/plan'
import { t } from '../lib/i18n'

/** Aviso dentro de una pantalla que es de pago. Con Bibis Plus no sale nada. */
export const PlusCard = ({ feature, text }: { feature: PlusFeature; text: string }) => {
  const { plus, openPlus } = useBaby()
  if (plus) return null
  return (
    <section className="card space-y-4">
      <p className="flex items-start gap-3"><Sparkles size={20} className="text-brand-accent shrink-0 mt-0.5" /> {text}</p>
      <button className="btn-primary w-full" onClick={() => openPlus(feature)}>{t('Ver Bibis Plus')}</button>
    </section>
  )
}
