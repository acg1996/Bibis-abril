import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { Clock } from 'lucide-react'

export const FeedingForm = () => {
  const [amount, setAmount] = useState<number>(120)
  const [type, setType] = useState<'Materna' | 'Formula' | 'Mezcla'>('Materna')
  const [notes, setNotes] = useState<string>('')
  const [intervalMinutes, setIntervalMinutes] = useState<number>(240)
  const [loading, setLoading] = useState<boolean>(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  // Cargar intervalo por defecto desde settings
  useEffect(() => {
    const fetchDefaultInterval = async () => {
      const { data } = await supabase.from('settings').select('interval_minutes').single()
      if (data && data.interval_minutes) {
        setIntervalMinutes(data.interval_minutes)
      }
    }
    fetchDefaultInterval()
  }, [])

  const quickAmounts = [30, 60, 90, 120, 150, 180]
  const milkTypes = [
    { label: 'Materna', value: 'Materna' },
    { label: 'Fórmula', value: 'Formula' },
    { label: 'Mezcla', value: 'Mezcla' },
  ]

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    // Validación básica
    if (!amount || amount <= 0) {
      alert('Por favor ingresa una cantidad válida')
      return
    }

    setLoading(true)
    setSuccessMessage(null)

    try {
      const { data, error } = await supabase.from('feedings').insert({
        amount_ml: amount,
        milk_type: type,
        notes: notes,
        interval_minutes: intervalMinutes,
      }).select().single()

      if (error) throw error

      // Resetear formulario
      setAmount(120)
      setType('Materna')
      setNotes('')
      setIntervalMinutes(240)

      setSuccessMessage('¡Toma registrada con éxito! 🎉')
      
      // Auto-cerrar mensaje después de 3 segundos
      setTimeout(() => setSuccessMessage(null), 3000)

    } catch (err: any) {
      console.error('Error al guardar toma:', err)
      alert(`Error: ${err.message || 'No se pudo registrar la toma'}`)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="p-4 max-w-md mx-auto">
      <div className="card">
        {/* Confirmación de éxito */}
        {successMessage && (
          <div className="mb-6 p-4 bg-green-100 text-green-800 rounded-lg animate-fade-in">
            <p className="font-semibold">{successMessage}</p>
          </div>
        )}
        
        <h2 className="text-2xl font-bold mb-6 text-brand-text">Registrar Biberón</h2>
        
        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Quick Select Amounts */}
          <div className="space-y-3">
            <label className="flex items-center gap-2 font-medium text-brand-muted">
              <span className="text-sm">Cantidad (ml)</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              {quickAmounts.map(amt => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setAmount(amt)}
                  className={`p-3 rounded-[12px] border transition-all ${
                    amount === amt 
                    ? 'bg-brand-accent border-brand-accent text-white shadow-md' 
                    : 'bg-brand-primary border-brand-secondary text-brand-text'
                  }`}
                >
                  {amt}
                </button>
              ))}
            </div>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full p-3 rounded-[12px] border border-brand-secondary bg-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-accent"
              placeholder="Otra cantidad"
            />
          </div>

          <div className="space-y-3">
            <label className="flex items-center gap-2 font-medium text-brand-muted">
              <span className="text-sm">Tipo de Leche</span>
            </label>
            <div className="flex gap-2">
              {milkTypes.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setType(m.value as any)}
                  className={`flex-1 p-3 rounded-[12px] border transition-all font-bold ${
                    type === m.value 
                    ? 'bg-brand-accent border-brand-accent text-white shadow-md' 
                    : 'bg-brand-primary border-brand-secondary text-brand-text'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <label className="flex items-center gap-2 font-medium text-brand-muted">
              <span className="text-sm">Intervalo de la próxima toma (min)</span>
            </label>
            <div className="flex items-center gap-2">
              <Clock size={18} className="text-brand-muted" />
              <input
                type="number"
                value={intervalMinutes}
                onChange={(e) => setIntervalMinutes(parseInt(e.target.value) || 0)}
                className="flex-1 p-3 rounded-[12px] border border-brand-secondary bg-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-accent"
                placeholder="Ej: 240"
              />
            </div>
          </div>

          <div className="space-y-3">
            <label className="flex items-center gap-2 font-medium text-brand-muted">
              <span className="text-sm">Notas</span>
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-3 rounded-[12px] border border-brand-secondary bg-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-accent"
              placeholder="Ej: se durmió rápido..."
              rows={3}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full"
          >
            {loading ? 'Guardando...' : 'Registrar'}
          </button>
        </form>
      </div>
    </div>
  )
}
