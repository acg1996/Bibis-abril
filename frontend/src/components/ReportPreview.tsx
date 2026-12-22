import { useState } from 'react'
import { Download, FileText, Share2 } from 'lucide-react'
import { createReportFile, PERIOD_LABELS, type ReportPeriod } from '../utils/reportGenerator'

const PERIODS = Object.entries(PERIOD_LABELS) as [ReportPeriod, string][]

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

export const ReportPreview = ({ babyName }: { babyName: string }) => {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [period, setPeriod] = useState<ReportPeriod>('total')
  const [file, setFile] = useState<File | null>(null)

  const handleDownload = async () => {
    setLoading(true)
    setError('')
    setFile(null)
    try {
      const report = await createReportFile(period, babyName)
      downloadFile(report)
      setFile(report)
    } catch (err) {
      console.error('Error al generar el reporte:', err)
      setError('No se pudo generar el reporte. Comprueba la conexión e inténtalo de nuevo.')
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

  const canShare = file !== null && Boolean(navigator.canShare?.({ files: [file] }))

  return (
    <div className="p-4 max-w-md mx-auto">
      <div className="card">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-3 bg-brand-accent/10 rounded-full">
            <FileText className="text-brand-accent" />
          </div>
          <h2 className="text-2xl font-bold text-brand-text">Reporte de datos</h2>
        </div>

        <p className="font-medium text-brand-text mb-3">Selecciona el periodo:</p>
        <div className="flex gap-2 mb-6">
          {PERIODS.map(([value, label]) => (
            <button
              key={value}
              aria-pressed={period === value}
              onClick={() => { setPeriod(value); setFile(null) }}
              className={`choice flex-1 ${period === value ? 'selected' : ''}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="bg-brand-secondary/50 rounded-lg p-4 mb-6">
          <h3 className="font-bold text-brand-text mb-2">¿Qué incluye el PDF?</h3>
          <ul className="text-sm text-brand-muted space-y-1 list-disc list-inside">
            <li>Resumen con totales, medias e intervalos</li>
            <li>Distribución por tipo de leche</li>
            <li>Detalle día a día con la vitamina D</li>
            <li>Historial completo con horas y notas</li>
          </ul>
        </div>

        {error && <p role="alert" className="mb-4 p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</p>}
        {file && <p role="status" className="mb-4 p-3 bg-green-100 text-green-800 rounded-lg text-sm">PDF generado: {file.name}</p>}

        <button
          onClick={() => void handleDownload()}
          disabled={loading}
          className="btn-primary w-full flex items-center justify-center gap-2"
        >
          <Download size={18} /> {loading ? 'Generando PDF...' : 'Descargar PDF'}
        </button>
        {canShare && (
          <button
            onClick={() => void handleShare()}
            className="btn-secondary w-full mt-3 flex items-center justify-center gap-2"
          >
            <Share2 size={18} /> Compartir PDF
          </button>
        )}
      </div>
    </div>
  )
}
