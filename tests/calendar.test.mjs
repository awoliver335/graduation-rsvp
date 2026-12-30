import assert from 'node:assert/strict'
import test from 'node:test'
import { calendar, formatDate, formatTime } from '../src/calendar.ts'

const accepted = {
  id: 'ceremony', title: 'Test gathering', status: 'Yes', count: 1,
  date: '2030-06-02', start: '18:30', end: '20:00', closed: false,
}

test('only accepted events with a confirmed date and positive time range can be added', () => {
  for (const patch of [
    { status: 'No', count: 0 }, { status: undefined }, { id: 'dinner', end: undefined },
    { date: undefined }, { start: '' }, { end: undefined },
    { end: accepted.start }, { end: '18:00' },
    { date: '2030-02-30' }, { start: 'invalid' }, { end: '24:00' },
  ]) {
    assert.equal(calendar({ ...accepted, ...patch }), null)
  }
  const result = calendar({ ...accepted, closed: true })
  assert.ok(result)
  assert.equal(new URL(result.google).searchParams.has('location'), false)
  assert.doesNotMatch(result.ics, /LOCATION:/)
})

test('Google and iCalendar use the same UTC instants for LA winter, summer and DST transitions', () => {
  for (const [date, start, end, from, to] of [
    ['2030-01-10', '00:00', '12:15', '20300110T080000Z', '20300110T201500Z'],
    ['2030-06-02', '18:30', '20:00', '20300603T013000Z', '20300603T030000Z'],
    ['2030-03-10', '01:30', '03:30', '20300310T093000Z', '20300310T103000Z'],
    ['2030-11-03', '00:30', '02:30', '20301103T073000Z', '20301103T103000Z'],
  ]) {
    const { google, ics } = calendar({ ...accepted, date, start, end })
    assert.equal(new URL(google).searchParams.get('dates'), from + '/' + to)
    assert.ok(ics.includes('\r\nDTSTART:' + from + '\r\nDTEND:' + to + '\r\n'))
  }
  for (const [start, end] of [['01:00', '02:30'], ['02:30', '03:30']]) {
    assert.equal(calendar({ ...accepted, date: '2030-03-10', start, end }), null)
  }
})

test('calendar exports exclude guest data and preserve Google Calendar URL parameters', () => {
  const event = {
    ...accepted, title: 'Café + Tea & Games? #1', venue: 'Hall A', address: 'A & B, Test City',
    credential: 'private-code', editKey: 'private-key', email: 'private-email', note: 'private-note',
    name: 'private-name', companion: 'private-companion',
    parking: 'private-parking', directions: 'private-directions', access: 'private-access',
  }
  const { google, ics } = calendar(event)
  const url = new URL(google)
  assert.equal(url.origin + url.pathname, 'https://calendar.google.com/calendar/render')
  assert.equal(url.hash, '')
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    action: 'TEMPLATE', text: event.title, dates: '20300603T013000Z/20300603T030000Z',
    ctz: 'America/Los_Angeles', location: event.venue + ', ' + event.address,
  })
  assert.doesNotMatch(google + ics, /private-|ATTENDEE:|ORGANIZER:/i)
  assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/)
  assert.match(ics, /\r\nDTSTAMP:\d{8}T\d{6}Z\r\n/)
  assert.match(ics, /\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n$/)
  const uid = text => text.split('\r\n').find(line => line.startsWith('UID:'))
  assert.ok(uid(ics))
  assert.equal(uid(ics), uid(calendar(accepted).ics))
  assert.notEqual(uid(ics), uid(calendar({ ...accepted, id: 'other' }).ics))
})

test('iCalendar escapes text and folds at 75 UTF-8 octets without splitting characters', () => {
  const longText = '🎓祝賀é'.repeat(30)
  const { ics } = calendar({
    ...accepted, title: longText + '\\one;two,three\r\nBEGIN:VALARM',
    venue: 'A,B;C', address: 'D\\E\nF\rG',
  })
  const lines = ics.split('\r\n')
  assert.ok(lines.some(line => line.startsWith(' ')))
  assert.ok(lines.every(line => Buffer.byteLength(line) <= 75 && !/[\r\n]/.test(line)))
  const unfolded = Buffer.from(ics).toString().replaceAll('\r\n ', '').split('\r\n')
  assert.ok(unfolded.includes('SUMMARY:' + longText + '\\\\one\\;two\\,three\\nBEGIN:VALARM'))
  assert.ok(unfolded.includes('LOCATION:A\\,B\\;C\\, D\\\\E\\nF\\nG'))
  assert.equal(unfolded.includes('BEGIN:VALARM'), false)
})

test('guest labels use the intended Pacific day and unambiguous 12-hour times', () => {
  assert.equal(formatDate('2030-06-02', { weekday: 'long' }), 'Sunday')
  assert.deepEqual(['00:00', '09:05', '12:00', '23:45'].map(formatTime),
    ['12 AM', '9:05 AM', '12 PM', '11:45 PM'])
})
