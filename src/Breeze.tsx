import type { CSSProperties } from 'react'
import './breeze.css'

// Cloth attachment points on the 1672 × 312 print. Offset and slope line
// up the sliver of sky behind each flag with the local mountain ridge.
const flags = [
  [386.8,112,-5,10], [441,107,.5,1], [497.6,103,-1.5,3], [556.3,102,2,-4],
  [614.7,100,-2,4], [679.5,98,-2,3], [997,98,-2,1], [1070,101,2,-4],
  [1138.4,103,-4,6], [1205.5,109,-1,4], [1262.6,112,4,-8], [1305,116,3,-5],
]

// Leave a little sky around the paper edges. Each cut pivots at the base
// of its trunk or shrub, behind the next overlapping layer of the print.
const foliage = [
  [59,222,'M11 69H79L108 139L74 149V217H44V151H11Z'],
  [112,224,'M72 12H171V98H134V216L99 232V98L73 69Z'],
  [176,225,'M143 112H215V172H188V223H166V172H143Z'],
  [277,212,'M252 132H303V164L284 174V211H268V175H252Z'],
  [1452,212,'M1422 123H1480V173H1461V211H1443V173H1422Z'],
  [1521,226,'M1471 70H1566V139H1532V221L1511 235V139H1471Z'],
  [1602,207,'M1540 10H1658V100H1614V204H1581V100H1567L1540 69Z'],
  [177,276,'M123 213H195L217 260L191 279L164 248H123Z'],
  [281,285,'M260 246H302V288L271 278Z'],
  [1410,285,'M1388 249H1430V276L1394 287Z'],
  [1478,274,'M1440 222H1518L1492 263L1440 273Z'],
] as const

export function Breeze() {
  return <svg className="breeze" viewBox="0 0 1672 312" preserveAspectRatio="none" focusable="false">
    <defs>
      <image id="sunset-print" href={import.meta.env.BASE_URL + 'coliseum-paper-sunset.png'} width="1672" height="312"/>
      <clipPath id="behind-flag"><path d="M0 -1L20 9V32Q14 32 0 20Z"/></clipPath>
      <radialGradient id="sunlight" gradientUnits="userSpaceOnUse" cx="406" cy="123" r="445">
        <stop stopColor="#fffbbc" stopOpacity=".78"/>
        <stop offset="1" stopColor="#ffb843" stopOpacity="0"/>
      </radialGradient>
      <g id="flag-hoist">
        <path fill="#bc1921" d="M0 0Q4 2 9 7V21Q4 16 0 14Z" stroke="#8a1022" strokeWidth=".45"/>
        <path fill="none" stroke="#fff3df" strokeWidth="1.8" d="M0 7Q4 9 9 14M0 11Q4 13 9 18"/>
        <path fill="#202d54" d="M0 0Q4 2 9 7V15Q4 10 0 8Z"/>
      </g>
      <g id="flag-fly">
        <path fill="#b31822" d="M-.35 0Q4 3 10 4L9 18Q4 17-.35 14Z" stroke="#8a1022" strokeWidth=".45"/>
        <path fill="none" stroke="#fff3df" strokeWidth="1.8" d="M0 3Q4 6 9.75 7M0 7Q4 10 9.5 11M0 11Q4 14 9.15 15"/>
      </g>
    </defs>
    {foliage.map(([x,y,outline],i) => <g key={i}>
      <clipPath id={'leaf-' + i}><path d={outline}/></clipPath>
      <g className={i < 7 ? 'palm' : 'bush'} style={{
        transformOrigin: x + 'px ' + y + 'px', animationDelay: -(x % 13) * .38 + 's',
      }}>
        <use href="#sunset-print" clipPath={'url(#leaf-' + i + ')'}/>
      </g>
    </g>)}
    <g fill="url(#sunlight)" className="sun-rays">
      <path d="M340 92Q218 43 0 24V0H118Q271 36 346 83ZM395 54L358 0H398L402 54ZM473 89Q648 19 845 0H734Q577 28 469 82Z"/>
      <path d="M365 66L220 0H319L382 58ZM433 56L511 0H569L448 64ZM479 100Q749 42 1002 0H1160Q818 62 481 110Z"/>
      <path d="M0 80Q192 64 330 104L328 113Q154 72 0 114ZM451 68L587 0H733Q569 32 464 79Z"/>
    </g>
    {flags.map(([x,y,offset,slope],i) => <g key={x} transform={`translate(${x} ${y})`}
      style={{ '--lag': -i * .27 + 's', '--wave': 1.85 + (i % 4) * .16 + 's' } as CSSProperties}>
      <g clipPath="url(#behind-flag)">
        <use href="#sunset-print" x={-x-23} y={-y} transform={`translate(0 ${offset}) skewY(${slope}) scale(1.6 1)`}/>
      </g>
      <g className="flag">
        <use href="#flag-hoist"/>
        <g transform="translate(9 7)"><use className="flag-end" href="#flag-fly"/></g>
      </g>
    </g>)}
  </svg>
}
