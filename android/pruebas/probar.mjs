// Prueba la alarma en un Android simulado, con una página y un servidor falsos: no toca ningún dato real.
// Uso: node probar.mjs <apk de pruebas> <apk final> <carpeta de capturas>
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import http from 'node:http'

const [debugApk, releaseApk, shots] = process.argv.slice(2)
const FINAL = 'app.bibis.familias'
const APP = `${FINAL}.pruebas`
const CODE = 'app.bibis.abril' // el paquete de las clases
mkdirSync(shots, { recursive: true })

let bad = 0
const check = (name, passed, extra = '') => { if (!passed) bad++; console.log(passed ? 'ok   ' : 'FALLO', name, passed ? '' : extra) }
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1e8, timeout: 60000 })
const shell = command => {
  const start = Date.now()
  try { return adb('shell', command) } catch (error) { return String(error.stdout ?? '') } finally {
    // Si el simulador se atasca, los tiempos de esta prueba no valen.
    if (Date.now() - start > 8000) console.log(`LENTO ${Date.now() - start} ms: ${command.slice(0, 60)}`)
  }
}
/** Cuándo empezó a sonar según Android, sin contar lo que tarda en contestar el simulador. */
const rangAt = () => {
  const line = shell('logcat -d -v epoch -s Bibis').split('\n').filter(text => text.includes('Suena')).at(-1)
  return line ? Math.round(parseFloat(line) * 1000) : 0
}
const shot = name => writeFileSync(`${shots}/${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }))
const until = async (test, ms) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(500)) if (await test()) return true
  return false
}

// ---------- Servidor falso ----------
let next = { known: true }
const calls = []
let order = null, answer = null
const page = `<!doctype html><meta name=viewport content="width=device-width"><body><h1>Prueba</h1><script>
  window.paradas = 0; addEventListener('bibis-parada', () => paradas++)
  ;(async () => { for (;;) { try {
    const code = await (await fetch('orden')).text()
    if (code) { let out; try { out = await (0, eval)(code) } catch (e) { out = 'ERROR ' + e } await fetch('respuesta', { method: 'POST', body: JSON.stringify(out === undefined ? null : out) }) }
  } catch (e) {} await new Promise(r => setTimeout(r, 200)) } })()
</script>`
http.createServer(async (request, response) => {
  let body = ''
  for await (const part of request) body += part
  const path = request.url
  if (path === '/orden') { response.end(order ?? ''); order = null }
  else if (path === '/respuesta') { answer?.(JSON.parse(body)); response.end() }
  else if (path.startsWith('/rest/v1/rpc/')) {
    const name = path.slice(13)
    calls.push({ name, body: JSON.parse(body), key: request.headers.apikey })
    if (name === 'next_device_alarm') { response.setHeader('content-type', 'application/json'); response.end(JSON.stringify(next)) }
    else { response.statusCode = 204; response.end() }
  } else { response.setHeader('content-type', 'text/html'); response.end(page) }
}).listen(8099, '0.0.0.0')
const run = code => Promise.race([
  new Promise(resolve => { answer = resolve; order = code }),
  wait(20000).then(() => 'SIN RESPUESTA'),
])

// ---------- Qué está pasando en el dispositivo ----------
const deviceNow = () => Number(shell('date +%s').trim()) * 1000
const ringing = () => /ServiceRecord.*AlarmService/.test(shell(`dumpsys activity services ${APP}`))
const sounding = () => /state:started.*USAGE_ALARM/.test(shell('dumpsys audio'))
const alarmScreen = () => /(topResumedActivity|mResumedActivity|ResumedActivity).*AlarmActivity/.test(shell('dumpsys activity activities'))
const awake = () => /mWakefulness=Awake/.test(shell('dumpsys power'))
const openApp = async () => {
  shell('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard')
  shell(`am start -n ${APP}/${CODE}.MainActivity`)
  return until(async () => await run('1 + 1') === 2, 60000)
}
/** Como quien cierra Bibis y deja la tableta en la mesa. */
const leave = async () => {
  shell('input keyevent KEYCODE_HOME')
  await wait(1500)
  check('  la app está cerrada', await until(() => { shell(`am kill ${APP}`); return !shell(`pidof ${APP}`).trim() }, 15000))
  shell('dumpsys battery unplug; input keyevent KEYCODE_SLEEP')
  await wait(1500)
  shell('dumpsys deviceidle force-idle')
}
const tap = async text => {
  for (let i = 0; i < 8; i++) {
    shell('uiautomator dump /sdcard/v.xml')
    const box = shell('cat /sdcard/v.xml').match(new RegExp(`(?:text|content-desc)="${text}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`, 'i'))
    if (box) {
      const [a, b, c, d] = box.slice(1).map(Number)
      shell(`input tap ${(a + c) / 2} ${(b + d) / 2}`)
      return true
    }
    await wait(700)
  }
  return false
}

