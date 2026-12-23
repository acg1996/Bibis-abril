import { useState } from 'react'
import { Download, Share2 } from 'lucide-react'

const downloadFile = (file: File) => {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

/** Genera un PDF, lo descarga y, si el móvil lo permite, ofrece compartirlo. */
export const PdfButton = ({ create, label = 'Descargar PDF' }: { create: () => Promise<File>; label?: string }) => {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [file, setFile] = useState<File | null>(null)

  const handleDownload = async () => {
    setLoading(true)
    setError('')
    setFile(null)
    try {
      const report = await create()
      downloadFile(report)
      setFile(report)
    } catch (err) {
      console.error('Error al generar el PDF:', err)
      setError('No se pudo generar el PDF. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  const handleShare = async () => {
    if (!file) return
    try {
      await navigator.share({ files: [file], title: file.name })
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError('No se pudo compartir el PDF.')
    }
  }

  return (
    <div className="space-y-3">
      <button onClick={() => void handleDownload()} disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2">
        <Download size={18} /> {loading ? 'Generando PDF...' : label}
      </button>
      {file && <p role="status" className="p-3 bg-green-100 text-green-800 rounded-lg text-sm break-words">PDF generado: {file.name}</p>}
      {file && Boolean(navigator.canShare?.({ files: [file] })) && (
        <button onClick={() => void handleShare()} className="btn-secondary w-full flex items-center justify-center gap-2">
          <Share2 size={18} /> Compartir PDF
        </button>
      )}
      {error && <p role="alert" className="p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</p>}
    </div>
  )
}
