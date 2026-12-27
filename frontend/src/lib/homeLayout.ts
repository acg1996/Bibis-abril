import { useState } from 'react'
import { t } from './i18n'

/** Qué widgets hay en Inicio y en qué orden. Se guarda en cada móvil: cada uno tiene el suyo. */

export const WIDGETS = [
  { id: 'next', label: t('Próxima toma'), hint: t('Hora, última toma y alarmas'), big: true },
  { id: 'quick', label: t('Botones rápidos'), hint: t('Los que elijas'), big: true },
  { id: 'today', label: t('Para hoy'), hint: t('Vitamina D, baño, medicinas, citas y vacunas'), big: true },
  { id: 'day', label: t('Lo apuntado cada día'), hint: t('Totales y lista del día'), big: true },
  { id: 'last', label: t('Última toma'), hint: t('Cuánto hace y cuánto tomó'), big: false },
  { id: 'milk', label: t('Leche de hoy'), hint: t('Mililitros y número de tomas'), big: false },
  { id: 'diapers', label: t('Pañales de hoy'), hint: t('Cuántos y el último'), big: false },
  { id: 'sleep', label: t('Sueño'), hint: t('Si duerme, desde cuándo, y el total de hoy'), big: false },
  { id: 'bath', label: t('Baño'), hint: t('Cuándo fue el último'), big: false },
  { id: 'vitamin', label: t('Vitamina D'), hint: t('Si ya la ha tomado hoy'), big: false },
  { id: 'temperature', label: t('Temperatura'), hint: t('La última medida'), big: false },
  { id: 'weight', label: t('Peso'), hint: t('El último apuntado'), big: false },
  { id: 'appointment', label: t('Próxima cita'), hint: t('Qué y cuándo'), big: false },
  { id: 'shopping', label: t('Lista de la compra'), hint: t('Lo que falta'), big: false },
  { id: 'photo', label: t('Foto del último hito'), hint: t('La foto más reciente de Hitos'), big: false },
] as const

export type WidgetId = typeof WIDGETS[number]['id']

export const QUICK_ACTIONS = [
  { id: 'bottle', label: t('Biberón') },
  { id: 'breast', label: t('Pecho') },
  { id: 'sleep', label: t('Sueño') },
  { id: 'pee', label: t('Pis') },
  { id: 'poop', label: t('Caca') },
  { id: 'both', label: t('Pis y caca') },
  { id: 'bath', label: t('Baño') },
  { id: 'vitamin', label: t('Vitamina D') },
  { id: 'medicine', label: t('Medicina') },
  { id: 'temperature', label: t('Temperatura') },
  { id: 'symptom', label: t('Síntoma') },
  { id: 'growth', label: t('Medidas') },
  { id: 'appointment', label: t('Cita') },
  { id: 'milestone', label: t('Hito') },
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
