import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

const EDGE = 110 // cerca del borde de la pantalla, la lista se desplaza sola

const moved = <T,>(list: T[], from: number, to: number) => {
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

/**
 * Ordenar arrastrando desde un asa. Mientras se arrastra solo cambia el `order` de CSS:
 * si se moviera el elemento en la página, el iPhone cortaría el gesto.
 */
export function useSortable<T extends string>(ids: T[], onChange: (ids: T[]) => void) {
  const [drag, setDrag] = useState<{ id: T; order: T[] } | null>(null)
  const stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])

  const start = (id: T) => (e: PointerEvent<HTMLElement>) => {
    const item = e.currentTarget.closest<HTMLElement>('[data-sort]')
    const list = item?.parentElement
    if (!item || !list || e.button !== 0 || stop.current) return
    e.preventDefault()
    const { pointerId } = e
    const scroller = item.closest('dialog') ?? document.documentElement
    const box = item.getBoundingClientRect()
    const grab = { x: e.clientX - box.left, y: e.clientY - box.top }
    const point = { x: e.clientX, y: e.clientY }
    let order = ids
    let over: string | undefined // para no ir y volver entre dos de distinto tamaño
    let frame = 0

    const tick = () => {
      if (point.y < EDGE) scroller.scrollTop -= 8
      else if (point.y > window.innerHeight - EDGE) scroller.scrollTop += 8
      item.style.transform = ''
      const place = item.getBoundingClientRect()
      item.style.transform = `translate(${point.x - grab.x - place.left}px, ${point.y - grab.y - place.top}px) scale(1.03)`

      const target = document.elementsFromPoint(point.x, point.y)
        .map(element => element.closest<HTMLElement>('[data-sort]'))
        .find(element => element && element !== item && element.parentElement === list)?.dataset.sort as T | undefined
      if (target !== over) {
        over = target
        if (target) {
          order = moved(order, order.indexOf(id), order.indexOf(target))
          setDrag({ id, order })
        }
      }
      frame = requestAnimationFrame(tick)
    }
    const move = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== pointerId) return
      point.x = event.clientX
      point.y = event.clientY
    }
    const finish = (event?: globalThis.PointerEvent) => {
      if (event && event.pointerId !== pointerId) return
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      item.style.transform = ''
      stop.current = null
      setDrag(null)
      if (event && order !== ids) onChange(order)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    stop.current = finish
    setDrag({ id, order })
    frame = requestAnimationFrame(tick)
  }

  /** Con teclado, las flechas mueven un puesto. */
  const press = (id: T) => (e: KeyboardEvent) => {
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]
    const from = ids.indexOf(id)
    if (!step || from + step < 0 || from + step >= ids.length) return
    e.preventDefault()
    onChange(moved(ids, from, from + step))
  }

  return {
    item: (id: T) => ({
      'data-sort': id,
      'data-dragging': drag?.id === id || undefined,
      style: { order: (drag?.order ?? ids).indexOf(id) },
    }),
    handle: (id: T) => ({ className: 'drag-handle', onPointerDown: start(id), onKeyDown: press(id) }),
  }
}
