import caveatUrl from '@fontsource-variable/caveat/files/caveat-latin-wght-normal.woff2?url'
import nunitoUrl from '@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2?url'
import { downloadPhoto } from '../lib/photos'
import { locale, t } from '../lib/i18n'
import { milestoneName } from '../lib/milestones'
import type { BabyEvent } from '../types'
import { dayKey, formatAge, parseDay } from './dateHelpers'

// Las páginas se dibujan en un lienzo y no como texto del PDF: así salen los emojis, las letras y las fotos giradas.
const [W, H] = [210, 297] // A4 en milímetros
const SCALE = 8 // píxeles por milímetro, unos 200 ppp
const MARGIN = 20
const TOP = 26
const BOTTOM = H - 24
const GAP = 13

const PAPER = '#FDFBF3'
const TEXT = '#3F3B38'
const MUTED = '#7A736B'
// Sin rojo con verde ni estrellas: el álbum no debe parecer de ninguna fiesta.
const ACCENT = '#47747F'
const HEART = '#E39A86'
const LEAF = '#A9BFC6'
const PASTELS = ['#F8DDD0', '#D5E5EA', '#F8E8BF', '#E3DCEE']
const HAND = '"Caveat Bibis", cursive'
const BODY = '"Nunito Bibis", system-ui, sans-serif'

const PHOTO_WIDTH = 84
const PHOTO_HEIGHT = 96
const FRAME = 4
const FRAME_BOTTOM = 11
const COLUMN = 12

const FESTIVE = /navidad|nochebuena|nochevieja|a[ñn]o nuevo|reyes|pap[aá] noel|halloween|carnaval|christmas|nadal|new year|cap d'any|reis|carnival/i

type Ctx = CanvasRenderingContext2D

interface Block { lines: string[]; font: string; color: string; step: number; before?: number }

interface Item {
  /** De una fiesta concreta: su foto no se usa en la portada. */
  festive: boolean
  photo: { blob: Blob; w: number; h: number } | null
  blocks: Block[]
  textHeight: number
  height: number
}

const longDate = (date: Date) => date.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })

const slug = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'bebe'

async function loadFonts() {
  const fonts = [new FontFace('Caveat Bibis', `url(${caveatUrl})`, { weight: '400 700' }), new FontFace('Nunito Bibis', `url(${nunitoUrl})`, { weight: '200 1000' })]
  for (const font of await Promise.all(fonts.map(font => font.load()))) document.fonts.add(font)
}

/** Parte el texto en líneas, respetando los saltos y cortando las palabras que no caben. */
function wrap(ctx: Ctx, text: string, font: string, width: number): string[] {
  ctx.font = font
  const fits = (line: string) => ctx.measureText(line).width <= width
  return text.trim().split('\n').flatMap(paragraph => {
    const lines: string[] = []
    let line = ''
    for (const word of paragraph.split(/\s+/)) {
      if (fits(line ? `${line} ${word}` : word)) { line = line ? `${line} ${word}` : word; continue }
      if (line) lines.push(line)
      line = ''
      for (const char of word) {
        if (line && !fits(line + char)) { lines.push(line); line = '' }
        line += char
      }
    }
    return [...lines, line]
  })
}

const heightOf = (blocks: Block[]) => blocks.reduce((sum, block) => sum + (block.before ?? 0) + block.lines.length * block.step, 0)

function ageText(birth: string | null | undefined, at: Date) {
  if (!birth || at < parseDay(birth)) return ''
  return dayKey(at) === birth ? t('El día que nació') : t('Con {0}', formatAge(birth, at))
}

