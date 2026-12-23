import { useEffect } from 'react'

let context: AudioContext | null = null

// Los navegadores solo dejan sonar tras tocar la pantalla: se prepara con el primer toque.
const unlock = () => {
  context ??= new AudioContext()
  if (context.state !== 'running') void context.resume().catch(() => {})
}
document.addEventListener('pointerdown', unlock)

const beep = () => {
  if (!context || context.state !== 'running') return
  for (const [offset, frequency] of [[0, 880], [0.25, 1175], [0.5, 880]]) {
    const start = context.currentTime + offset
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.4, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(start)
    oscillator.stop(start + 0.23)
  }
}

export function useAlarmSound(ringing: boolean) {
  useEffect(() => {
    if (!ringing) return
    const ring = () => {
      beep()
      navigator.vibrate?.([300, 100, 300])
    }
    ring()
    const timer = window.setInterval(ring, 1500)
    return () => {
      clearInterval(timer)
      navigator.vibrate?.(0)
    }
  }, [ringing])
}
