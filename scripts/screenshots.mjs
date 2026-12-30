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
  async function open(width,height) {
    const page = await browser.newPage({ viewport: {width,height}, hasTouch: width < 800 })
    await page.route('https://**/*', route => route.abort())
    page.on('pageerror', err => console.error(err))
    await page.clock.install({time:new Date('2027-01-14T11:29:20Z')})
    await page.clock.pauseAt(new Date('2027-01-14T11:29:30Z'))
    await page.goto(root)
    await page.waitForSelector('h1')
    await page.evaluate(() => document.fonts.ready)
    await page.clock.runFor(100)
    await page.evaluate(() => document.getAnimations().filter(a => a.effect.getTiming().iterations === 1).forEach(a => a.finish()))
    return page
  }
  async function unlock(page) {
    // Use the dev module's local fixture and the actual input. Never put a code in a URL.
    const sample = await page.evaluate(async () => (await import('./src/preview.ts')).DEMO_CODES.Friday)
    await page.getByLabel('Enter invitation code').fill(sample)
    await page.keyboard.press('Enter')
  }
  async function record(width,height,suffix) {
    const page = await open(width,height)
    mkdirSync('docs/previews', {recursive:true})
    const encoder = spawn(process.env.FFMPEG_PATH || 'ffmpeg', [
      '-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate','25','-vcodec','png','-i','-',
      '-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','16','-movflags','+faststart','docs/previews/torch'+suffix+'.mp4',
    ], { stdio: ['pipe','inherit','inherit'], windowsHide: true })
    const done = once(encoder,'close')
    // Keep CSS loops and the actual rAF choreography on the same 25 fps timeline.
    await page.evaluate(() => { window.motionStarts = new WeakMap() })
    try {
      for (let frame=0; frame<77; frame++) {
        if (frame === 12) await unlock(page)
        await page.clock.runFor(40)
        await page.evaluate(t => {
          for (const animation of document.getAnimations()) {
            if (animation.playState === 'finished') continue
            animation.pause()
            if (!window.motionStarts.has(animation)) window.motionStarts.set(animation, t)
            animation.currentTime = t - window.motionStarts.get(animation)
          }
        },frame*40)
        const png = await page.screenshot({type:'png'})
        if (!encoder.stdin.write(png)) await once(encoder.stdin,'drain')
      }
    } finally { encoder.stdin.end() }
    if ((await done)[0] !== 0 || await page.locator('.landscape').getAttribute('data-phase') !== 'settled')
      throw new Error('Incomplete torch preview')
    await page.close()
  }

  if (process.argv.includes('--video')) {
    await record(390,844,'-mobile')
    await record(1440,900,'')
  } else {
    // Render each breakpoint in its own context. Prepaint the offscreen 3D
    // card before asking the browser for a single full-page capture.
    async function fullPage(page, name) {
      await page.evaluate(() => Promise.all([...document.images].map(img => img.decode())))
      await page.evaluate(() => document.querySelector('.card').scrollIntoView({behavior:'instant',block:'center'}))
      await page.clock.runFor(80)
      await page.screenshot()
      await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}))
      await page.clock.runFor(80)
      await page.screenshot({path:dir + name + '.png', fullPage:true})
    }
    for (const [width, height, name] of [[360,780,'small'], [390,844,'mobile'], [768,1024,'tablet'], [1440,900,'desktop']]) {
      const viewport = await open(width,height)
      await fullPage(viewport, name)
      await viewport.close()
    }
    const page = await open(1440,900)
    await page.getByRole('button', {name:'Flip card'}).evaluate(b => b.click())
    await page.screenshot({path:dir+'reverse.png', fullPage:true, animations:'disabled'})
    await page.getByRole('button', {name:'Flip card'}).evaluate(b => b.click())
    await page.setViewportSize({width:1200,height:630})
    const preview = await page.addStyleTag({content:`
      .entry, .pause, .collectible, .countdown, .letter, .signature, footer {display:none}
      .masthead {min-height:62px}
      .hero {padding: 21px 0; display:block}
      .announcement {text-align:center; max-width:566px; margin:auto}
      .panorama {height:344px}
    `})
    await page.screenshot({path:'public/preview.png'})
    await preview.evaluate(el => el.remove())
    await page.setViewportSize({width:1440,height:900})
    await unlock(page)
    await page.clock.runFor(2200)
    await page.waitForSelector('.stub')
    await page.locator('#guest-name').fill('Alex Example')
    await page.locator('#guest-email').fill('alex@example.org')
    await page.getByRole('radio',{name:'Count me in'}).evaluateAll(radios => radios.forEach(r => r.click()))
    await page.locator('#ceremony-count').fill('3')
    await page.locator('#dinner-count').fill('2')
    await page.locator('#dinner-companion').fill('Sam Example')
    async function captureReply(name) {
      await page.evaluate(() => document.activeElement?.blur())
      const clip = await page.locator('.rsvp').evaluate(el => {
        const box = el.getBoundingClientRect()
        return { x: box.left - 60, y: box.top + scrollY + 10, width: box.width + 120, height: box.height - 10 }
      })
      await page.screenshot({path:dir+name+'.png', fullPage:true, clip})
    }
    await captureReply('rsvp')
    await page.setViewportSize({width:390,height:844})
    await fullPage(page, 'invitation')
    await page.setViewportSize({width:1440,height:900})
    await page.getByRole('button',{name:'Save RSVP'}).evaluate(b => b.click())
    await page.clock.runFor(800)
    await page.waitForSelector('.confirmed')
    await captureReply('receipt')
  }
} finally {
  await browser.close()
  await server.close()
}
