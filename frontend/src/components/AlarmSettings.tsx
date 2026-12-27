import { useState } from 'react'
import { AlarmClock } from 'lucide-react'
import { android, useAndroidStatus, type AndroidStatus } from '../lib/android'
import { useBaby } from '../lib/baby'
import { clockLink, setUsesClock, SHORTCUT, usesClock } from '../lib/iphoneClock'
import { t } from '../lib/i18n'

const CHECKS: { id: Exclude<keyof AndroidStatus, 'linked'>; ok: string; missing: string; fix: string }[] = [
  { id: 'notifications', ok: t('Notificaciones permitidas'), missing: t('Faltan las notificaciones: sin ellas no se ve la alarma'), fix: t('Permitir') },
  { id: 'exact', ok: t('Puede sonar a la hora exacta'), missing: t('Falta el permiso para sonar a la hora exacta'), fix: t('Permitir') },
  { id: 'fullScreen', ok: t('Puede encender la pantalla'), missing: t('No puede encender la pantalla al sonar'), fix: t('Permitir') },
  { id: 'battery', ok: t('Funciona aunque lleve rato sin usarse'), missing: t('El ahorro de batería puede retrasar las alarmas que pongan otros'), fix: t('Permitir') },
  { id: 'volume', ok: t('El volumen de las alarmas está subido'), missing: t('El volumen de las alarmas está a cero'), fix: t('Subir') },
]

const Title = () => <h2 className="text-xl font-bold text-brand-text flex items-center gap-2"><AlarmClock size={20} /> {t('Alarma')}</h2>

/** En la app de Android: alarma de verdad, con sus permisos. */
export const AndroidAlarm = () => {
  const status = useAndroidStatus()
  const [tested, setTested] = useState(false)
  if (!android || !status) return null
  return (
    <section className="card space-y-4">
      <Title />
      <p className="text-sm text-brand-muted">{t('Suena como la de un despertador, con Bibis cerrada y la pantalla apagada.')}</p>
      <ul className="space-y-2">
        {CHECKS.map(({ id, ok, missing, fix }) => (
          <li key={id} className="flex items-center justify-between gap-3 text-sm">
            <span className={status[id] ? '' : 'font-bold text-red-700'}>{status[id] ? '✓ ' + ok : missing}</span>
            {!status[id] && <button className="btn-small shrink-0" onClick={() => android!.fix(id)}>{fix}</button>}
          </li>
        ))}
        <li className={`text-sm ${status.linked ? '' : 'font-bold text-red-700'}`}>
          {status.linked ? t('✓ Se entera de las alarmas puestas desde otro móvil, en unos 15 minutos como mucho')
            : t('Solo se entera de las alarmas puestas desde otro móvil al abrir Bibis aquí')}
        </li>
      </ul>
      <button className="btn-primary w-full" onClick={() => { android!.test(); setTested(true) }}>{t('Probar la alarma')}</button>
      {tested && <p role="status" className="text-sm font-medium text-green-700">{t('Sonará en 10 segundos. Apaga la pantalla para probarla bien.')}</p>}
    </section>
  )
}

/** En el iPhone: la web le pasa la hora a un atajo, que la pone en el Reloj. */
export const IPhoneClock = () => {
  const { plus, openPlus } = useBaby()
  const [on, setOn] = useState(usesClock)
  const change = (value: boolean) => { if (value && !plus) return openPlus('alarm'); setUsesClock(value); setOn(value) }
  return (
    <section className="card space-y-4">
      <Title />
      <p className="text-sm text-brand-muted">
        {t('Bibis puede poner la alarma en el Reloj del iPhone, para que suene como un despertador. Hay que preparar un atajo una sola vez:')}
      </p>
      <details open={!on}>
        <summary className="font-medium text-brand-accent cursor-pointer py-2">{t('Cómo preparar el atajo')}</summary>
        <ol className="list-decimal pl-5 space-y-2 text-sm mt-1">
          <li>{t('Abre la app Atajos y toca «+».')}</li>
          <li>{t('Busca y añade la acción «Obtener fechas de la entrada».')}</li>
          <li>{t('Debajo, añade «Crear alarma» (de Reloj) y elige como hora el resultado anterior, «Fechas».')}</li>
          <li>{t('Ponle de nombre exactamente «{0}» y guárdalo.', SHORTCUT)}</li>
        </ol>
      </details>
      <label className="row">
        <input type="checkbox" className="size-5 accent-brand-accent" checked={on} onChange={e => change(e.target.checked)} />
        <span className="font-medium">{t('Ya lo tengo: enseñar el botón del Reloj')}</span>
      </label>
      {on && <a className="btn-secondary w-full block text-center" href={clockLink(new Date(Date.now() + 2 * 60000))}>{t('Probar: alarma dentro de 2 minutos')}</a>}
      <p className="text-sm text-brand-muted">{t('Si luego cambia la hora de la toma, la alarma del Reloj no se mueve sola: hay que quitarla allí.')}</p>
    </section>
  )
}
