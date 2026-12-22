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
        No hay registros hoy.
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
