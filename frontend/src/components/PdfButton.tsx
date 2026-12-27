import { useState } from 'react'
import { Download, Share2 } from 'lucide-react'
import { android, saveInAndroid } from '../lib/android'
import { t } from '../lib/i18n'

const canShare = (file: File) => Boolean(navigator.canShare?.({ files: [file] }))

const downloadFile = async (file: File) => {
  if (android) return saveInAndroid(file)
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

interface Props {
  create: () => Promise<File>
  label?: string
  /** Cómo se nombra el archivo en los mensajes. */
  what?: string
  done?: string
  /** Para cuando no es la acción principal de la pantalla. */
  secondary?: boolean
  /** El archivo ya está fuera de la app: descargado o compartido. */
  onSaved?: () => void
}

/** Genera un archivo (PDF o copia), lo descarga y, si el móvil lo permite, ofrece compartirlo. */
export const PdfButton = ({ create, label = t('Descargar PDF'), what = t('el PDF'), done = t('PDF generado'), secondary, onSaved }: Props) => {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [file, setFile] = useState<File | null>(null)

  const handleDownload = async () => {
    setLoading(true)
    setError('')
    setFile(null)
    try {
      const report = await create()
      setFile(report)
      // En el iPhone, un archivo que no es PDF se guarda mejor desde el menú de compartir.
      if (report.type === 'application/pdf' || !canShare(report) || !matchMedia('(pointer: coarse)').matches) {
        await downloadFile(report)
        onSaved?.()
      }
    } catch (err) {
      console.error('Error al generar el archivo:', err)
      setError(t('No se pudo generar {0}. Comprueba la conexión e inténtalo de nuevo.', what))
    } finally {
      setLoading(false)
    }
  }

  const handleShare = async () => {
    if (!file) return
    try {
      await navigator.share({ files: [file], title: file.name })
      onSaved?.()
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError(t('No se pudo compartir {0}.', what))
    }
  }

  return (
    <div className="space-y-3">
      <button onClick={() => void handleDownload()} disabled={loading} className={`${secondary ? 'btn-secondary' : 'btn-primary'} w-full flex items-center justify-center gap-2`}>
        <Download size={18} /> {loading ? t('Preparando...') : label}
      </button>
      {file && <p role="status" className="p-3 bg-green-100 text-green-800 rounded-lg text-sm break-words">{done}: {file.name}</p>}
      {file && canShare(file) && (
        <button onClick={() => void handleShare()} className="btn-secondary w-full flex items-center justify-center gap-2">
          <Share2 size={18} /> {t('Guardar o compartir')}
        </button>
      )}
      {error && <p role="alert" className="p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</p>}
    </div>
  )
}
