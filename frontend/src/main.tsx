import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { loadLanguage, t } from './lib/i18n'

const root = createRoot(document.getElementById('root')!)

const showProblem = (text: string) => root.render(
  <main className="app-start-message">
    <h1>Bibis</h1>
    <p>{text}</p>
  </main>,
)

async function start() {
  await loadLanguage().catch(error => console.error('No se pudo cargar el idioma:', error)) // seguiría en castellano
  if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY) {
    showProblem(t('La aplicación no tiene configurada la conexión a los datos en esta versión.'))
    return
  }
  // Guarda la app en el móvil para poder abrirla sin conexión.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}reminder-worker.js`).catch(error => console.warn('Sin modo sin conexión:', error))
  }
  const [{ default: App }, { startAppearance }] = await Promise.all([import('./App.tsx'), import('./lib/appearance')])
  startAppearance()
  root.render(<StrictMode><App /></StrictMode>)
}

start().catch(error => {
  console.error('Error al iniciar:', error)
  showProblem(t('No se pudo iniciar la aplicación. Recarga la página para intentarlo de nuevo.'))
})