async function measure(ctx: Ctx, event: BabyEvent, blob: Blob | null, birth?: string | null): Promise<Item> {
  let photo: Item['photo'] = null
  if (blob) {
    const bitmap = await createImageBitmap(blob)
    const scale = Math.min(PHOTO_WIDTH / bitmap.width, PHOTO_HEIGHT / bitmap.height)
    photo = { blob, w: bitmap.width * scale, h: bitmap.height * scale }
    // Se cierra y se vuelve a abrir al dibujarla: todas a la vez no caben en la memoria del móvil.
    bitmap.close()
  }
  const width = photo ? W - 2 * MARGIN - PHOTO_WIDTH - 2 * FRAME - COLUMN : W - 2 * MARGIN - 34
  const at = new Date(event.started_at)
  const title = `700 ${photo ? 13 : 11}px ${HAND}`
  const blocks = (size: number): Block[] => [
    { lines: wrap(ctx, longDate(at), `700 3.7px ${BODY}`, width), font: `700 3.7px ${BODY}`, color: ACCENT, step: 5.5 },
    { lines: wrap(ctx, milestoneName(event.detail) || t('Hito'), title, width), font: title, color: TEXT, step: photo ? 11.5 : 10, before: 2 },
    ...[ageText(birth, at)].filter(Boolean).map(age => ({ lines: [age], font: `600 4px ${BODY}`, color: MUTED, step: 6.5, before: 1 })),
    ...(event.notes?.trim() ? [{ lines: wrap(ctx, event.notes, `400 ${size}px ${BODY}`, width), font: `400 ${size}px ${BODY}`, color: TEXT, step: size * 1.45, before: 2.5 }] : []),
  ]
  // Una nota larguísima se hace más pequeña hasta que cabe en una página: nunca se corta.
  let size = 4.3
  while (heightOf(blocks(size)) > BOTTOM - TOP && size > 1.5) size *= 0.92
  const list = blocks(size)
  const textHeight = heightOf(list)
  return { festive: FESTIVE.test(event.detail ?? ''), photo, blocks: list, textHeight, height: Math.max(textHeight, photo ? photo.h + FRAME + FRAME_BOTTOM : 24) }
}

/** Mancha redondeada de color suave. */
function blob(ctx: Ctx, x: number, y: number, r: number, color: string, turn: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(turn)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(r, 0)
  ctx.bezierCurveTo(r * 1.1, r * 0.7, r * 0.4, r * 1.1, -r * 0.2, r * 0.9)
  ctx.bezierCurveTo(-r * 0.9, r * 0.75, -r * 1.2, r * 0.1, -r * 0.8, -r * 0.5)
  ctx.bezierCurveTo(-r * 0.4, -r * 1.1, r * 0.85, -r * 0.9, r, 0)
  ctx.fill()
  ctx.restore()
}

/** Ramita con hojas a los dos lados. */
function sprig(ctx: Ctx, x: number, y: number, size: number, turn: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(turn)
  ctx.strokeStyle = ctx.fillStyle = color
  ctx.lineWidth = 0.6
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(0, -size)
  ctx.stroke()
  for (let i = 0; i <= 5; i++) {
    const [at, leaf] = [-size * (0.22 + i * 0.15), size * (0.2 - i * 0.02)]
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.translate(0, at)
      ctx.rotate(side * 0.95)
      ctx.beginPath()
      ctx.ellipse(0, -leaf * 0.55, leaf * 0.2, leaf * 0.55, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }
  ctx.restore()
}

function heart(ctx: Ctx, x: number, y: number, r: number, color: string, turn = 0) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(turn)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, r)
  ctx.bezierCurveTo(-r * 1.7, -r * 0.1, -r * 0.9, -r * 1.3, 0, -r * 0.45)
  ctx.bezierCurveTo(r * 0.9, -r * 1.3, r * 1.7, -r * 0.1, 0, r)
  ctx.fill()
  ctx.restore()
}

function startPage(ctx: Ctx) {
  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0)
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, W, H)
  ctx.textBaseline = 'alphabetic'
}

const shadow = (ctx: Ctx, on: boolean) => {
  ctx.shadowColor = on ? 'rgba(90, 60, 40, 0.22)' : 'transparent'
  ctx.shadowBlur = on ? 3 * SCALE : 0
  ctx.shadowOffsetY = on ? SCALE : 0
}

