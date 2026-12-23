import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Lista los archivos de la app para que el service worker los guarde y funcione sin conexión. */
const precache = (): Plugin => ({
  name: 'bibis-precache',
  apply: 'build',
  writeBundle({ dir }, bundle) {
    const files = Object.keys(bundle).filter(file => file.startsWith('assets/')).sort()
    writeFileSync(join(dir!, 'precache.json'), JSON.stringify([...files, 'icon-192.png', 'manifest.webmanifest']))
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), precache()],
  base: './', // Esto permite que el proyecto funcione en subcarpetas de GitHub Pages
})
