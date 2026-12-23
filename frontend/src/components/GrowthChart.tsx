import { useState } from 'react'
import { formatDate } from '../utils/dateHelpers'

const W = 320
const H = 180
const PAD = { left: 38, right: 16, top: 24, bottom: 24 }
const COLOR = '#BE6444'

const niceStep = (range: number) => {
  const power = 10 ** Math.floor(Math.log10(range / 3))
  return [1, 2, 5, 10].map(m => m * power).find(step => range / step <= 4) ?? 10 * power
}

const decimal = (value: number) => String(Number(value.toFixed(3))).replace('.', ',')

/** Evolución de una medida. Al tocar un punto se ve su valor. */
export const GrowthChart = ({ points, unit, label }: { points: { at: string; value: number }[]; unit: string; label: string }) => {
  const [picked, setPicked] = useState<number | null>(null)
  const times = points.map(p => new Date(p.at).getTime())
  const values = points.map(p => p.value)
  const spread = Math.max(...values) - Math.min(...values) || Math.max(...values) * 0.1
  const step = niceStep(spread)
  const low = Math.floor(Math.min(...values) / step) * step
  const high = Math.max(Math.ceil(Math.max(...values) / step) * step, low + step)
  const [t0, t1] = [times[0], times[times.length - 1]]
  const x = (t: number) => t1 === t0 ? (PAD.left + W - PAD.right) / 2 : PAD.left + (t - t0) / (t1 - t0) * (W - PAD.left - PAD.right)
  const y = (v: number) => H - PAD.bottom - (v - low) / (high - low) * (H - PAD.top - PAD.bottom)
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step)
  const active = Math.min(picked ?? points.length - 1, points.length - 1)

  const pick = (event: React.PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const position = (event.clientX - box.left) / box.width * W
    setPicked(times.reduce((best, t, i) => Math.abs(x(t) - position) < Math.abs(x(times[best]) - position) ? i : best, 0))
  }

  return (
    <figure>
      <figcaption className="text-sm" aria-live="polite">
        <strong>{decimal(values[active])} {unit}</strong> <span className="text-brand-muted">· {formatDate(points[active].at)}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y" role="img" aria-label={`Evolución de ${label.toLowerCase()}`}
        onPointerDown={pick} onPointerMove={pick}>
        {ticks.map(tick => (
          <g key={tick}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} stroke="#ECE8DC" />
            <text x={PAD.left - 6} y={y(tick) + 3.5} textAnchor="end" fontSize="10" fill="#6B6B6B">{decimal(tick)}</text>
          </g>
        ))}
        <line x1={x(times[active])} x2={x(times[active])} y1={PAD.top} y2={H - PAD.bottom} stroke="#C9C4B5" />
        <polyline fill="none" stroke={COLOR} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
          points={points.map((p, i) => `${x(times[i])},${y(p.value)}`).join(' ')} />
        {points.map((p, i) => (
          <circle key={i} cx={x(times[i])} cy={y(p.value)} r={i === active ? 6 : 4} fill={COLOR} stroke="white" strokeWidth="2" />
        ))}
        <text x={x(t0)} y={H - 6} textAnchor={t1 === t0 ? 'middle' : 'start'} fontSize="10" fill="#6B6B6B">{formatDate(points[0].at)}</text>
        {t1 !== t0 && <text x={x(t1)} y={H - 6} textAnchor="end" fontSize="10" fill="#6B6B6B">{formatDate(points[points.length - 1].at)}</text>}
      </svg>
    </figure>
  )
}
