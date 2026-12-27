import { useState } from 'react'
import { Check, Sparkles } from 'lucide-react'
import { useBaby } from '../lib/baby'
import { buy, usePrices } from '../lib/billing'
import { PLUS_FEATURES, type PlanId, type PlusFeature } from '../lib/plan'
import { MessageText } from './Fields'
import { Sheet } from './Sheet'
import { t } from '../lib/i18n'

/** Lo que se estaba intentando usar sale lo primero. */
export const PlusSheet = ({ feature, onClose }: { feature?: PlusFeature; onClose: () => void }) => {
  const { user } = useBaby()
  const prices = usePrices()
  const [plan, setPlan] = useState<PlanId>('year')
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const features = PLUS_FEATURES.toSorted((a, b) => Number(b.id === feature) - Number(a.id === feature))

  const handleBuy = async () => {
    if (opening) return
    setOpening(true)
    setError(await buy(plan, user.user_id))
    setOpening(false)
  }

  return (
    <Sheet title="Bibis Plus" onClose={onClose}>
      <div className="space-y-5">
        <p className="flex items-center gap-2 font-medium"><Sparkles size={20} className="text-brand-accent shrink-0" /> {t('Paga una persona y vale para toda la familia del bebé.')}</p>
        <ul className="space-y-3">
          {features.map(({ id, title, text }) => (
            <li key={id} className={`flex gap-3 ${id === feature ? 'p-3 rounded-xl bg-brand-soft text-brand-soft-text' : ''}`}>
              <Check size={20} className="shrink-0 mt-0.5" />
              <span><span className="block font-bold">{title}</span><span className="block text-sm">{text}</span></span>
            </li>
          ))}
        </ul>
        {prices ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={plan === 'year'} onClick={() => setPlan('year')} className={`choice ${plan === 'year' ? 'selected' : ''}`}>
                <span className="block font-bold">{t('Un año')}</span>
                <span className="block text-xl font-bold">{prices.year}</span>
                <span className="block text-xs">{[prices.monthlyOfYear && t('{0} al mes', prices.monthlyOfYear), t('Ahorras un {0} %', prices.saving)].filter(Boolean).join(' · ')}</span>
              </button>
              <button type="button" aria-pressed={plan === 'month'} onClick={() => setPlan('month')} className={`choice ${plan === 'month' ? 'selected' : ''}`}>
                <span className="block font-bold">{t('Un mes')}</span>
                <span className="block text-xl font-bold">{prices.month}</span>
                <span className="block text-xs">{t('Sin compromiso')}</span>
              </button>
            </div>
            <button className="btn-primary w-full" disabled={opening} onClick={() => void handleBuy()}>{opening ? t('Abriendo el pago...') : t('Suscribirme')}</button>
            <p className="text-xs text-brand-muted">
              {plan === 'year' ? t('Se renueva cada año por {0} hasta que lo canceles.', prices.year) : t('Se renueva cada mes por {0} hasta que lo canceles.', prices.month)}{' '}
              {t('Puedes cancelar cuando quieras desde Más > Ajustes, y conservas todo lo apuntado.')}
            </p>
          </>
        ) : <p role="status" className="text-brand-muted">{t('Preguntando el precio a Google Play...')}</p>}
        <MessageText message={error ? { ok: false, text: error } : null} />
      </div>
    </Sheet>
  )
}
