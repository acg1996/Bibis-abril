import { android } from './android'
import { t } from './i18n'

/** Colores y modo claro u oscuro. Se guarda en cada móvil; index.html lo aplica antes de pintar. */

export const PALETTES = [
  { id: 'terracota', label: t('Terracota') },
  { id: 'salvia', label: t('Salvia') },
  { id: 'cielo', label: t('Cielo') },
  { id: 'lavanda', label: t('Lavanda') },
  { id: 'rosa', label: t('Rosa') },
  { id: 'grafito', label: t('Grafito') },
] as const

export const MODES = [
  { id: 'auto', label: t('Como el móvil') },
  { id: 'light', label: t('Claro') },
  { id: 'dark', label: t('Oscuro') },
] as const

export const DEFAULT_PALETTE = 'terracota'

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
    palette: PALETTES.find(p => p.id === saved?.palette)?.id ?? DEFAULT_PALETTE,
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
