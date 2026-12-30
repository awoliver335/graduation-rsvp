import type { Choice, Occasion } from './protocol'

const zone = 'America/Los_Angeles'
const pacific = new Intl.DateTimeFormat('en-US', {
  timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

// Convert LA wall time independent of browser timezone. Skip nonexistent DST times.
function instant(date: string, time: string) {
  const target = Date.parse(date + 'T' + time + ':00Z')
  if (!Number.isFinite(target) || new Date(target).toISOString().slice(0, 16) !== date + 'T' + time) return NaN
  let guess = target
  for (let iteration = 0; iteration < 3; iteration++) {
    const parts = Object.fromEntries(pacific.formatToParts(guess).map(p => [p.type, p.value]))
    const rendered = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute)
    if (rendered === target) return guess
    guess += target - rendered
  }
  return NaN
}

function utc(value: number) {
  return new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

export const formatDate = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(date + 'T12:00Z').toLocaleDateString('en-US', { ...options, timeZone: zone })

export function formatTime(time: string) {
  const [hour, minute] = time.split(':')
  return (+hour % 12 || 12) + (minute === '00' ? '' : ':' + minute) + (+hour < 12 ? ' AM' : ' PM')
}

function escapeField(text: string) {
  return text.replace(/([\\;,])/g, '\\$1').replace(/\r\n?|\n/g, '\\n')
}

// RFC 5545 lines are limited in UTF-8 octets, including the continuation space.
function fold(line: string) {
  let result = ''
  let length = 0
  const encoder = new TextEncoder()
  for (const char of line) {
    const size = encoder.encode(char).length
    if (length + size > 75) {
      result += '\r\n '
      length = 1
    }
    result += char
    length += size
  }
  return result
}

export function calendar(event: Occasion & { status: Choice }) {
  if (event.status !== 'Yes' || !event.date || !event.start || !event.end) return null
  const start = instant(event.date, event.start)
  const end = instant(event.date, event.end)
  if (!(end > start)) return null
  const location = [event.venue, event.address].filter(Boolean).join(', ')
  const params = new URLSearchParams({
    action: 'TEMPLATE', text: event.title, dates: utc(start) + '/' + utc(end), ctz: zone,
  })
  if (location) params.set('location', location)
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Austin Oliver//Graduation//EN',
    'BEGIN:VEVENT', 'UID:' + encodeURIComponent(event.id) + '-' + event.date + '@awoliver335.github.io',
    'DTSTAMP:' + utc(Date.now()), 'DTSTART:' + utc(start), 'DTEND:' + utc(end),
    'SUMMARY:' + escapeField(event.title), ...(location ? ['LOCATION:' + escapeField(location)] : []),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n')
  return { google: 'https://calendar.google.com/calendar/render?' + params, ics }
}
