import assert from 'node:assert/strict'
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

test('QR decodes to the sole public destination and accepts no credential or URL input', () => {
  const svg = labelQR()
  assert.equal(labelQR.length, 0)
  assert.equal(labelQR('https://example.org/', { group: 'Friday' }), svg)
  assert.equal(scan(svg), 'https://awoliver335.github.io/graduation-rsvp/')
})

test('owner template is standalone and uses only the bound owner update and status methods', () => {
  assert.doesNotMatch(template, /<script\b[^>]*\bsrc=|<link\b|<iframe\b|fetch\(|XMLHttpRequest|#invite|localStorage|sessionStorage|\.log\(/)
  assert.equal(template.match(/<\?/g).length, 1)
  assert.ok(template.includes('<?= JSON.stringify(hostData) ?>'))
  assert.equal(template.match(/google\.script\.run/g).length, 1)
  assert.ok(template.includes('.hostUpdate(payload)'))
  assert.ok(template.includes('.hostStatus(payload)'))
})

test('the bound project has one top-level definition per name and no troubleshooting functions', () => {
  const source = readFileSync(new URL('../google-apps-script/Code.gs', import.meta.url), 'utf8')
  const names = Array.from(source.matchAll(/^(?:function|const|let|class|var) (\w+)/gm), m => m[1])
  assert.equal(names.length, new Set(names).size)
  assert.deepEqual(names.filter(n => !n.endsWith('_')).sort(),
    ['doPost', 'guestRequest', 'hostStatus', 'hostUpdate', 'onOpen'])
  assert.doesNotMatch(source, /testInvitation(?:Dialog|Server)/)
})
