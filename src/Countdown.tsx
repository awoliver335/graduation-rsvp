import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Timer } from 'lucide-react'
import { commencement, countdown, finish } from './graduationTime'

export function Countdown() {
  const [now, setNow] = useState(Date.now)
  const [dateOnly, setDateOnly] = useState(false)
  const block = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let seen = false
    let timer: number
    function update() {
      clearTimeout(timer)
      if (!seen || document.hidden) return
      const current = Date.now()
      setNow(current)
      if (current >= finish) return
      const next = current >= commencement ? finish : dateOnly ? commencement : current + 1000 - current % 1000
      timer = window.setTimeout(update, Math.min(next - current, 2_000_000_000))
    }
    const observer = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; update() })
    observer.observe(block.current!)
    document.addEventListener('visibilitychange', update)
    window.addEventListener('pageshow', update)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('pageshow', update)
    }
  }, [dateOnly])
  const display = countdown(now)
  return <div className="countdown" ref={block}>
    {!dateOnly && typeof display !== 'string' && <h2>Countdown to graduation</h2>}
    <div className="count-label">
      <CalendarDays />
      <time dateTime="2027-05-14T16:30:00-07:00">May 14, 2027 · 4:30 PM PT</time>
      {typeof display !== 'string' && <button aria-pressed={dateOnly} onClick={() => setDateOnly(!dateOnly)}>
        {dateOnly && <Timer />}{dateOnly ? 'Countdown' : 'Date only'}
      </button>}
    </div>
    {typeof display === 'string' ? <strong>{display}</strong> : !dateOnly &&
      <div className="count-values" role="timer" aria-label="Countdown to graduation" aria-live="off">
        {display.map((part, i) => <div key={i}>
          <b>{[...part].map((digit, column) => <i key={column}>{digit}</i>)}</b>
          <span>{['Days', 'Hours', 'Minutes', 'Seconds'][i]}</span>
        </div>)}
      </div>}
  </div>
}
