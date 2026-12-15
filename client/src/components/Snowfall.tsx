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
  const flakes = useMemo<Snowflake[]>(() => Array.from({ length: 44 }, (_, id) => {
    const duration = 9 + Math.random() * 9
    return {
      id,
      left: Math.random() * 100,
      size: id % 6 === 0 ? 6 + Math.random() * 2 : 3.4 + Math.random() * 2.5,
      duration,
      delay: -(Math.random() * duration),
      drift: (Math.random() - 0.5) * 84,
      endDrift: (Math.random() - 0.5) * 64,
      opacity: 0.74 + Math.random() * 0.24,
      staticTop: Math.random() * 94,
      blur: Math.random() * 0.25,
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
