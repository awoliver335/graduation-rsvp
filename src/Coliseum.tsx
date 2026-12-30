import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { Stadium, Sky } from './Stadium'
import { drawTorch, duration } from './torch'

function Leg({ part }: {part: 'front' | 'back'}) {
  return <g strokeLinecap="round" fill="#271d2a">
    <path data-fx={part+'Thigh'} stroke="#632a23" strokeWidth="14"/>
    <path data-fx={part+'Calf'} stroke="#251c29" strokeWidth="11"/>
    <path data-fx={part+'Shin'} stroke="#e69531" strokeWidth="8"/>
    <g data-fx={part+'Boot'}>
      <path d="M-6-3H5L8 0L16 2L17 6H-7Z"/>
      <path d="M-5 0H5M-6 4H13" stroke="#df8938" strokeWidth="1.4"/>
    </g>
  </g>
}

function Bearer() {
  return <g id="torchbearer" strokeLinejoin="round">
    <g data-fx="cape">
      <g className="cape">
        <path d="M4-3C-21 1-21 22-54 23Q-43 26-48 37Q-52 52-64 56C-28 61-11 49 8 20Z" fill="#791423" stroke="#381a25" strokeWidth="2.6"/>
        <path d="M1 0Q-15 21-47 26L-44 36Q-25 36 1 10Q-18 42-43 44L-52 54C-24 53-1 31 1 0Z" fill="#ca1c23"/>
        <path d="M-54 54Q-26 57-9 36" fill="none" stroke="#ffb528" strokeWidth="2"/>
      </g>
    </g>
    <Leg part="back"/><Leg part="front"/>
    <g data-fx="body" stroke="#381a22" strokeWidth="2.5">
      <path d="M-15-35L-5-42H8L18-30L12-8H-11Z" fill="#ffbd38"/>
      <path d="M-12-32L-4-31L-8-21L12-23L6-18L12-13L-11-12Z" fill="#a64521" stroke="none"/>
      <path d="M-12-12H13L20 9L-19 10Z" fill="#a81423"/>
      <path d="M-11-10L-16 7M-6-10L-7 7M0-10L1 7M6-10L9 7M11-10L18 7" stroke="#ffbb2f" strokeWidth="3.8"/>
      <path d="M-14-13H14V-7H-14Z" fill="#36202b"/>
      <path d="M-11-34L-23-19L-9-10" stroke="#7d3424" strokeWidth="10" fill="none" strokeLinecap="round"/>
      <circle cx="-18" cy="-17" r="17" fill="#ef9924"/>
      <circle cx="-18" cy="-17" r="12" fill="#981321" stroke="#fdcf50"/>
      <path d="M-18-27L-15-20L-8-20L-14-15L-12-8L-18-12L-24-8L-22-15L-28-20L-21-20Z" stroke="none" fill="#ffcf38"/>
    </g>
    <g data-fx="head">
      <path d="M-11-9Q-19 0-37 6Q-33-2-29-10Q-30-29-10-34Q7-40 17-24L8-15Z" fill="#b11220" stroke="#471429" strokeWidth="3"/>
      <path d="M-32 0Q-22-10-26-14Q-17-36 11-30Q-16-31-18-10Z" fill="#ee4230"/>
      <path d="M-12 4V-11L7-17L14-6L18 1L14 2L13 10L5 13L4 16L-6 13Z" fill="#a9502f" stroke="#2d1c26" strokeWidth="2.8"/>
      <path d="M-18 8Q-22-18-7-21Q13-26 18-8L12-6L4-1L5 8L-8 15L-11 5Z" fill="#ffc545" stroke="#311e26" strokeWidth="2.8"/>
      <path d="M-15 2L-14-8L-3-14L-8 9ZM-3-5L14-8L2-3L3 6L-2 8Z" fill="#983b21"/>
      <path d="M5-4L14-6L13 0L6 1Z" fill="#251c29"/>
      <path d="M6-2H11" stroke="#fff4ba" strokeWidth="2"/>
      <path d="M-12-11Q-3-25 12-13" fill="none" stroke="#fff3a7" strokeWidth="3"/>
      <path d="M-10 12L6 13L6 19L-18 19Z" fill="#b41624" stroke="#411927" strokeWidth="2"/>
    </g>
    <g strokeLinecap="round" strokeWidth="11">
      <path data-fx="upperArm" stroke="#793622"/>
      <path data-fx="forearm" stroke="#622723"/>
      <path data-fx="bracer" stroke="#febe43" strokeWidth="8"/>
    </g>
    <g data-fx="torch" fill="#47202a">
      <path d="M-3 10L-4-25H4L3 10Z"/>
      <path d="M-1 7L0-29" stroke="#ffc648" strokeWidth="2"/>
      <path d="M-9-31H9L4-17H-4Z" stroke="#401d29" strokeWidth="2" fill="#cc6b23"/>
      <path d="M-9-29H9M-5-21H5" stroke="#ffdc62" strokeWidth="3"/>
    </g>
    <ellipse data-fx="hand" rx="6.5" ry="5.5" fill="#cd7544" stroke="#3d1e23" strokeWidth="2.5"/>
    <g data-fx="pilot">
      <circle cy="-10" r="30" fill="url(#warmth)"/>
      <g className="flame-tip">
        <path d="M-6 0C-15-10-5-11-8-24L-2-19Q-6-27 3-33Q2-23 10-14Q13-7 6 0Z" fill="#f54411" stroke="#b7270e" strokeWidth="1.2"/>
        <path d="M-4 0Q-9-8-4-14L0-9L2-23Q12-8 4 0Z" fill="#ffe030"/>
        <path d="M-3 0L1-10L4 0Z" fill="#fffde2"/>
      </g>
    </g>
  </g>
}

