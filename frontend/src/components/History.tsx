interface Feeding {
  id: string;
  created_at: string;
  amount_ml: number;
  milk_type: 'Materna' | 'Formula' | 'Mezcla';
  notes?: string;
}

interface HistoryProps {
  feedings: Feeding[] | undefined;
}

export const History = ({ feedings }: HistoryProps) => {
  if (!feedings || feedings.length === 0) {
    return (
      <div className="p-8 text-center text-brand-muted">
        <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4 opacity-50">
          <path d="M9 11l6 6L3 21v-8h2"/>
          <path d="M11 9l7 3-3-7"/>
        </svg>
        <p className="text-lg font-medium">No hay registros hoy</p>
        <p className="text-sm mt-2">Añade tu primera toma para ver el historial</p>
      </div>
    )
  }

  return (
    <div className="p-4 bg-white rounded-[16px] shadow-soft border border-brand-secondary max-w-md mx-auto">
      <h3 className="text-xl font-bold mb-6 text-brand-text">Historial de Hoy</h3>
      <div className="space-y-4">
        {feedings.map((feeding) => (
          <div key={feeding.id} className="flex justify-between items-center p-4 bg-brand-primary rounded-[12px] border border-brand-secondary">
            <div className="flex flex-col">
              <span className="text-lg font-bold text-brand-accent">{feeding.amount_ml} ml</span>
              <span className="text-xs text-brand-muted uppercase tracking-wider">{feeding.milk_type}</span>
            </div>
            <div className="text-right">
              <p className="text-sm font-medium text-brand-text">
                {new Date(feeding.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
