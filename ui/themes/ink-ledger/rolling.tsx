import { useEffect, useRef, useState } from 'react'

export function Rolling({ value, format }: { value: number; format: (value: number) => string }) {
  const [shown, setShown] = useState(0)
  const first = useRef(true)
  useEffect(() => {
    if (!first.current) {
      setShown(value)
      return
    }
    first.current = false
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 900)
      setShown(value * (1 - Math.pow(1 - progress, 3)))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <>{format(shown)}</>
}
