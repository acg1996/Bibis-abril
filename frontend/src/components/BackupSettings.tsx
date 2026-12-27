import { useState } from 'react'
import { Archive } from 'lucide-react'
import { createBackup, findMissing, markBackup, otherBabyOf, readBackup, restoreMissing } from '../lib/backup'
import { useBaby } from '../lib/baby'
import { formatWhen } from '../utils/dateHelpers'
import { PdfButton } from './PdfButton'
import { t } from '../lib/i18n'

export const BackupSettings = () => {
  const { data, family, parents, plus, refresh } = useBaby()
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const last = data.settings.last_backup_at

  const saved = async () => {
    try {
      await markBackup()
      await refresh()
    } catch (error) {
      // La copia ya está hecha: solo falla el recordatorio.
      console.warn('No se pudo apuntar la fecha de la copia:', error)
    }
  }

  const restore = async (file: File) => {
    setMessage(null)
    setBusy(t('Comparando la copia...'))
    try {
      const backup = await readBackup(file).catch(() => null)
      if (!backup) {
        setMessage({ ok: false, text: t('Ese archivo no es una copia de Bibis.') })
        return
      }
      const other = otherBabyOf(backup, family.babies)
      if (other) {
        setMessage({ ok: false, text: t('Esa copia es de {0}. Cámbiate a ese bebé y vuelve a intentarlo.', other.name) })
        return
      }
      const missing = await findMissing(backup)
      if (missing.total === 0) {
        setMessage({ ok: true, text: t('No falta nada: todo lo de esa copia ya está en Bibis.') })
        return
      }
      if (!window.confirm(t('Copia del {0}.', formatWhen(backup.created_at)) + '\n\n' + t('Se añadirá lo que falta: {0}.', missing.summary) + '\n\n' +
        t('Lo que ya existe no cambia, pero volverá lo que hayáis borrado después de esa copia. ¿Restaurar?'))) return
      setBusy(t('Restaurando, no cierres Bibis...'))
      const { restored, failed } = await restoreMissing(backup, missing, parents)
      await refresh()
      setMessage(failed === 0
        ? { ok: true, text: t('Restaurado: {0} registros.', restored) }
        : { ok: false, text: t('Se han restaurado {0} registros, pero {1} elementos no se han podido recuperar.', restored, failed) + (plus ? '' : ' ' + t('Los de Salud, los hitos y la compra necesitan Bibis Plus.')) })
    } catch (error) {
      console.error('Error al restaurar:', error)
      setMessage({ ok: false, text: t('No se pudo terminar. Comprueba la conexión y repítelo: no se duplicará nada.') })
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="card space-y-4">
      <h2 className="text-xl font-bold text-brand-text flex items-center gap-2"><Archive size={20} /> {t('Copia de seguridad')}</h2>
      <p className="text-sm text-brand-muted">
        {t('Un archivo con todos los registros y las fotos. Guárdalo en iCloud o en el ordenador: lleva datos de salud, no lo compartas.')}
      </p>
      <p className="text-sm font-medium">{last ? t('Última copia: {0}', formatWhen(last)) : t('Aún no hay ninguna copia.')}</p>
      <PdfButton label={t('Hacer una copia')} what={t('la copia')} done={t('Copia lista')} create={() => createBackup(parents)} onSaved={() => void saved()} />
      <label className={`btn-secondary w-full block text-center cursor-pointer ${busy ? 'opacity-50' : ''}`}>
        {busy || t('Restaurar una copia')}
        <input id="restaurar-copia" type="file" accept=".json,application/json" className="sr-only" disabled={Boolean(busy)}
          onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void restore(file) }} />
      </label>
      {message && <p role={message.ok ? 'status' : 'alert'} className={`text-sm font-medium ${message.ok ? 'text-green-700' : 'text-red-700'}`}>{message.text}</p>}
    </section>
  )
}
