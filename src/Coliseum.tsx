import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { RotateCw } from 'lucide-react'
import { App, type AppProps } from './App'
import { Rider } from './Rider'
import { Breeze } from './Breeze'
import { Card } from './Card'
import { presentTorch } from './torch'
import './stadium.css'
import './ticket.css'
import './card.css'

const base = import.meta.env.BASE_URL

// Let the flame settle before moving to the form. Guest input at any point
// hands control back, including a manual jump using the View RSVP ticket.
function playUnlock(banner: SVGSVGElement, unlocked: boolean, checking: boolean, onSettled: () => void) {
  const controller = new AbortController()
  let pending: number | undefined
  let frame = 0
  function cancel() {
    controller.abort()
    clearTimeout(pending)
    cancelAnimationFrame(frame)
  }
  if (unlocked) {
    for (const event of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'visibilitychange']) {
      document.addEventListener(event, cancel, { passive: true, signal: controller.signal })
    }
  }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  function scrollToForm() {
    window.removeEventListener('scroll', cancel)
    clearTimeout(pending)
    pending = undefined
    const title = document.getElementById('reply-title')
    if (!title) return cancel()
    const target = document.querySelector<HTMLElement>('#rsvp input:enabled') ?? title
    const start = window.scrollY
    const margin = parseFloat(getComputedStyle(title).scrollMarginTop) || 0
    const distance = Math.min(title.getBoundingClientRect().top - margin,
      document.documentElement.scrollHeight - innerHeight - start)
    const began = performance.now()
    function move(now: number) {
      if (!document.activeElement?.matches('.entry .unlocked button')) return cancel()
      const t = reduced.matches || distance <= 0 ? 1 : Math.min(1, Math.max(0, now - began) / 600)
      window.scrollTo({ top: start + distance * t * t * (3 - 2 * t), behavior: 'instant' })
      if (t < 1) {
        frame = requestAnimationFrame(move)
      } else {
        cancel()
        target.focus({ preventScroll: true })
      }
    }
    move(began)
  }
  const stop = presentTorch(banner, unlocked, checking, visible => {
    onSettled()
    if (!visible || controller.signal.aborted) return
    if (!reduced.matches) {
      window.addEventListener('scroll', cancel, { passive: true, signal: controller.signal })
      reduced.addEventListener('change', () => {
        if (reduced.matches && pending !== undefined) scrollToForm()
      }, { signal: controller.signal })
    }
    pending = window.setTimeout(scrollToForm, reduced.matches ? 0 : 3000)
  })
  return () => {
    cancel()
    stop?.()
  }
}

