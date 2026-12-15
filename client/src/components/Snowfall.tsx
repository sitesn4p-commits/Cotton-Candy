import { useMemo, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import './snowfall.css'

type Snowflake = {
  id: number
  left: number
  size: number
  duration: number
  delay: number
  drift: number
  endDrift: number
  opacity: number
  staticTop: number
  blur: number
}

export function Snowfall() {
  const flakes = useMemo<Snowflake[]>(() => Array.from({ length: 60 }, (_, id) => {
    const duration = 8 + Math.random() * 7
    const size = id % 10 === 0
      ? 8 + Math.random() * 3
      : id % 3 === 0
        ? 5.4 + Math.random() * 2.3
        : 3.5 + Math.random() * 2.8
    return {
      id,
      left: Math.random() * 100,
      size,
      duration,
      delay: -(Math.random() * duration),
      drift: (Math.random() - 0.5) * 68,
      endDrift: (Math.random() - 0.5) * 52,
      opacity: 0.82 + Math.random() * 0.18,
      staticTop: Math.random() * 96,
      blur: Math.random() * 0.4,
    }
  }), [])

  return createPortal(
    <div className="snowfall-overlay" aria-hidden="true">
      {flakes.map((flake) => <span
        className="snowflake"
        key={flake.id}
        style={{
          '--flake-left': `${flake.left}%`,
          '--flake-size': `${flake.size}px`,
          '--flake-duration': `${flake.duration}s`,
          '--flake-delay': `${flake.delay}s`,
          '--flake-drift': `${flake.drift}px`,
          '--flake-end-drift': `${flake.endDrift}px`,
          '--flake-opacity': flake.opacity,
          '--flake-static-top': `${flake.staticTop}vh`,
          '--flake-blur': `${flake.blur}px`,
        } as CSSProperties}
      />)}
    </div>,
    document.body,
  )
}
