// Run locally on the fictional dev adapter. Never archive a private QR or invitation.
import { chromium } from '@playwright/test'
import { existsSync, mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'vite'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {})
const server = await createServer({ mode: 'screenshots', server: { watch: null, hmr: false, host: '127.0.0.1', port: 5196, strictPort: true } })
await server.listen()
const dir = 'docs/screenshots/'
mkdirSync(dir, { recursive: true })
try {
  const root = 'http://127.0.0.1:5196/graduation-rsvp/'
  // Playwright's clock advances the sword and scroll, but CSS uses real time.
  // Sample the wind and flame at the same rate, independent of capture speed.
  async function sampleScene(page, elapsed = 0) {
    await page.evaluate(time => {
      for (const animation of document.getAnimations()) {
        if (animation.effect.getTiming().iterations === Infinity) {
          animation.pause()
          animation.currentTime = time
        } else {
          animation.finish()
        }
      }
    }, elapsed)
  }
  async function open(width,height,deviceScaleFactor = 1) {
    const page = await browser.newPage({ viewport: {width,height}, deviceScaleFactor, hasTouch: width < 800 })
    await page.route('https://**/*', route => route.abort())
    page.on('pageerror', err => console.error(err))
    await page.clock.install({time:new Date('2027-01-14T11:29:20Z')})
    await page.clock.pauseAt(new Date('2027-01-14T11:29:30Z'))
    await page.goto(root)
    await page.waitForSelector('h1')
    await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())]))
    await page.clock.runFor(100)
    await sampleScene(page)
    await page.screenshot()
    return page
  }
  async function unlock(page) {
    // Use the dev module's local fixture and the actual input. Never put a code in a URL.
    const sample = await page.evaluate(async () => (await import('./src/preview.ts')).DEMO_CODES.Family)
    await page.getByLabel('Enter invitation code').fill(sample)
    await page.keyboard.press('Enter')
  }

  const desktop = [1440,1093]
  const phone = [390,844]
  const shots = [...[desktop, phone].entries()]
  const button = (page, name) => page.getByRole('button',{name,exact:true})
  const goTop = page => page.evaluate(() => {
    document.activeElement?.blur()
    window.scrollTo({top:0,behavior:'instant'})
  })

  async function closeUp(page) {
    // Include the entire masthead and the panel to show the flame's clearance.
    // Keep this framing fixed through the shot, including the moving sword.
    return page.locator('.masthead > *, .rider, .entry').evaluateAll(nodes => {
      const boxes = nodes.map(el => el.getBoundingClientRect()).filter(box => box.width)
      const left = Math.max(0, Math.floor(Math.min(...boxes.map(box => box.left))) - 16)
      const right = Math.min(innerWidth, Math.ceil(Math.max(...boxes.map(box => box.right))) + 16)
      const bottom = Math.ceil(Math.max(...boxes.map(box => box.bottom))) + 16
      return {x:left, y:0, width:right-left, height:bottom}
    })
  }

  async function record(width, height, suffix, slow) {
    const page = await open(width,height,slow ? 2 : 1)
    const clip = slow ? await closeUp(page) : undefined
    const output = 'docs/previews/torch' + suffix + (slow ? '-slow' : '') + '.mp4'
    mkdirSync('docs/previews', {recursive:true})
    const encoder = spawn(process.env.FFMPEG_PATH || 'ffmpeg', [
      '-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate','25','-vcodec','png','-i','-',
      // The approved desktop viewport has an odd height. Pad one ivory row for 4:2:0.
      '-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2:0:0:color=0xfff8e9',
      '-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','16','-movflags','+faststart',output,
    ], {stdio:['pipe','inherit','inherit'], windowsHide:true})
    const done = once(encoder,'close')
    const phases = []
    // Both recordings play at 25 fps. Sampling every 16ms in the close-up
    // gives 2.5x slow motion without changing the live animation or duplicating frames.
    const step = slow ? 16 : 40
    const start = slow ? 8 : 14
    try {
      // Include the full three-second pause and scroll in the regular clip.
      for (let frame=0; frame<(slow ? 130 : 175); frame++) {
        if (frame === start) await unlock(page)
        await page.clock.runFor(step)
        if (frame === start + Math.ceil(280 / step) - 1) await page.locator('#rsvp').waitFor({state:'attached'})
        const phase = await page.locator('.landscape').getAttribute('data-phase')
        if (phase !== phases.at(-1)) phases.push(phase)
        await sampleScene(page, frame * step)
        if (!slow && frame === 158 && !await page.locator('#guest-name').evaluate(el => el.matches(':focus')))
          throw new Error('The first field should be focused')
        const png = await page.screenshot({clip})
        if (!encoder.stdin.write(png)) await once(encoder.stdin,'drain')
      }
    } finally { encoder.stdin.end() }
    if ((await done)[0] !== 0 || phases.join() !== 'idle,checking,windup,swing,flight,ignition,settled')
      throw new Error('Incomplete recording ' + output + ' (' + phases.join() + ')')
    await page.close()
  }

  async function captureReply(page, name, margin) {
    await goTop(page)
    const clip = await page.locator('.rsvp').evaluate((el, margin) => {
      const box = el.getBoundingClientRect()
      return { x: box.left-margin, y: box.top+scrollY, width: box.width+2*margin, height: box.height }
    },margin)
    await page.screenshot({path:dir+name+'.png',fullPage:true,clip})
  }

  async function cases(width,height,suffix) {
    const page = await open(width,height)
    const shot = name => page.screenshot({path:dir+name+suffix+'.png'})
    await page.screenshot({path:dir+(suffix ? 'mobile' : 'desktop')+'.png'})
    if (suffix) await page.screenshot({path:dir+'mobile-full.png',fullPage:true})
    const flip = button(page,'Flip card')
    await flip.evaluate(b => b.click())
    await page.screenshot({path:dir+'reverse'+suffix+'.png',animations:'disabled'})
    await flip.evaluate(b => b.click())
    await sampleScene(page)
    await page.getByLabel('Enter invitation code').fill('incorrect')
    await page.keyboard.press('Enter')
    await page.clock.runFor(320)
    await page.getByRole('alert').waitFor()
    await goTop(page)
    await shot('invalid')
    await unlock(page)
    await page.clock.runFor(280)
    await page.locator('#rsvp').waitFor({state:'attached'})
    let elapsed = 0
    for (const [at, name, phase] of [
      [235, 'windup', 'windup'],
      [520, 'release', 'flight'],
      [780, 'flight', 'flight'],
      [1110, 'contact', 'ignition'],
      [1590, 'lit', 'settled'],
    ]) {
      await page.clock.runFor(at - elapsed)
      elapsed = at
      if (await page.locator('.landscape').getAttribute('data-phase') !== phase)
        throw new Error('Unexpected animation phase at ' + name)
      if (name === 'lit') {
        await page.clock.runFor(3700)
        if (!await page.locator('#guest-name').evaluate(el => el.matches(':focus')))
          throw new Error('The lit torch should advance to the RSVP form')
        await goTop(page)
      }
      await sampleScene(page, at)
      await shot(name)
    }
    await page.locator('#guest-name').fill('Alex Example')
    await page.locator('#guest-email').fill('alex@example.org')
    await page.getByRole('radio',{name:'Count me in'}).evaluateAll(radios => radios.forEach(r => r.click()))
    await page.locator('#ceremony-count').fill('3')
    await page.locator('#dinner-count').fill('2')
    await page.locator('#dinner-companion').fill('Sam Example')
    if (suffix) {
      await goTop(page)
      await page.screenshot({path:dir+'invitation.png',fullPage:true})
    } else await captureReply(page,'rsvp',60)
    await button(page,'Save RSVP').evaluate(b => b.click())
    await page.clock.runFor(800)
    await page.waitForSelector('.confirmed')
    await captureReply(page,'receipt'+suffix,suffix ? 15 : 60)
    await page.close()
  }

  if (process.argv.includes('--video')) {
    for (const slow of [false,true]) {
      for (const [index,size] of shots) await record(...size, index ? '-mobile' : '', slow)
    }
  } else {
    for (const [index,size] of shots) await cases(...size,index ? '-mobile' : '')
    for (const [width,height,name] of [[320,568,'compact'],[360,780,'small'],[768,1024,'tablet'],[1024,768,'laptop']]) {
      const page = await open(width,height)
      await page.screenshot({path:dir+name+'.png',fullPage:true})
      await page.close()
    }
    // The share poster in public/preview.png is independent of these UI captures.
  }
} finally {
  await browser.close()
  await server.close()
}