// This central slice of the panorama uses the same scale as the 1672 × 312
// bitmap. Its local x=0 is the centre of the rim (836,8) at every breakpoint.
const Coliseum = memo(function Coliseum({ unlocked, checking }: { unlocked: boolean, checking: boolean }) {
  const effects = useRef<SVGSVGElement>(null)
  const stop = useRef<(() => void) | undefined>(undefined)
  const [replay, setReplay] = useState<'hidden' | 'ready' | 'playing'>('hidden')
  // Coming back from the form resumes the scenery without replaying the throw.
  useEffect(() => {
    const scene = effects.current!.parentElement!
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let onScreen = false
    function update() {
      scene.dataset.moving = String(onScreen && !document.hidden && !reduced.matches)
    }
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting
      update()
    })
    observer.observe(scene)
    reduced.addEventListener('change', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      observer.disconnect()
      reduced.removeEventListener('change', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  // Start alongside App's ticket focus effect, including when there is no motion.
  useEffect(() => {
    if (!unlocked) setReplay('hidden')
    stop.current = playUnlock(effects.current!, unlocked, checking, () => setReplay('ready'))
    return () => stop.current?.()
  }, [unlocked, checking])
  function replayThrow() {
    const banner = effects.current!
    if (!unlocked || replay !== 'ready' || banner.dataset.phase !== 'settled') return
    // Cancel the initial handoff. A replay has no effect on RSVP focus or data.
    stop.current?.()
    setReplay('playing')
    stop.current = presentTorch(banner, true, false, () => setReplay('ready'))
  }
  return <div className="panorama">
    <div className="sunset-crop" aria-hidden="true">
      <img alt="" src={base + 'coliseum-paper-sunset.png'} width="1672" height="312" fetchPriority="high"
        onError={e => { e.currentTarget.hidden = true }}/>
      <Breeze/>
    </div>
    <svg ref={effects} className="landscape" viewBox="-240 0 480 312" preserveAspectRatio="none" focusable="false" aria-hidden="true">
      <defs>
        <radialGradient id="radiance">
          <stop stopColor="#fff9a0"/><stop offset=".48" stopColor="#ffbf19" stopOpacity=".52"/>
          <stop offset="1" stopColor="#ff9216" stopOpacity="0"/>
        </radialGradient>
        <radialGradient id="stone-glow">
          <stop stopColor="#fff5a0"/><stop offset=".63" stopColor="#ffb520" stopOpacity=".54"/>
          <stop offset="1" stopColor="#ff8b00" stopOpacity="0"/>
        </radialGradient>
      </defs>
      <g data-fx="stone" opacity="0" fill="url(#stone-glow)">
        <ellipse cy="107" rx="122" ry="111"/>
        <ellipse cy="220" rx="325" ry="68"/>
      </g>
      <g id="burner" transform="translate(0 8)">
        <ellipse data-fx="glow" fill="url(#radiance)" cy="-8" rx="60" ry="54" opacity="0"/>
        <g data-fx="fire" opacity="0">
          <path d="M-10 0C-21-11-9-20-15-30Q-8-28-7-22C1-34-6-39 4-48C0-31 18-31 11-17Q17-20 17-24C21-12 15-5 10 0Z" fill="#af3217"/>
          <path d="M-9 0C-17-12-8-12-12-25Q-6-21-7-16C0-23-3-31 3-40C4-27 14-28 8-12L16-19Q16-7 9 0Z" fill="#ff8e0a"/>
          <g data-fx="heart">
            <path d="M-7 0Q-14-8-8-17L-5-11Q2-16 2-30C10-20 4-14 8-9L12-14Q11-3 7 0Z" fill="#ffd737"/>
            <path d="M-5 0Q-6-7-2-9L-1-6L3-17Q10-3 4 0Z" fill="#fff8b5"/>
          </g>
          <ellipse rx="10.5" ry="1.75" fill="#ffdc62"/>
        </g>
        {Array.from({length: 6}, (_, i) =>
          <path className="ember" opacity="0" key={i} fill={i % 3 ? '#ffc11f' : '#ec7110'} d="M0-3L1.7 0L0 3L-1.7 0Z"/>)}
        <g className="cinders" fill="#ff9916" opacity="0">
          <ellipse cx="-7" cy="-12" rx="1.5" ry="2.3"/>
          <ellipse cx="11" cy="-14" rx="1.4" ry="2"/>
          <ellipse cx="3" cy="-18" rx="1.3" ry="2.2"/>
        </g>
      </g>
    </svg>
    <Rider>
      {unlocked && replay !== 'hidden' && <button type="button" className="torch-replay"
        aria-label="Replay torch lighting" aria-disabled={replay === 'playing'} onClick={replayThrow}>
        <RotateCw aria-hidden="true"/> Replay
      </button>}
    </Rider>
    <svg className="flight" focusable="false" aria-hidden="true">
      <defs>
        <radialGradient id="ember-halo">
          <stop stopColor="#fff3a4"/><stop offset=".38" stopColor="#ffac16" stopOpacity=".65"/>
          <stop offset="1" stopColor="#ff8000" stopOpacity="0"/>
        </radialGradient>
      </defs>
      <g data-fx="trail" opacity="0">
        {Array.from({length: 5}, (_, i) => <path className="spark" key={i}
          fill={i % 2 ? '#ffb400' : '#fff99b'} stroke="#ef6500" strokeWidth=".6" d="M-4 0L0-2L3 0L0 2Z"/>)}
        <g data-fx="comet">
          <circle r="32" fill="url(#ember-halo)"/>
          <path fill="#b63708" d="M9 0C9 11-7 12-17 5L-12 4Q-25 4-33-6Q-20-2-13-6Q8-14 9 0Z"/>
          <path fill="#ff7710" d="M8 0C8 9-7 10-15 3L-8 3Q-21 2-27-4Q-19-2-10-6Q6-11 8 0Z"/>
          <path fill="#ffd425" d="M6 0Q6 9-7 5L-3 3Q-10 4-18-2C-6 1-1-11 6 0Z"/>
          <path fill="#fffcd0" d="M5 0Q4 6-9 1Q-5 1-2-2Q4-6 5 0Z"/>
        </g>
      </g>
    </svg>
  </div>
})

// Both layouts share one timer and one RSVP app. Move the mounted timer before
// paint only on the illustrated site. Google keeps its original standalone view.
export function PaperSunset(props: AppProps) {
  useLayoutEffect(() => {
    const header = document.querySelector('.masthead')!
    const timer = document.querySelector('.message .countdown')!
    const parent = timer.parentNode!
    const next = timer.nextSibling
    header.appendChild(timer)
    return () => { parent.insertBefore(timer, next) }
  }, [])
  return <App {...props} Banner={Coliseum}>
    <div className="keepsakes"><Card/></div>
  </App>
}
