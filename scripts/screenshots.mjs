// Run locally on the fictional dev adapter. Never archive a private QR or invitation.
import { chromium } from '@playwright/test'
import { existsSync, mkdirSync } from 'node:fs'
import { createServer } from 'vite'

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {})
const server = await createServer({ server: { host: '127.0.0.1', port: 5196, strictPort: true } })
await server.listen()
const dir = 'docs/screenshots/'
mkdirSync(dir, { recursive: true })
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const root = 'http://127.0.0.1:5196/graduation-rsvp/'
  await page.route('https://**/*', route => route.abort())
  await page.goto(root)
  await page.waitForSelector('h1')
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height, name] of [[360,780,'small'], [390,844,'mobile'], [768,1024,'tablet'], [1440,900,'desktop']]) {
    await page.setViewportSize({width,height})
    await page.screenshot({path:dir + name + '.png', fullPage:true})
  }
  await page.getByRole('button', {name:'Flip card'}).click()
  await page.screenshot({path:dir+'reverse.png', fullPage:true})
  await page.getByRole('button', {name:'Flip card'}).click()
  await page.setViewportSize({width:1200,height:630})
  const preview = await page.addStyleTag({content:`
    .entry, .flip, footer {display:none}
    .masthead {min-height:82px}
    .hero {padding: 32px 0; min-height:548px}
    .collectible {width:78%}
    .announcement {padding-bottom:0}
  `})
  await page.screenshot({path:'public/preview.png'})
  await preview.evaluate(el => el.remove())
  await page.setViewportSize({width:1440,height:900})
  await page.goto(root+'#invite=DEMO-BOTH')
  await page.waitForSelector('.stub')
  await page.evaluate(() => document.fonts.ready)
  await page.getByRole('radio',{name:'Count me in'}).first().check()
  await page.getByRole('button',{name:'Add one guest'}).click()
  await page.getByRole('radio',{name:'Can’t make it'}).last().check()
  async function captureReply(name) {
    const clip = await page.locator('.rsvp').evaluate(el => {
      const box = el.getBoundingClientRect()
      return { x: box.left - 60, y: box.top + scrollY, width: box.width + 120, height: box.height }
    })
    await page.screenshot({path:dir+name+'.png', fullPage:true, clip})
  }
  await captureReply('rsvp')
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:dir+'invitation.png',fullPage:true})
  await page.setViewportSize({width:1440,height:900})
  await page.getByRole('button',{name:'Save RSVP'}).click()
  await page.waitForSelector('.confirmed')
  await captureReply('receipt')
} finally {
  await browser.close()
  await server.close()
}
