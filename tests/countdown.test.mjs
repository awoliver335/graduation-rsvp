import assert from 'node:assert/strict'
import { test } from 'node:test'
import { commencement, finish, countdown } from '../src/graduationTime.ts'

for (const zone of ['America/Los_Angeles', 'Asia/Tokyo']) {
  test('counts to the ceremony instant and ends on Pacific time in ' + zone, () => {
    const original = process.env.TZ
    try {
      process.env.TZ = zone
      const start = Date.parse('2027-05-14T23:30:00Z')
      const end = start + 2 * 60 * 60 * 1000
      assert.equal(commencement, start)
      assert.equal(finish, end)
      assert.deepEqual(countdown(start - 93784000), ['01','02','03','04'])
      assert.deepEqual(countdown(start - 1), ['00','00','00','01'])
      assert.equal(countdown(start), 'It’s graduation time! Fight On!')
      assert.equal(countdown(end - 1), 'It’s graduation time! Fight On!')
      assert.equal(countdown(end), 'Class of 2027 · Fight On!')
      assert.equal(countdown(end + 80000000), 'Class of 2027 · Fight On!')
    } finally {
      if (original === undefined) delete process.env.TZ
      else process.env.TZ = original
    }
  })
}
