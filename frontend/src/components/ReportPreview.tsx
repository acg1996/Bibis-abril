import { useState, useEffect } from 'react'
import { FileText } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { generateReport } from '../utils/reportGenerator'

export const ReportPreview = ({ babyName: displayBabyName }: { babyName?: string }) => {
  const [loading, setLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [period, setPeriod] = useState<'weekly' | 'monthly' | 'total'>('weekly')

  useEffect(() => {
    const fetchSettings = async () => {
      const { data } = await supabase.from('settings').select('*').limit(1)
      if (data && data.length > 0 && displayBabyName) {
        // El nombre viene del props
      }
    }
    fetchSettings()
  }, [])

  const handleGeneratePDF = async () => {
    setLoading(true)
    setError(null)
    try {
      await generateReport(period)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="card">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-3 bg-brand-accent/10 rounded-full">
          <FileText className="text-brand-accent" />
        </div>
        <h3 className="text-2xl font-bold text-brand-text">Reporte de Datos</h3>
      </div>
      <p className="text-brand-muted mb-8 leading-relaxed">
        Aquí podrás ver un resumen detallado de la evolución de la alimentación de {displayBabyName || 'Abril'} y descargar el PDF con estadísticas clave y el historial de tomas.
      </p>
      
      <div className="flex flex-col gap-4 mb-8">
        <label className="font-medium text-brand-text">Selecciona el periodo:</label>
        <div className="flex gap-2">
          {(['weekly', 'monthly', 'total'] as const).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`flex-1 py-2 px-4 rounded-lg border transition-all ${
                period === p 
                  ? 'bg-brand-accent border-brand-accent text-white' 
                  : 'bg-brand-primary border-brand-secondary text-brand-text'
              }`}
            >
              {p === 'weekly' ? 'Semanal' : p === 'monthly' ? 'Mensual' : 'Total'}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 text-red-600 rounded-lg text-sm border border-red-100">
          {error}
        </div>
      )}
      <button 
        onClick={handleGeneratePDF}
        disabled={loading}
        className={`btn-primary w-full ${loading ? 'opacity-50 cursor-not-allowed' : ''}`}
      >
        {loading ? 'Generando PDF...' : `Generar Reporte ${period === 'weekly' ? 'Semanal' : period === 'monthly' ? 'Mensual' : 'Total'}`}
      </button>
    </div>
  )
}
