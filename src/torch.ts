// Both pieces use their original PNG coordinates. Only the clipped arm moves.
// One clock drives the salute and ignition so no timer can authorize a guest.
const catchTime = 460
const end = 1480
const smooth = (t: number, from: number, to: number) => {
  const x = Math.min(1, Math.max(0, (t - from) / (to - from)))
  return x * x * (3 - 2 * x)
}

export function presentTorch(banner: SVGSVGElement, unlocked: boolean, checking: boolean) {
  const section = banner.closest('main')!
  const part = (name: string) => section.querySelector<SVGElement>('[data-fx="' + name + '"]')!
  const arm = part('salute'), glint = part('glint'), edge = part('edge'), elbow = part('elbow')
  const flame = part('fire'), heart = part('heart'), glow = part('glow'), stone = part('stone')
  const sparks = [...banner.querySelectorAll<SVGElement>('.ember')]

  function draw(t: number) {
    const lit = unlocked && t >= catchTime
    const phase = !unlocked ? (checking ? 'checking' : 'idle')
      : !lit ? 'salute' : t < end ? 'ignition' : 'settled'
    if (banner.dataset.phase !== phase) banner.dataset.phase = phase
    if (banner.dataset.lit !== String(lit)) banner.dataset.lit = String(lit)

    const reach = smooth(t, 0, 415) - smooth(t, 615, 1250)
    const flash = smooth(t, 175, 410) - smooth(t, 465, 750)
    arm.setAttribute('transform', 'rotate(' + 12 * reach + ' 308 266)')
    elbow.setAttribute('opacity', String(Math.min(1, 6 * reach)))
    edge.setAttribute('opacity', String(.92 * flash))
    glint.setAttribute('transform', 'translate(189 11) scale(' + flash + ')')
    const rise = smooth(t, catchTime, 805)
    const crest = smooth(t, 555, 800) - smooth(t, 800, 1220)
    flame.setAttribute('opacity', lit ? '1' : '0')
    flame.setAttribute('transform', 'scale(' + (rise + .07 * crest) + ' ' + (rise + .17 * crest) + ')')
    heart.setAttribute('transform', 'scale(1 ' + (.8 + .2 * smooth(t, 685, 1060)) + ')')
    glow.setAttribute('opacity', String(rise * .64 + crest * .35))
    stone.setAttribute('opacity', String(.46 * smooth(t, 550, 1090) + .36 * crest))
    sparks.forEach((spark, i) => {
      const flight = smooth(t, 615 + i * 53, 1120 + i * 57)
      const x = (i % 2 ? 1 : -1) * (7 + flight * (14 + i * 2))
      spark.setAttribute('transform', 'translate(' + x + ' ' + (-6 - flight * (40 + 6 * (i % 3))) + ')')
      spark.setAttribute('opacity', String(4 * flight * (1 - flight)))
    })
  }

  const preference = matchMedia('(prefers-reduced-motion: reduce)')
  if (!unlocked || document.hidden || preference.matches) {
    draw(unlocked ? end : 0)
    return
  }

  let frame = 0
  const start = performance.now()
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) settle()
  })
  function cleanup() {
    cancelAnimationFrame(frame)
    observer.disconnect()
    document.removeEventListener('visibilitychange', settle)
    preference.removeEventListener('change', settle)
  }
  function settle() {
    cleanup()
    draw(end)
  }
  function tick(now: number) {
    const elapsed = now - start
    if (elapsed >= end) return settle()
    draw(elapsed)
    frame = requestAnimationFrame(tick)
  }
  // Leaving the scene finishes it. Coming back never restarts it.
  draw(0)
  observer.observe(banner.parentElement!)
  document.addEventListener('visibilitychange', settle)
  preference.addEventListener('change', settle)
  frame = requestAnimationFrame(tick)
  return cleanup
}
