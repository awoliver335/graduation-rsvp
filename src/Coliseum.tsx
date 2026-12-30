import { memo, useLayoutEffect, useRef } from 'react'
import { App, type AppProps } from './App'
import { Rider } from './Rider'
import { Card } from './Card'
import { presentTorch } from './torch'
import './stadium.css'
import './ticket.css'
import './card.css'

const base = import.meta.env.BASE_URL

// This central slice of the panorama uses the same scale as the 1672 × 312
// bitmap. Its local x=0 is the centre of the rim (836,8) at every breakpoint.
const Coliseum = memo(function Coliseum({ unlocked, checking }: { unlocked: boolean, checking: boolean }) {
  const effects = useRef<SVGSVGElement>(null)
  useLayoutEffect(() => presentTorch(effects.current!, unlocked, checking), [unlocked, checking])
  return <div className="panorama" aria-hidden="true">
    <div className="sunset-crop">
      <img alt="" src={base + 'coliseum-paper-sunset.png'} width="1672" height="312" fetchPriority="high"
        onError={e => { e.currentTarget.hidden = true }}/>
    </div>
    <svg ref={effects} className="landscape" viewBox="-240 0 480 312" preserveAspectRatio="none" focusable="false">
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
      </g>
    </svg>
    <Rider/>
    <svg className="flight" focusable="false">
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
