// The articulated arm uses source pixels. Flight uses the panorama overlay's
// CSS pixels, so it follows the cropped tower and the independently scaled rider.
const release = 500
const impact = 1050
const end = 1500
const smooth = (time: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (time - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

function throwPath(overlay: SVGSVGElement, tip: SVGGraphicsElement, burner: SVGGraphicsElement) {
  const inverse = overlay.getScreenCTM()!.inverse()
  function origin(el: SVGGraphicsElement) {
    const matrix = inverse.multiply(el.getScreenCTM()!)
    return new DOMPoint(matrix.e, matrix.f)
  }
  const from = origin(tip)
  const to = origin(burner)
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (!(dx < 0 && dy < 0)) throw Error('Scene is not measurable')
  // A shallow leftward launch, a high arc, then a steep descent into the rim.
  // The control point above the rim is limited by the free centre of the masthead.
  const lift = Math.min(48, -dx * .28, from.y * .68)
  // The clock overlaps the facade. Where the sword has little horizontal
  // clearance, climb sooner so the ember clears the clock's upper right corner.
  const clock = document.querySelector('.masthead [role=timer], .masthead .countdown strong')?.getBoundingClientRect()
  const corner = clock && new DOMPoint(clock.right, clock.top).matrixTransform(inverse)
  const rise = corner ? Math.max(0, from.y - corner.y) : 0
  const bend = corner ? Math.min(1, rise / Math.max(1, from.x - corner.x)) : 0
  const a = { x: from.x + dx * (.37 - .32 * bend), y: from.y - Math.max(-dx * .106, rise * 1.65) }
  // Bound the final tangent so a wide banner still shows the ember entering the rim.
  const b = { x: to.x + Math.min(84, -dx * (.14 + .18 * bend)), y: to.y - lift }
  // Ease into taller arcs so the first frame stays close to the sword tip.
  const launchSpeed = Math.min(1, 112 / (from.y - a.y))
  return (progress: number) => {
    const t = progress * (1 - (1 - launchSpeed) * (1 - progress) ** 2)
    const u = 1 - t
    const x = u**3 * from.x + 3*u*u*t * a.x + 3*u*t*t * b.x + t**3 * to.x
    const y = u**3 * from.y + 3*u*u*t * a.y + 3*u*t*t * b.y + t**3 * to.y
    const vx = u*u*(a.x-from.x) + 2*u*t*(b.x-a.x) + t*t*(to.x-b.x)
    const vy = u*u*(a.y-from.y) + 2*u*t*(b.y-a.y) + t*t*(to.y-b.y)
    return `translate(${x} ${y}) rotate(${Math.atan2(vy, vx) * 180 / Math.PI})`
  }
}

// Finish visual playback even if the guest leaves the scene. Only a visible
// completion is eligible to advance to the form on the initial unlock.
export function presentTorch(banner: SVGSVGElement, unlocked: boolean, checking: boolean, onLit: (visible: boolean) => void) {
  const scene = banner.parentElement!
  const overlay = scene.querySelector<SVGSVGElement>('.flight')!
  const part = (name: string) => scene.querySelector<SVGGraphicsElement>('[data-fx="' + name + '"]')!
  const shoulder = part('shoulder'), elbow = part('elbow'), wrist = part('wrist')
  const tip = part('tip'), charge = part('charge'), edge = part('edge')
  const trail = part('trail'), comet = part('comet')
  const burner = banner.querySelector<SVGGElement>('#burner')!
  const fire = part('fire'), heart = part('heart'), glow = part('glow'), stone = part('stone')
  const sparks = [...overlay.querySelectorAll('.spark')]
  const embers = [...banner.querySelectorAll('.ember')]
  const transform = (el: Element, value: string) => el.setAttribute('transform', value)
  const opacity = (el: Element, n: number) => el.setAttribute('opacity', String(n))
  let path: ReturnType<typeof throwPath> | undefined

  function pose(time: number) {
    // Rotate the far arm first, delay the wrist, and let the hand keep moving
    // after release. Express absolute poses as nested local joint rotations.
    const draw = smooth(time, 0, 250)
    const back = smooth(time, 760, 1260)
    const upper = 18*draw - 27*smooth(time, 250, 500) + 9*back
    const forearm = 22*draw - 25*smooth(time, 275, 510) + 3*back
    const sword = 68*draw - 88*smooth(time, 335, 740) + 20*back
    const s = `rotate(${upper} 362 315)`
    const e = `rotate(${forearm - upper} 307 266)`
    transform(shoulder, s)
    transform(elbow, e)
    transform(wrist, `${s} ${e} rotate(${sword - forearm} 266 218)`)
    const heat = smooth(time, 15, 320)
    opacity(edge, heat * (1 - smooth(time, release, 705)))
    opacity(charge, time < release ? heat : 0)
    transform(charge, `scale(${heat})`)
  }

  function flight(time: number) {
    if (!path) {
      // A frame may skip the release instant. Sample that precise pose once,
      // before drawing the follow-through, even on a slow or throttled device.
      pose(release)
      path = throwPath(overlay, tip, burner)
    }
    const position = path
    const t = (time - release) / (impact - release)
    const size = Math.min(1, .46 + .54 * smooth(t, 0, .17)) * (1 - .72 * smooth(t, .86, 1))
    const scale = Math.min(1, Math.max(.61, overlay.clientWidth / 1000))
    opacity(trail, 1)
    transform(comet, position(t) + ` scale(${size * scale})`)
    sparks.forEach((spark, i) => {
      const lag = .04 + .035 * i
      const side = (i % 2 ? 1 : -1) * (4 + i * 1.8)
      transform(spark, position(Math.max(0, t-lag)) + ` scale(${scale}) translate(0 ${side})`)
      opacity(spark, smooth(t, lag, lag + .09) * (1 - smooth(t, .65, .98)) * (1 - .13*i))
    })
  }

  function light(time: number) {
    const lit = time >= impact
    const rise = smooth(time, impact, 1220)
    const flare = rise - smooth(time, 1220, end)
    if (banner.dataset.lit !== String(lit)) banner.dataset.lit = String(lit)
    opacity(fire, lit ? 1 : 0)
    transform(fire, `scale(${rise + .15 * flare} ${rise + .19 * flare})`)
    transform(heart, `scale(1 ${.8 + .2 * smooth(time, impact, 1320)})`)
    opacity(glow, lit ? .64 + .35 * flare : 0)
    opacity(stone, .46 * rise + .36 * flare)
    embers.forEach((spark, i) => {
      const t = smooth(time, impact + 22*i, 1370 + 23*i)
      const x = (i % 2 ? 1 : -1) * (7 + t * (14 + i * 2))
      transform(spark, `translate(${x} ${-6 - t * (40 + 6 * (i % 3))})`)
      opacity(spark, 4*t*(1-t))
    })
  }

  function draw(time: number) {
    const phase = !unlocked ? (checking ? 'checking' : 'idle')
      : time < 250 ? 'windup' : time < release ? 'swing'
      : time < impact ? 'flight' : time < end ? 'ignition' : 'settled'
    if (banner.dataset.phase !== phase) banner.dataset.phase = phase
    if (phase === 'flight') flight(time)
    else opacity(trail, 0)
    pose(time)
    light(time)
  }

  const preference = matchMedia('(prefers-reduced-motion: reduce)')
  if (!unlocked || document.hidden || preference.matches || scene.querySelector('[hidden]')) {
    draw(unlocked ? end : 0)
    if (unlocked) onLit(!document.hidden)
    return
  }

  let frame = 0
  let stopped = false
  const start = performance.now()
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) stopOffscreen()
  })
  function cleanup() {
    stopped = true
    cancelAnimationFrame(frame)
    observer.disconnect()
    document.removeEventListener('visibilitychange', stopOffscreen)
    preference.removeEventListener('change', settle)
    window.removeEventListener('resize', resize)
  }
  function finish(visible: boolean) {
    if (stopped) return
    cleanup()
    draw(end)
    onLit(visible)
  }
  function stopOffscreen() { finish(false) }
  function settle() { finish(true) }
  function resize() {
    if (path) settle()
  }
  function tick(now: number) {
    if (stopped) return
    const elapsed = Math.max(0, now - start)
    if (elapsed >= end) return settle()
    try {
      draw(elapsed)
      frame = requestAnimationFrame(tick)
    } catch {
      // A lost SVG coordinate system must never block an authorized form.
      settle()
    }
  }
  draw(0)
  observer.observe(scene)
  document.addEventListener('visibilitychange', stopOffscreen)
  preference.addEventListener('change', settle)
  window.addEventListener('resize', resize)
  frame = requestAnimationFrame(tick)
  return cleanup
}