/** Foto con marco blanco, un poco girada y pegada con cinta. */
async function drawPhoto(ctx: Ctx, photo: NonNullable<Item['photo']>, centerX: number, centerY: number, index: number) {
  const bitmap = await createImageBitmap(photo.blob)
  const [w, h] = [photo.w + 2 * FRAME, photo.h + FRAME + FRAME_BOTTOM]
  ctx.save()
  ctx.translate(centerX, centerY)
  ctx.rotate((index % 2 ? 1 : -1) * (index % 3 === 0 ? 0.03 : 0.02))
  shadow(ctx, true)
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(-w / 2, -h / 2, w, h)
  shadow(ctx, false)
  ctx.drawImage(bitmap, -photo.w / 2, -h / 2 + FRAME, photo.w, photo.h)
  ctx.translate(0, -h / 2)
  ctx.rotate(index % 2 ? 0.05 : -0.06)
  ctx.globalAlpha = 0.85
  ctx.fillStyle = PASTELS[index % PASTELS.length]
  ctx.fillRect(-13, -3.5, 26, 7)
  ctx.restore()
  bitmap.close()
}

async function drawItem(ctx: Ctx, item: Item, top: number, index: number, photoLeft: boolean) {
  const middle = top + item.height / 2
  let x = MARGIN + 34
  if (item.photo) {
    const slot = PHOTO_WIDTH + 2 * FRAME
    x = photoLeft ? MARGIN + slot + COLUMN : MARGIN
    // Las fotos estrechas se acercan al texto.
    const half = item.photo.w / 2 + FRAME
    await drawPhoto(ctx, item.photo, photoLeft ? MARGIN + slot - Math.max(half, slot / 2 - 6) : W - MARGIN - slot + Math.max(half, slot / 2 - 6), middle, index)
  } else {
    blob(ctx, MARGIN + 14, middle, 11, PASTELS[index % PASTELS.length], index)
    heart(ctx, MARGIN + 14, middle, 4.8, HEART, 0.12)
  }
  ctx.textAlign = 'left'
  let y = middle - item.textHeight / 2
  for (const block of item.blocks) {
    ctx.font = block.font
    ctx.fillStyle = block.color
    y += block.before ?? 0
    for (const line of block.lines) {
      y += block.step
      ctx.fillText(line, x, y - block.step * 0.25)
    }
  }
}

async function drawCover(ctx: Ctx, name: string, birth: string | null | undefined, cover: Blob | null, from: Date, to: Date) {
  startPage(ctx)
  blob(ctx, 14, 20, 52, PASTELS[0], 0.4)
  blob(ctx, 200, 60, 30, PASTELS[2], 2)
  blob(ctx, 196, 284, 58, PASTELS[1], 1)
  blob(ctx, 10, 262, 28, PASTELS[3], 3)
  sprig(ctx, 26, 286, 58, 0.3, LEAF)
  sprig(ctx, 186, 288, 66, -0.28, '#8FAAB3')
  for (const [x, y, r, turn] of [[40, 66, 3, 0.2], [168, 28, 4, -0.2], [180, 92, 2.4, 0.3], [28, 118, 2.2, 0]]) heart(ctx, x, y, r, HEART, turn)

  const [cx, cy, r] = [W / 2, 104, 50]
  shadow(ctx, true)
  ctx.fillStyle = '#FFFFFF'
  ctx.beginPath()
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2)
  ctx.fill()
  shadow(ctx, false)
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.clip()
  if (cover) {
    const bitmap = await createImageBitmap(cover)
    const scale = 2 * r / Math.min(bitmap.width, bitmap.height)
    // En las verticales la cara suele estar más arriba del centro.
    ctx.drawImage(bitmap, cx - bitmap.width * scale / 2, cy - r - (bitmap.height * scale - 2 * r) * 0.35, bitmap.width * scale, bitmap.height * scale)
    bitmap.close()
  } else {
    ctx.fillStyle = PASTELS[1]
    ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r)
    heart(ctx, cx, cy + 2, 25, HEART, 0.08)
  }
  ctx.restore()

  ctx.textAlign = 'center'
  ctx.fillStyle = ACCENT
  let size = 46
  do ctx.font = `700 ${size}px ${HAND}`; while (ctx.measureText(name).width > W - 2 * MARGIN && (size -= 2) > 8)
  ctx.fillText(name, cx, 199)
  ctx.fillStyle = TEXT
  ctx.font = `600 15px ${HAND}`
  ctx.fillText(t('Mis primeras veces'), cx, 216)
  ctx.fillStyle = MUTED
  ctx.font = `600 4.6px ${BODY}`
  if (birth) ctx.fillText(t('Nací el {0}', longDate(parseDay(birth))), cx, 229)
  const month = (date: Date) => date.toLocaleDateString(locale, { month: 'long', year: 'numeric' })
  ctx.fillText(month(from) === month(to) ? t('Recuerdos de {0}', month(from)) : t('Recuerdos de {0} a {1}', month(from), month(to)), cx, 237)
}

