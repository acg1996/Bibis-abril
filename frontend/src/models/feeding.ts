import { useState, useEffect } from 'react'

export interface Feeding {
  id: string;
  created_at: string;
  amount_ml: number;
  milk_type: 'Materna' | 'Formula' | 'Mezcla';
  notes?: string;
  interval_minutes?: number;
}

const defaultAmounts = [30, 60, 90, 120, 150, 180] as const

export interface QuickAddFormProps {
  onQuickAdd: (amount_ml: number, milk_type: Feeding['milk_type']) => void
}

const QuickAddForm = ({ onQuickAdd }: QuickAddFormProps) => {
  const [isOpen, setIsOpen] = useState(false)
  const [amount, setAmount] = useState<number>(120)
  const [type, setType] = useState<'Materna' | 'Formula' | 'Mezcla'>('Materna')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onQuickAdd(amount, type)
    setIsOpen(false)
  }

  if (!isOpen) return null
  
  return (
    <form onSubmit={handleSubmit} className="flex gap-2 items-center mb-4">
      <select 
        value={type} 
        onChange={(e) => setType(e.target.value as any)}
        className="p-2 rounded border bg-brand-primary text-brand-text"
      >
        <option value="Materna">🤱 Materna</option>
        <option value="Formula">🍼 Fórmula</option>
        <option value="Mezcla">🔄 Mezcla</option>
      </select>
      
      <input 
        type="number"
        min="0"
        max="300"
        value={amount}
        onChange={(e) => setAmount(Number(e.target.value))}
        className="w-20 p-2 rounded border bg-brand-primary text-brand-text text-center font-bold"
      />
      
      <button 
        type="submit"
        className="p-2 bg-green-500 text-white rounded hover:bg-green-600 transition-colors flex items-center gap-1"
      >
        ⚡ Agregar
      </button>
      <button 
        type="button"
        onClick={() => setIsOpen(false)}
        className="p-2 bg-gray-300 text-gray-600 rounded hover:bg-gray-400 transition-colors"
      >
        ✕ Cancelar
      </button>
    </form>
  )
}

export interface EditButtonProps {
  id: string;
  onEdit: (id: string) => void;
}

const EditButton = ({ id, onEdit }: EditButtonProps) => (
  <button 
    onClick={() => onEdit(id)}
    className="p-1 text-blue-600 hover:bg-blue-50 rounded transition-colors"
    title="Editar toma"
  >
    ✏️
  </button>
)

export interface DeleteButtonProps {
  id: string;
  onDelete: () => void;
}

const DeleteButton = ({ id, onDelete }: DeleteButtonProps) => (
  <button 
    onClick={onDelete}
    className="p-1 text-red-600 hover:bg-red-50 rounded transition-colors"
    title="Eliminar toma"
  >
    🗑️
  </button>
)

export default QuickAddForm
