import { useState } from 'react'
import { Archive } from 'lucide-react'
import { createBackup, findMissing, markBackup, readBackup, restoreMissing } from '../lib/backup'
import { useBaby } from '../lib/baby'
import { formatWhen } from '../utils/dateHelpers'
import { PdfButton } from './PdfButton'

export const BackupSettings = () => {
  const { data, parents, refresh } = useBaby()
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const last = data.settings?.last_backup_at

  const saved = async () => {
    if (!data.settings) return
    try {
      await markBackup(data.settings.id)
      await refresh()
    } catch (error) {
      // La copia ya está hecha: solo falla el recordatorio.
      console.warn('No se pudo apuntar la fecha de la copia:', error)
    }
  }

  const restore = async (file: File) => {
    setMessage(null)
    setBusy('Comparando la copia...')
    try {
      const backup = await readBackup(file).catch(() => null)
      if (!backup) {
        setMessage({ ok: false, text: 'Ese archivo no es una copia de Bibis.' })
        return
      }
      const missing = await findMissing(backup)
      if (missing.total === 0) {
        setMessage({ ok: true, text: 'No falta nada: todo lo de esa copia ya está en Bibis.' })
        return
      }
      if (!window.confirm(`Copia del ${formatWhen(backup.created_at)}.\n\nSe añadirá lo que falta: ${missing.summary}.\n\n` +
        'Lo que ya existe no cambia, pero volverá lo que hayáis borrado después de esa copia. ¿Restaurar?')) return
      setBusy('Restaurando, no cierres Bibis...')
      const { restored, failed } = await restoreMissing(backup, missing, parents)
      await refresh()
      setMessage(failed === 0
        ? { ok: true, text: `Restaurado: ${restored} registros.` }
        : { ok: false, text: `Se han restaurado ${restored} registros, pero ${failed} elementos no se han podido recuperar.` })
    } catch (error) {
      console.error('Error al restaurar:', error)
      setMessage({ ok: false, text: 'No se pudo terminar. Comprueba la conexión y repítelo: no se duplicará nada.' })
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="card space-y-4">
      <h2 className="text-xl font-bold text-brand-text flex items-center gap-2"><Archive size={20} /> Copia de seguridad</h2>
      <p className="text-sm text-brand-muted">
        Un archivo con todos los registros y las fotos. Guárdalo en iCloud o en el ordenador: lleva datos de salud, no lo compartas.
      </p>
      <p className="text-sm font-medium">{last ? `Última copia: ${formatWhen(last)}` : 'Aún no hay ninguna copia.'}</p>
      <PdfButton label="Hacer una copia" what="la copia" done="Copia lista" create={() => createBackup(parents)} onSaved={() => void saved()} />
      <label className={`btn-secondary w-full block text-center cursor-pointer ${busy ? 'opacity-50' : ''}`}>
        {busy || 'Restaurar una copia'}
        <input id="restaurar-copia" type="file" accept=".json,application/json" className="sr-only" disabled={Boolean(busy)}
          onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void restore(file) }} />
      </label>
      {message && <p role={message.ok ? 'status' : 'alert'} className={`text-sm font-medium ${message.ok ? 'text-green-700' : 'text-red-700'}`}>{message.text}</p>}
    </section>
  )
}
