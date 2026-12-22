import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'

const root = createRoot(document.getElementById('root')!)

if (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_ANON_KEY) {
  root.render(
    <main className="app-start-message">
      <h1>Bibis Abril</h1>
      <p>La aplicación no tiene configurada la conexión a los datos en esta versión.</p>
    </main>,
  )
} else {
  void import('./App.tsx').then(({ default: App }) => {
    root.render(<StrictMode><App /></StrictMode>)
  }).catch(() => {
    root.render(
      <main className="app-start-message">
        <h1>Bibis Abril</h1>
        <p>No se pudo iniciar la aplicación. Recarga la página para intentarlo de nuevo.</p>
      </main>,
    )
  })
}
