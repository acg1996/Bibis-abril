import { android } from './android'

/** Colores y modo claro u oscuro. Se guarda en cada móvil; index.html lo aplica antes de pintar. */

export const PALETTES = [
  { id: 'terracota', label: 'Terracota' },
  { id: 'salvia', label: 'Salvia' },
  { id: 'cielo', label: 'Cielo' },
  { id: 'lavanda', label: 'Lavanda' },
  { id: 'rosa', label: 'Rosa' },
  { id: 'grafito', label: 'Grafito' },
] as const

export const MODES = [
  { id: 'auto', label: 'Como el móvil' },
  { id: 'light', label: 'Claro' },
  { id: 'dark', label: 'Oscuro' },
] as const

export interface Appearance {
  palette: typeof PALETTES[number]['id']
  mode: typeof MODES[number]['id']
}

const KEY = 'bibis-aspecto'
const systemDark = window.matchMedia('(prefers-color-scheme: dark)')

export function readAppearance(): Appearance {
  let saved: Partial<Appearance> | null = null
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Appearance> | null
  } catch { /* se usa el de siempre */ }
  return {
    palette: PALETTES.find(p => p.id === saved?.palette)?.id ?? 'terracota',
    mode: MODES.find(m => m.id === saved?.mode)?.id ?? 'auto',
  }
}

function apply({ palette, mode }: Appearance) {
  const root = document.documentElement
  root.dataset.mode = mode === 'dark' || (mode === 'auto' && systemDark.matches) ? 'dark' : 'light'
  root.dataset.palette = palette
  // La barra de arriba del móvil, del mismo color que el fondo.
  const background = getComputedStyle(root).getPropertyValue('--color-brand-primary').trim()
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background)
  android?.look(background, root.dataset.mode === 'dark')
}

export function saveAppearance(appearance: Appearance) {
  apply(appearance)
  try {
    localStorage.setItem(KEY, JSON.stringify(appearance))
  } catch (error) {
    console.warn('No se pudo guardar el aspecto:', error)
  }
}

export function startAppearance() {
  apply(readAppearance())
  systemDark.addEventListener('change', () => apply(readAppearance()))
}
