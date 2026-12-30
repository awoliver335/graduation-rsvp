import { memo, useLayoutEffect, useRef } from 'react'
import { App, type AppProps } from './App'
import { Card } from './Card'
import { presentTorch } from './torch'
import './stadium.css'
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
  </div>
})

const armBoundary = 'M145 0H298L294 185L338 244L322 255L294 278L279 293L205 207H145Z'

const Rider = memo(function Rider() {
  return <div className="rider" aria-hidden="true">
    <svg viewBox="0 0 887 887" focusable="false">
      <defs>
        <image id="mounted-art" href={base + 'mounted-trojan-01.png'} width="887" height="887"/>
        {/* Cut at the gold bracer. The remaining contour passes through transparent pixels. */}
        <clipPath id="fixed-paper">
          <path clipRule="evenodd" d={'M0 0H887V887H0Z' + armBoundary}/>
        </clipPath>
        <clipPath id="sword-arm"><path d={armBoundary}/></clipPath>
        <radialGradient id="blade-shine">
          <stop stopColor="#fff"/><stop offset=".48" stopColor="#ffdb31" stopOpacity=".7"/>
          <stop offset="1" stopColor="#ffc200" stopOpacity="0"/>
        </radialGradient>
        <path id="star" d="M0-24Q3-5 22 0Q4 3 0 24Q-4 4-22 0Q-3-4 0-24Z"/>
      </defs>
      <use href="#mounted-art" clipPath="url(#fixed-paper)"/>
      <path data-fx="elbow" opacity="0" d="M286 268Q307 249 320 251L329 264L304 288Z" fill="#6e1720"/>
      <g data-fx="salute">
        <use href="#mounted-art" clipPath="url(#sword-arm)"/>
        <path data-fx="edge" opacity="0" d="M189 11L207 87L241 178L253 174Z" fill="#fff396"/>
        <g data-fx="glint" transform="scale(0)">
          <circle r="97" fill="url(#blade-shine)"/>
          <use href="#star" transform="scale(2.2)" fill="#fffbe6" stroke="#ffbf13" strokeWidth="2"/>
        </g>
      </g>
      <g fill="#efaa05"><use href="#star" x="66" y="155"/><use href="#star" x="855" y="100"/></g>
    </svg>
  </div>
})

// Only Pages imports the two full-size PNGs. The bound Google form stays standalone.
export function PaperSunset(props: AppProps) {
  return <App {...props} Banner={Coliseum}>
    <div className="keepsakes"><Rider/><Card/></div>
  </App>
}
