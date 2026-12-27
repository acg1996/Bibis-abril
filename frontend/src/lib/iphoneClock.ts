/** Una web no puede tocar el Reloj del iPhone, pero sí pedírselo a un atajo de la app Atajos. */

export const SHORTCUT = 'Alarma Bibis'
const KEY = 'bibis-reloj'

export const isIPhone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

export const usesClock = () => isIPhone && localStorage.getItem(KEY) === 'si'
export const setUsesClock = (on: boolean) => localStorage.setItem(KEY, on ? 'si' : 'no')

export const clockLink = (time: Date) => {
  const text = `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`
  return `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT)}&input=text&text=${encodeURIComponent(text)}`
}
