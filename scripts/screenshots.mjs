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
    await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())]))
    await page.clock.runFor(100)
    await page.evaluate(() => document.getAnimations().filter(a => a.effect.getTiming().iterations === 1).forEach(a => a.finish()))
    await page.screenshot()
    return page
  }
  async function unlock(page) {
    // Use the dev module's local fixture and the actual input. Never put a code in a URL.
    const sample = await page.evaluate(async () => (await import('./src/preview.ts')).DEMO_CODES.Friday)
    await page.getByLabel('Enter invitation code').fill(sample)
    await page.keyboard.press('Enter')
  }

  const desktop = [1440,1093]
  const phone = [390,844]
  const shots = [...[desktop, phone].entries()]
  const button = (page, name) => page.getByRole('button',{name,exact:true})
  const linkToForm = page => button(page,'View RSVP').evaluate(b => b.click())
  const goTop = page => page.evaluate(() => {
    document.activeElement?.blur()
    window.scrollTo({top:0,behavior:'instant'})
  })

  async function record(width, height, suffix) {
    const page = await open(width,height)
    mkdirSync('docs/previews', {recursive:true})
    const encoder = spawn(process.env.FFMPEG_PATH || 'ffmpeg', [
      '-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate','25','-vcodec','png','-i','-',
      // The approved desktop viewport has an odd height. Pad one ivory row for 4:2:0.
      '-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2:0:0:color=0xfff8e9',
      '-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','16','-movflags','+faststart','docs/previews/torch'+suffix+'.mp4',
    ], {stdio:['pipe','inherit','inherit'], windowsHide:true})
    const done = once(encoder,'close')
    const phases = new Set()
    try {
      // Record the actual app at 25 fps, including a guest choosing View RSVP.
      for (let frame=0; frame<108; frame++) {
        if (frame === 14) await unlock(page)
        if (frame === 80) await linkToForm(page)
        await page.clock.runFor(40)
        if (frame === 20) await page.locator('#rsvp').waitFor({state:'attached'})
        phases.add(await page.locator('.landscape').getAttribute('data-phase'))
        if (frame === 80 && !await page.locator('#guest-name').evaluate(el => el.matches(':focus')))
          throw new Error('The first field should be focused')
        const png = await page.screenshot()
        if (!encoder.stdin.write(png)) await once(encoder.stdin,'drain')
      }
    } finally { encoder.stdin.end() }
    if ((await done)[0] !== 0 || [...phases].join() !== 'idle,checking,salute,ignition,settled')
      throw new Error('Incomplete Paper Sunset recording')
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
    await page.evaluate(() => document.getAnimations().forEach(a => a.finish()))
    await page.getByLabel('Enter invitation code').fill('incorrect')
    await page.keyboard.press('Enter')
    await page.clock.runFor(320)
    await page.getByRole('alert').waitFor()
    await goTop(page)
    await shot('invalid')
    await unlock(page)
    await page.clock.runFor(325)
    await page.locator('#rsvp').waitFor({state:'attached'})
    await page.clock.runFor(400)
    await shot('salute')
    await page.clock.runFor(1200)
    await page.waitForSelector('[data-phase=settled]')
    await goTop(page)
    await shot('lit')
    await linkToForm(page)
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
    for (const [index,size] of shots) await record(...size, index ? '-mobile' : '')
  } else {
    for (const [index,size] of shots) await cases(...size,index ? '-mobile' : '')
    for (const [width,height,name] of [[360,780,'small'],[768,1024,'tablet']]) {
      const page = await open(width,height)
      await page.screenshot({path:dir+name+'.png',fullPage:true})
      await page.close()
    }
    const social = await open(1200,630)
    await social.addStyleTag({content:`
      .entry, .flip, footer, .countdown, .letter {display:none}
      .hero {width:1040px; padding:30px 0 0; grid-template-columns:57% 40%}
      .keepsakes {padding:0}
      .rider {margin-bottom:0}
      .signature {margin-top:22px}
      .panorama {--height:224px}
    `})
    await social.screenshot({path:'public/preview.png'})
  }
} finally {
  await browser.close()
  await server.close()
}
