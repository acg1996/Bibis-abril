import { useState } from 'react'

/** Qué widgets hay en Inicio y en qué orden. Se guarda en cada móvil: cada uno tiene el suyo. */

export const WIDGETS = [
  { id: 'next', label: 'Próxima toma', hint: 'Hora, última toma y alarmas', big: true },
  { id: 'quick', label: 'Botones rápidos', hint: 'Los que elijas', big: true },
  { id: 'today', label: 'Para hoy', hint: 'Vitamina D, baño, medicinas, citas y vacunas', big: true },
  { id: 'day', label: 'Lo apuntado cada día', hint: 'Totales y lista del día', big: true },
  { id: 'last', label: 'Última toma', hint: 'Cuánto hace y cuánto tomó', big: false },
  { id: 'milk', label: 'Leche de hoy', hint: 'Mililitros y número de tomas', big: false },
  { id: 'diapers', label: 'Pañales de hoy', hint: 'Cuántos y el último', big: false },
  { id: 'sleep', label: 'Sueño', hint: 'Si duerme, desde cuándo, y el total de hoy', big: false },
  { id: 'bath', label: 'Baño', hint: 'Cuándo fue el último', big: false },
  { id: 'vitamin', label: 'Vitamina D', hint: 'Si ya la ha tomado hoy', big: false },
  { id: 'temperature', label: 'Temperatura', hint: 'La última medida', big: false },
  { id: 'weight', label: 'Peso', hint: 'El último apuntado', big: false },
  { id: 'appointment', label: 'Próxima cita', hint: 'Qué y cuándo', big: false },
  { id: 'shopping', label: 'Lista de la compra', hint: 'Lo que falta', big: false },
  { id: 'photo', label: 'Foto del último hito', hint: 'La foto más reciente de Hitos', big: false },
] as const

export type WidgetId = typeof WIDGETS[number]['id']

export const QUICK_ACTIONS = [
  { id: 'bottle', label: 'Biberón' },
  { id: 'breast', label: 'Pecho' },
  { id: 'sleep', label: 'Sueño' },
  { id: 'pee', label: 'Pis' },
  { id: 'poop', label: 'Caca' },
  { id: 'both', label: 'Pis y caca' },
  { id: 'bath', label: 'Baño' },
  { id: 'vitamin', label: 'Vitamina D' },
  { id: 'medicine', label: 'Medicina' },
  { id: 'temperature', label: 'Temperatura' },
  { id: 'symptom', label: 'Síntoma' },
  { id: 'growth', label: 'Medidas' },
  { id: 'appointment', label: 'Cita' },
  { id: 'milestone', label: 'Hito' },
] as const

export type QuickId = typeof QUICK_ACTIONS[number]['id']

export interface HomeLayout {
  /** `wide` = ocupa todo el ancho. */
  widgets: { id: WidgetId; wide: boolean }[]
  quick: QuickId[]
}

export const DEFAULT_LAYOUT: HomeLayout = {
  widgets: [{ id: 'next', wide: true }, { id: 'quick', wide: true }, { id: 'today', wide: true }, { id: 'day', wide: true }],
  quick: ['bottle', 'breast', 'sleep', 'pee', 'poop', 'both'],
}

const uniqueById = <T extends { id: string }>(items: T[]) => items.filter((item, i) => items.findIndex(other => other.id === item.id) === i)

/** Lo guardado puede ser de otra versión: se quita lo que ya no exista. */
function read(key: string): HomeLayout {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as HomeLayout | null
    if (!saved) return DEFAULT_LAYOUT
    return {
      widgets: uniqueById(saved.widgets.flatMap(({ id, wide }) => {
        const known = WIDGETS.find(widget => widget.id === id)
        return known ? [{ id, wide: known.big || Boolean(wide) }] : []
      })),
      quick: [...new Set(saved.quick)].filter(id => QUICK_ACTIONS.some(action => action.id === id)),
    }
  } catch {
    return DEFAULT_LAYOUT
  }
}

export function useHomeLayout(userId: string) {
  const key = `bibis-inicio:${userId}`
  const [layout, setLayout] = useState(() => read(key))
  const change = (next: HomeLayout) => {
    setLayout(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch (error) {
      console.warn('No se pudo guardar el diseño de Inicio:', error)
    }
  }
  return [layout, change] as const
}