/** Reparte los hitos en páginas sin partir ninguno. */
function paginate(items: Item[]): Item[][] {
  const pages: Item[][] = []
  let used = Infinity
  for (const item of items) {
    if (used + GAP + item.height > BOTTOM - TOP) { pages.push([]); used = -GAP }
    pages.at(-1)!.push(item)
    used += GAP + item.height
  }
  return pages
}

/** Álbum en PDF con todos los hitos, del primero al último. */
export async function createAlbum({ milestones, babyName, birth }: { milestones: BabyEvent[]; babyName: string; birth?: string | null }): Promise<File> {
  const [{ jsPDF }] = await Promise.all([import('jspdf'), loadFonts()])
  const events = milestones.toSorted((a, b) => new Date(a.started_at).getTime() - new Date(b.started_at).getTime())
  const canvas = document.createElement('canvas')
  canvas.width = W * SCALE
  canvas.height = H * SCALE
  const ctx = canvas.getContext('2d')!
  startPage(ctx)

  const items: Item[] = []
  for (let i = 0; i < events.length; i += 5) {
    const group = events.slice(i, i + 5)
    const photos = await Promise.all(group.map(event => event.photo_path ? downloadPhoto(event.photo_path) : null))
    for (const [j, event] of group.entries()) items.push(await measure(ctx, event, photos[j], birth))
  }

  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  doc.setProperties({ title: t('{0}: mis primeras veces', babyName) })
  const addPage = (first = false) => {
    if (!first) doc.addPage()
    doc.addImage(canvas.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, W, H)
  }

  await drawCover(ctx, babyName, birth, items.findLast(item => item.photo && !item.festive)?.photo?.blob ?? null, new Date(events[0].started_at), new Date(events.at(-1)!.started_at))
  addPage(true)

  const pages = paginate(items)
  let index = 0
  let photoLeft = true
  for (const [number, page] of pages.entries()) {
    startPage(ctx)
    const flip = number % 2 === 1
    blob(ctx, flip ? 4 : W - 4, 6, 24, PASTELS[number % 4], number)
    blob(ctx, flip ? W - 4 : 4, H - 4, 22, PASTELS[(number + 1) % 4], number + 2)
    sprig(ctx, flip ? W - 12 : 12, H - 5, 26, flip ? -0.35 : 0.35, LEAF)

    const last = number === pages.length - 1
    const ending = last ? 20 : 0
    const free = BOTTOM - TOP - page.reduce((sum, item) => sum + item.height, 0)
    const closes = free - GAP * page.length >= ending
    // El espacio que sobra se reparte, para que la página no quede vacía por abajo.
    const gap = Math.max(GAP, Math.min((free - (closes ? ending : 0)) / (page.length + 1), 34))
    let y = TOP + Math.max(0, (free - gap * (page.length - 1) - (last && closes ? gap + ending : 0)) / 2)
    for (const item of page) {
      await drawItem(ctx, item, y, index++, photoLeft)
      if (item.photo) photoLeft = !photoLeft
      y += item.height + gap
    }
    ctx.textAlign = 'center'
    if (last && closes) {
      ctx.fillStyle = ACCENT
      ctx.font = `700 13px ${HAND}`
      ctx.fillText(t('Continuará...'), W / 2, y + 8)
    }
    ctx.fillStyle = MUTED
    ctx.font = `600 3.4px ${BODY}`
    ctx.fillText(`${babyName} · ${number + 1}`, W / 2, H - 10)
    addPage()
  }
  return new File([doc.output('blob')], `album-${slug(babyName)}.pdf`, { type: 'application/pdf' })
}