/** Con la app abierta la alarma se enseña en la web; en Android queda en la notificación. */
const stopFromNotification = async (text, name) => {
  shell('cmd statusbar expand-notifications')
  await wait(1500)
  shot(name)
  // Según la versión, la notificación sale plegada y sin botones.
  const done = await tap(text) || (await tap('(?:Expand|Expandir)') && await tap(text))
  shell('cmd statusbar collapse')
  return done
}

try {
  adb('install', '-r', debugApk)
  shell(`pm grant ${APP} android.permission.POST_NOTIFICATIONS`)
  // Desde Android 14 este permiso lo da la persona en los ajustes.
  shell(`appops set ${APP} SCHEDULE_EXACT_ALARM allow`)
  shell('media volume --stream 4 --set 5')
  check('abre la página', await openApp())
  await run(`BibisAndroid.look('#FDFCF0', false)`)
  await wait(500)
  shot('1_app')
  await run(`BibisAndroid.setLanguage('es')`)
  const status = JSON.parse(await run('BibisAndroid.status()'))
  console.log('estado inicial', status)
  check('permisos de fábrica', status.notifications && status.exact && status.fullScreen && !status.linked)

  // 1. Suena con la app cerrada, la pantalla apagada y Android en reposo.
  await run(`BibisAndroid.link('http://10.0.2.2:8099', 'clave-publica', 'clave-dispositivo', 'albert')`)
  check('sin tienda no hay precios ni compras', await run('BibisAndroid.prices()') === '{}' && await run('BibisAndroid.purchases()') === '[]')
  check('dispositivo enlazado', await run('BibisAndroid.linkedTo()') === 'albert')
  let due = deviceNow() + 30000
  next = { known: true, feeding: 'f1', due, ring: true }
  await run(`BibisAndroid.schedule('f1', ${due}, true)`)
  await leave()
  check('no suena antes de hora', !ringing())
  check('1 suena', await until(sounding, 60000))
  check('1 puntual', Math.abs(rangAt() - due) < 3000, rangAt() - due)
  check('1 enciende la pantalla y la enseña', await until(() => awake() && alarmScreen(), 8000))
  await wait(1500)
  shot('2_alarma')
  shell('input keyevent KEYCODE_BACK')
  await wait(800)
  check('1 atrás no la para', sounding())
  check('1 botón de parar', await tap('Parar alarma'))
  check('1 se calla', await until(() => !ringing() && !sounding(), 5000))
  check('1 avisa al servidor', await until(() => calls.some(c => c.name === 'stop_device_alarm' && c.body.p_feeding === 'f1' && c.body.p_key === 'clave-dispositivo' && c.key === 'clave-publica'), 8000))
  check('1 la página sabrá que se paró', await openApp() && await run('BibisAndroid.stoppedAlarm()') === 'f1')
  await run(`BibisAndroid.schedule('f1', ${due}, true)`)
  await wait(3000)
  check('1 no vuelve a sonar', !ringing())

  // 2. La pone el otro padre desde su móvil, con esta app cerrada; y la quita mientras suena.
  // La app solo sabe que la toma es a esa hora, sin alarma: se entera en la consulta de un minuto antes.
  due = deviceNow() + 140000
  await run(`BibisAndroid.schedule('f2', ${due}, false)`)
  await leave()
  next = { known: true, feeding: 'f2', due, ring: true }
  const before = calls.length
  check('2 consulta sola, en reposo', await until(() => calls.slice(before).some(c => c.name === 'next_device_alarm'), 110000))
  check('2 suena una alarma puesta desde otro móvil', await until(sounding, 90000))
  check('2 puntual', Math.abs(rangAt() - due) < 3000, rangAt() - due)
  next = { ...next, ring: false }
  check('2 se calla al pararla en otro dispositivo', await until(() => !ringing(), 35000))

  // 3. Sin alarma: solo un aviso.
  const early = shell('logcat -d')
  writeFileSync(`${shots}/registro_antes.txt`, early)
  check('3 abre', await openApp())
  due = deviceNow() + 12000
  next = { known: true, feeding: 'f3', due, ring: false }
  await run(`BibisAndroid.schedule('f3', ${due}, false)`)
  check('3 aviso normal', await until(() => shell('dumpsys notification --noredact').includes('¡Hora del bibi!'), 40000))
  check('3 sin sonar como alarma', !ringing())

  // 3b. Otro idioma y varios bebés: el servidor dice de quién es la toma.
  await run(`BibisAndroid.setLanguage('ca')`)
  next = { known: true, feeding: 'f3b', due: deviceNow() + 12000, ring: true, baby: 'Ona' }
  await run('BibisAndroid.sync()')
  check('3b suena', await until(sounding, 40000))
  await wait(800)
  shot('2b_catalan')
  check('3b dice el bebé en catalán', shell('dumpsys notification --noredact').includes('Ona: toca la presa!'))
  check('3b se para', await stopFromNotification("Aturar l(?:'|&apos;|&#39;)alarma", '2c_notificacion_catalan') && await until(() => !ringing(), 8000))
  next = { known: true }
  await run('BibisAndroid.sync()')
  await run(`BibisAndroid.setLanguage('es')`)

  // 4. Con Bibis abierta: se para desde la web.
  due = deviceNow() + 8000
  next = { known: true, feeding: 'f4', due, ring: true }
  await run(`BibisAndroid.schedule('f4', ${due}, true)`)
  check('4 suena con la app abierta', await until(sounding, 30000))
  await wait(800)
  shot('3_abierta')
  await run(`BibisAndroid.stop('f4')`)
  check('4 la web la para', await until(() => !ringing(), 5000))

  // 5. Cambiar la hora o quitarla.
  due = deviceNow() + 10000
  next = { known: true, feeding: 'f5', due: due + 600000, ring: true }
  await run(`BibisAndroid.schedule('f5', ${due}, true); BibisAndroid.schedule('f5', ${due + 600000}, true)`)
  await wait(14000)
  check('5 si se retrasa la toma no suena a la hora vieja', !ringing())

  // 6. El botón de probar no pisa la alarma de verdad.
  await run('BibisAndroid.test()')
  check('6 la prueba suena', await until(sounding, 30000))
  check('6 botón de parar en la notificación', await stopFromNotification('Parar alarma', '3b_notificacion'))
  check('6 la prueba se para', await until(() => !ringing(), 8000))
  await wait(1000)
  const planned = () => shell('dumpsys alarm').split('\n').some(line => line.includes(APP) && /SONAR|RTC_WAKEUP/.test(line))
  check('6 la de verdad sigue puesta', planned())

  // 7. Guardar un archivo.
  await run(`BibisAndroid.beginFile('reporte.pdf', 'application/pdf'); BibisAndroid.addToFile(btoa('hola')); BibisAndroid.endFile()`)
  check('7 pregunta dónde guardarlo', await until(() => /ResumedActivity.*documentsui/.test(shell('dumpsys activity activities')), 10000))
  await wait(4000)
  shot('4_guardar')
  check('7 guarda', await tap('(?:SAVE|GUARDAR)'))
  await wait(2500)
  shot('4b_guardado')
  adb('root')
  await wait(3000)
  const saved = shell("find /data/media/0 -name 'reporte*' -exec cat {} +")
  check('7 contenido', saved.includes('hola'), saved)

  // 8. Tras reiniciar sigue puesta y, si tocaba mientras se encendía, suena entonces.
  due = deviceNow() + 20000
  next = { known: true, feeding: 'f8', due, ring: true }
  await openApp()
  await run(`BibisAndroid.schedule('f8', ${due}, true)`)
  adb('reboot')
  await wait(15000)
  check('8 reinicia', await until(() => shell('getprop sys.boot_completed').trim() === '1', 150000))
  check('8 suena al encenderse', await until(sounding, 90000))
  shot('4c_reinicio')
  next = { known: true, feeding: 'f9', due: deviceNow() + 900000, ring: true }
  check('8 se calla con la toma siguiente', await until(() => !ringing(), 40000))
  check('8 y deja puesta la próxima', await until(planned, 10000))

  // 9. Cerrar sesión lo borra todo.
  check('9 abre', await openApp())
  await run('BibisAndroid.forget()')
  check('9 avisa al servidor', await until(() => calls.some(c => c.name === 'unlink_alarm_device'), 8000))
  check('9 sin alarmas', !planned() && await run('BibisAndroid.linkedTo()') === '')

  // 10. La app final arranca. Mientras no haya dominio, dice que falta conexión.
  adb('install', '-r', releaseApk)
  shell(`pm grant ${FINAL} android.permission.POST_NOTIFICATIONS`)
  shell(`am start -n ${FINAL}/${CODE}.MainActivity`)
  await wait(20000)
  check('10 app final en pantalla', new RegExp(`ResumedActivity.*${FINAL}/`).test(shell('dumpsys activity activities')))
  shot('5_final')
} catch (error) {
  bad++
  console.log('EXCEPCION', error)
}
shot('9_ultimo')
const log = shell('logcat -d')
writeFileSync(`${shots}/registro.txt`, log)
const crashes = log.split('\n').filter(line => /FATAL EXCEPTION|Bibis\s*:/.test(line))
console.log('registro:', crashes.slice(0, 15).join('\n'))
check('sin cierres inesperados', !/FATAL EXCEPTION[^]*?Process: app\.bibis/.test(log))
console.log(bad ? `${bad} FALLOS` : 'TODO OK')
process.exit(bad ? 1 : 0)