function Cauldron() {
  return <g id="cauldron">
    <ellipse data-fx="halo" opacity="0" cx="31" cy="120" rx="170" ry="137" fill="url(#warmth)"/>
    <g transform="translate(32 130)">
      <path d="M-57 0H57L46 21L23 29L15 37V64L26 72H39L47 87H-47L-39 72H-26L-15 64V37L-23 29L-46 21Z" fill="#252035" stroke="#251722" strokeWidth="4"/>
      <path d="M-52 5H50L46 10H-50ZM-40 20L38 21L20 27H-20ZM-15 34L-4 37L-8 63L-23 70L-15 62ZM-39 74H37L40 79H-42Z" fill="#b94a28"/>
      <path d="M-57 0H57M-41 73H41" stroke="#ffba43" strokeWidth="4"/>
      <path d="M-24 27H24M-45 83H45" stroke="#7b292c" strokeWidth="4"/>
      <path d="M-4 38H6L3 63H-4Z" fill="#65312e"/>
      <path d="M-58 0H58" stroke="#342132" strokeWidth="4"/>
    </g>
    <g data-fx="fire" opacity="0">
      <path className="outer-flame" fill="#ce2812" d="M-47 0C-64-32-30-41-46-77Q-26-71-25-51C-10-71-25-96 8-119C-3-81 31-86 26-43Q37-56 36-72C60-51 38-32 59-45Q46-35 47-26Q52-13 45 0Z"/>
      <path className="inner-flame" fill="#ff8410" d="M-45 0Q-56-16-36-48Q-41-31-27-28Q-21-66-8-72Q-12-54-5-49Q6-70 6-90C29-58 11-52 26-30L37-42Q30-28 42-33L39-19Q49-12 40 0Z"/>
      <path className="flame-tip" fill="#ffdd28" d="M-39 0L-38-24L-26-10Q-16-19-17-44L-9-35L1-70Q22-50 12-29L26-40L27-19L37-26L32 0Z"/>
      <path fill="#fffab5" d="M-27 0Q-27-11-17-19L-8-12L1-46Q14-28 9-16L22-26L27 0Z"/>
      <path d="M-54 0H54" stroke="#fff083" strokeWidth="4"/>
    </g>
    {Array.from({length:10},(_,i) => <ellipse data-fx={'spark'+i} rx="1.7" ry="4" fill="#fff38b" key={i}/>)}
  </g>
}

export const Coliseum = memo(function Coliseum({ unlocked, checking }: { unlocked: boolean, checking: boolean }) {
  const svg = useRef<SVGSVGElement>(null)
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [paused, setPaused] = useState(false)
  const [visible, setVisible] = useState(true)
  const elapsed = useRef(0)
  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let seen = true
    const resume = () => setVisible(seen && !document.hidden)
    const sync = () => setReduced(motion.matches)
    const observer = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; resume() })
    observer.observe(svg.current!)
    motion.addEventListener('change', sync)
    document.addEventListener('visibilitychange', resume)
    return () => {
      observer.disconnect()
      motion.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [])
  const still = paused || reduced
  useLayoutEffect(() => {
    const draw = drawTorch(svg.current!)
    if (!unlocked) elapsed.current = 0
    else if (still) elapsed.current = duration
    draw(elapsed.current)
    if (!unlocked || !visible || elapsed.current >= duration) return
    let frame = 0
    let previous = performance.now()
    const tick = (now: number) => {
      elapsed.current = Math.min(duration, elapsed.current + Math.max(0,now-previous))
      previous = now
      draw(elapsed.current)
      if (elapsed.current < duration) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [unlocked, still, visible])

  return <div className="panorama" data-static={still} data-visible={visible} data-checking={checking}>
    <svg ref={svg} className="landscape" role="img" aria-label="A torchbearer at the Los Angeles Coliseum at sunset"
      viewBox="-1150 0 2300 460" preserveAspectRatio="xMidYMid slice">
      <Sky/><Stadium/><Cauldron/><Bearer/>
    </svg>
    {!reduced && <button type="button" className="pause" aria-label={paused ? 'Resume motion' : 'Pause motion'}
      onClick={() => setPaused(!paused)}>{paused ? <Play/> : <Pause/>}</button>}
  </div>
})
