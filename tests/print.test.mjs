import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import jsQR from 'jsqr'

const template = readFileSync(new URL('../google-apps-script/Print.html', import.meta.url), 'utf8')
const code = Array.from(
  template.matchAll(/<script id="qr-(?:encoder|label)">([\s\S]*?)<\/script>/g),
  match => match[1],
).join('\n')
const { labelQR } = runInNewContext(code + '\n({ labelQR })')

// Rasterize the actual module paths and quiet zone in the printed SVG.
function scan(svg) {
  const size = Number(svg.match(/viewBox="0 0 (\d+) \d+"/)[1])
  const scale = 6
  const pixels = size * scale
  const data = new Uint8ClampedArray(pixels * pixels * 4).fill(255)
  for (const [, x, y] of svg.matchAll(/M(\d+),(\d+)l1,0 0,1 -1,0 0,-1z/g)) {
    assert.ok(x >= 4 && y >= 4 && x < size - 4 && y < size - 4)
    for (let dy = 0; dy < scale; dy++) {
      for (let dx = 0; dx < scale; dx++) {
        const i = ((y * scale + dy) * pixels + x * scale + dx) * 4
        data.fill(0, i, i + 3)
      }
    }
  }
  return jsQR(data, pixels, pixels)?.data
}

test('each QR decodes to its exact personal or generic destination, with no guest fields', () => {
  for (const baseUrl of [
    'https://awoliver335.github.io/graduation-rsvp/',
    'https://example.org/' + 'a'.repeat(139) + '/',
  ]) {
    const household = { token: randomBytes(32).toString('base64url') }
    const personal = scan(labelQR(baseUrl, household, false))
    assert.ok(personal === baseUrl + '#invite=' + household.token)
    assert.equal(scan(labelQR(baseUrl, household, true)), baseUrl)
  }
})

test('the host template is standalone and never sends print data to a server', () => {
  assert.doesNotMatch(template, /<script\b[^>]*\bsrc=|<link\b|<iframe\b|fetch\(|google\.script\.run|XMLHttpRequest/)
  assert.equal(template.match(/<\?/g).length, 1)
  assert.ok(template.includes('<?= JSON.stringify(printData) ?>'))
})
