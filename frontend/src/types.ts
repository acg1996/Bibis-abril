export type MilkType = 'Materna' | 'Formula' | 'Mezcla'

export interface Feeding {
  id: string
  created_at: string
  amount_ml: number
  milk_type: MilkType
  notes?: string | null
  interval_minutes?: number | null
}

export interface VitaminDLog {
  id: string
  created_at: string
  took: boolean
}

export interface AppSettings {
  id: number
  baby_name: string | null
  interval_minutes: number | null
}

export const DEFAULT_INTERVAL_MINUTES = 120

export const MILK_LABELS: Record<MilkType, string> = {
  Materna: 'Materna',
  Formula: 'Fórmula',
  Mezcla: 'Mezcla',
}
