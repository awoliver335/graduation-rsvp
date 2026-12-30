// Everything here is in the stadium's 460-unit coordinate system. Hands, feet
// and prop are pinned to world positions, so the crop never changes the handoff.
export const contact = 820
export const duration = 1500
const rad = Math.PI / 180
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
function ease(t: number, from: number, to: number) {
  const u = Math.max(0, Math.min(1, (t - from) / (to - from)))
  return u * u * (3 - 2 * u)
}

type Point = [number, number]
// Bend a pair of bones between fixed endpoints, with opposite bends for arm and legs.
function joint([x,y]: Point, [u,v]: Point, length: number, side: number): Point {
  const dx = u-x, dy = v-y
  const d = Math.max(.01, Math.hypot(dx, dy))
  const h = side * Math.sqrt(Math.max(0, length*length - d*d/4)) / d
  return [(x+u)/2 - dy*h, (y+v)/2 + dx*h]
}
const segment = (a: Point, b: Point) => 'M' + a + 'L' + b

export function drawTorch(svg: SVGSVGElement) {
  const parts = Object.fromEntries([...svg.querySelectorAll<SVGElement>('[data-fx]')].map(el => [el.dataset.fx!, el]))
  const move = (name: string, x: number, y: number, angle=0, scale=1) =>
    parts[name].setAttribute('transform', 'translate('+x+' '+y+') rotate('+angle+') scale('+scale+')')
  const opacity = (name: string, value: number) => parts[name].setAttribute('opacity', String(value))
  const line = (name: string, a: Point, b: Point) => parts[name].setAttribute('d', segment(a, b))
  return (t: number) => {
    const stride = ease(t, 15, 515)
    const reach = ease(t, 160, 575)
    const tip = ease(t, 535, contact)
    const settle = ease(t, 920, 1440)
    const lean = reach * (1-settle)
    const x = -140 + stride * 51
    const y = 163 - 4 * Math.sin(2 * Math.PI * stride) + 1.6 * Math.sin(Math.PI * settle)
    for (const leg of ['front', 'back']) {
      const front = leg === 'front'
      const phase = front ? ease(t, 15, 305) : ease(t, 232, 530)
      const step = Math.sin(phase * Math.PI)
      const hip: Point = [x + (front ? 6 : -6), y]
      const foot: Point = [lerp(-140,-89,phase) + (front ? 15 : -16), 212-step*13]
      const knee = joint(hip, foot, 27, -1)
      line(leg+'Thigh', hip, knee)
      line(leg+'Calf', knee, foot)
      line(leg+'Shin', [lerp(knee[0],foot[0],.2),lerp(knee[1],foot[1],.2)], foot)
      move(leg+'Boot', ...foot, (front ? -12 : 46)*step)
    }
    move('body', x, y, 7*lean)
    move('cape', x-7+lean*4, y-36, 12*Math.sin(stride*Math.PI)+lean*5-4*Math.sin(settle*Math.PI))
    move('head', x+lean*5, y-52, -11*lean+tip*(1-settle)*9)
    const shoulder: Point = [x+7+lean*4,y-33]
    const wrist: Point = [x+25+10*reach+6*tip-16*settle, y-14-44*reach+9.5*tip+34*settle]
    const elbow = joint(shoulder, wrist, 21, 1)
    line('upperArm',shoulder,elbow)
    line('forearm',elbow,wrist)
    line('bracer',[lerp(elbow[0],wrist[0],.28),lerp(elbow[1],wrist[1],.28)],wrist)
    // At contact the wrist is (-48,114.5). The end of the 31-unit shaft
    // touches the left lip at (-21.15,130). Retract after the fire catches.
    const angle = 24 - 13*reach + 109*tip - 83*settle
    move('torch',...wrist,angle)
    move('hand',...wrist,angle-60)
    const endX = wrist[0]+31*Math.sin(angle*rad)
    const endY = wrist[1]-31*Math.cos(angle*rad)
    move('pilot',endX,endY,-10 + 19*tip,1-ease(t,contact, 905))
    const ignited = t >= contact
    const growth = ease(t,contact,1180)
    const flare = Math.sin(Math.PI*ease(t, contact, 1370))
    const lift = ease(t,contact,1010)
    move('fire',lerp(-21,32,growth),130,0,ignited ? .07+.89*growth+flare*.12 : 0)
    opacity('fire',ignited ? 1 : 0)
    opacity('halo', .74*lift+.24*flare)
    opacity('reflection',.65*growth+.18*flare)
    if (svg.dataset.lit !== String(ignited)) svg.dataset.lit = String(ignited)
    svg.dataset.phase = t <= 0 ? 'idle' : t < contact ? 'approach' : t < duration ? 'ignition' : 'settled'
    for (let i=0; i<10; i++) {
      const progress = ease(t, contact+66+i*12, 1310+(i%4)*47)
      move('spark'+i, 28+Math.sin(i*8.1)*(21+67*progress),128-progress*(76+i%5*13),i*37,Math.sin(progress*Math.PI))
    }
  }
}
