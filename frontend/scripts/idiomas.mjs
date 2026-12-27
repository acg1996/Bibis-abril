// Comprueba que todos los textos de la app están traducidos al catalán y al inglés: `npm run idiomas`.
import { readdirSync, readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

const src = new URL('../src/', import.meta.url)
const files = readdirSync(src, { recursive: true }).map(String).filter(file => /\.tsx?$/.test(file) && !file.startsWith('locales'))
const unquote = text => text.replaceAll('\\n', '\n').replaceAll("\\'", "'").replaceAll('\\\\', '\\')

const used = new Map()
for (const file of files) {
  const code = readFileSync(new URL(file.replaceAll('\\', '/'), src), 'utf8')
  const add = text => used.set(unquote(text), [...(used.get(unquote(text)) ?? []), file])
  for (const [, text] of code.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) add(text)
  // Los nombres de los hitos se guardan en castellano y se traducen al enseñarlos.
  if (file.endsWith('milestones.ts')) {
    for (const [, text] of code.slice(code.indexOf('const IDEAS'), code.indexOf('const normalize')).matchAll(/'([A-ZÁÉÍÓÚ][^']*)'/g)) add(text)
  }
}

const holes = text => [...text.matchAll(/\{\d\}/g)].map(String).sort().join()
let problems = 0
const problem = text => { problems++; console.log(text) }
if (process.argv.includes('--lista')) for (const [text, where] of used) console.log(`${where[0]}\t${JSON.stringify(text)}`)
else for (const language of ['ca', 'en']) {
  const code = stripTypeScriptTypes(readFileSync(new URL(`locales/${language}.ts`, src), 'utf8'))
  const { default: texts } = await import(`data:text/javascript,${encodeURIComponent(code)}`)
  for (const [text, where] of used) {
    if (!(text in texts)) problem(`${language}: falta «${text}» (${where[0]})`)
    else if (holes(text) !== holes(texts[text])) problem(`${language}: no coinciden los huecos de «${text}»`)
  }
  for (const text of Object.keys(texts)) if (!used.has(text)) problem(`${language}: sobra «${text}»`)
}
if (problems > 0) process.exit(1)
if (!process.argv.includes('--lista')) console.log(`${used.size} textos traducidos.`)
