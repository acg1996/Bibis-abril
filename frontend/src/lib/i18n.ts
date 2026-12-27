/**
 * Idiomas. Los textos se escriben en castellano dentro del código y esa frase es la clave:
 * src/locales/ca.ts y en.ts tienen su traducción. `npm run idiomas` avisa si falta alguna.
 */

export const LANGUAGES = [
  { id: 'es', label: 'Castellano' },
  { id: 'ca', label: 'Català' },
  { id: 'en', label: 'English' },
] as const

export type Language = typeof LANGUAGES[number]['id']

const KEY = 'bibis-idioma'

/** El elegido en Ajustes y, si no, el del móvil. Quien no lea ninguno de los tres verá inglés. */
const detect = (): Language => {
  let saved: string | null = null
  try { saved = localStorage.getItem(KEY) } catch { /* sin guardar */ }
  const known = (code: string | null) => LANGUAGES.find(language => language.id === code?.slice(0, 2).toLowerCase())?.id
  return known(saved) ?? navigator.languages.map(known).find(Boolean) ?? 'en'
}

export const language = detect()
document.documentElement.lang = language

/** Formato de fechas y horas. */
export const locale = language === 'es' ? 'es-ES' : language === 'ca' ? 'ca-ES' : navigator.language === 'en-US' ? 'en-US' : 'en-GB'

let texts: Record<string, string> = {}

/** Hay que esperarla antes de cargar la app: muchos textos se preparan al importar cada archivo. */
export async function loadLanguage() {
  if (language === 'ca') texts = (await import('../locales/ca')).default
  if (language === 'en') texts = (await import('../locales/en')).default
}

export function saveLanguage(next: Language) {
  localStorage.setItem(KEY, next)
  window.location.reload()
}

/** Traduce una frase. `{0}`, `{1}`... se sustituyen por los valores. */
export const t = (text: string, ...values: unknown[]) =>
  (texts[text] ?? text).replace(/(\bde )?\{(\d)\}/g, (_, of: string | undefined, i) => {
    const value = String(values[Number(i)] ?? '')
    // En catalán, "de" se junta con la vocal que venga detrás: d'Abril, d'octubre.
    return of && language === 'ca' && /^h?[aeiouàèéíòóú]/i.test(value) ? `d'${value}` : `${of ?? ''}${value}`
  })

/** Las dos frases llevan el número en `{0}`. Se escriben con t() para que `npm run idiomas` las encuentre. */
export const plural = (count: number, one: string, many: string) => count === 1 ? one : many

/** Un número tal como se escribe en cada idioma. */
export const number = (value: number | string) => language === 'en' ? String(value) : String(value).replace('.', ',')
