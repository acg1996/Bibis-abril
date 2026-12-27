import { useState } from 'react'
import { CHART_WIDTH, COLORS, CURVE, GRID, SLEEP_BAND, TEXT_SIZE, type Chart, type Shape } from '../utils/charts'
import { t } from '../lib/i18n'

/** Los colores del PDF, cambiados por los de pantalla, que se adaptan al modo oscuro. */
const SCREEN: Record<string, string> = {
  [COLORS.clay]: 'var(--chart-clay)', [COLORS.blue]: 'var(--chart-blue)', [COLORS.green]: 'var(--chart-green)',
  [COLORS.violet]: 'var(--chart-violet)', [COLORS.amber]: 'var(--chart-amber)', [GRID]: 'var(--chart-grid)', [CURVE]: 'var(--chart-curve)', [SLEEP_BAND]: 'var(--chart-sleep)',
}
const screen = (color: string) => SCREEN[color] ?? color

const draw = (s: Shape, key: number) => {
  switch (s.t) {
    case 'rect': {
      const r = s.round ? Math.min(4, s.w / 2, s.h) : 0
      return <path key={key} fill={screen(s.fill)} d={`M${s.x} ${s.y + s.h}v${r - s.h}q0 ${-r} ${r} ${-r}h${s.w - 2 * r}q${r} 0 ${r} ${r}v${s.h - r}z`} />
    }
    case 'line': return <polyline key={key} fill="none" stroke={screen(s.stroke)} strokeWidth={s.width} strokeLinejoin="round" strokeLinecap="round" points={s.points.join(' ')} />
    case 'dot': return <circle key={key} cx={s.x} cy={s.y} r={s.r} fill={screen(s.fill)} stroke="var(--color-brand-surface)" strokeWidth="1.5" />
    case 'text': return <text key={key} x={s.x} y={s.y} textAnchor={s.anchor} fontSize={TEXT_SIZE} fontWeight={s.bold ? 700 : 400} fill={s.bold ? 'var(--color-brand-text)' : 'var(--color-brand-muted)'}>{s.text}</text>
  }
}

/** Dibuja una gráfica. Al tocarla se lee el valor de ese punto, y debajo está la tabla con todos. */
export const ChartView = ({ chart, table = true }: { chart: Chart; table?: boolean }) => {
  const [picked, setPicked] = useState<number | null>(null)
  const { hits, axis, height, legend } = chart
  const active = Math.min(picked ?? chart.selected, hits.length - 1)
  const hit = hits[active]

  const pick = (event: React.PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const position = axis === 'x' ? (event.clientX - box.left) / box.width * CHART_WIDTH : (event.clientY - box.top) / box.height * height
    const index = hits.findIndex(h => position < h.to)
    setPicked(index === -1 ? hits.length - 1 : index)
  }
  const move = (event: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    setPicked(Math.max(0, Math.min(hits.length - 1, active + step)))
  }

  return (
    <figure>
      <figcaption className="text-sm min-h-10" aria-live="polite">
        <strong className="block first-letter:uppercase">{hit.label}</strong>
        <span className="text-brand-muted">{hit.text}</span>
      </figcaption>
      <svg viewBox={`0 0 ${CHART_WIDTH} ${height}`} className="w-full touch-pan-y" role="img" tabIndex={0} aria-label={t('Gráfica: {0}', chart.title)}
        onPointerDown={pick} onPointerMove={pick} onKeyDown={move}>
        {axis === 'x'
          ? <rect x={hit.from} width={hit.to - hit.from} y={12} height={height - 32} fill="var(--color-brand-secondary)" fillOpacity="0.6" />
          : <rect x={0} width={CHART_WIDTH} y={hit.from} height={hit.to - hit.from} fill="var(--color-brand-secondary)" fillOpacity="0.6" />}
        {chart.shapes.map(draw)}
      </svg>
      {legend.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs mt-2">
          {legend.map(item => <li key={item.label} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: screen(item.color) }} />{item.label}</li>)}
        </ul>
      )}
      {table && (
        <details className="mt-3">
          <summary className="text-sm text-brand-muted cursor-pointer">{t('Ver datos')}</summary>
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-xs text-left">
              <thead><tr>{chart.table.head.map((h, i) => <th key={i} className="py-1 pr-3">{h}</th>)}</tr></thead>
              <tbody>
                {chart.table.rows.map((row, i) => (
                  <tr key={i} className="border-t border-brand-secondary align-top">{row.map((cell, j) => <td key={j} className="py-1 pr-3">{cell}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </figure>
  )
}
