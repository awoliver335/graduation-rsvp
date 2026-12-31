// Imported only by the Vite dev server. No names, contact details, codes or replies
// are persisted to browser storage. Reloading clears the simulated tracker.
import { limitFor, validEmail, validName, type Group, type Occasion, type RequestGuest } from './protocol'

export const DEMO_CODES = { Family: 'SAMPLE-A', Friend: 'SAMPLE-B' } as const

const party: Occasion = {
  id: 'party', title: 'Graduation Party', date: '2031-09-06', start: '16:00', end: '19:00',
  closed: false, venue: 'Example Terrace', address: '11 Sample Street, Example City',
  arrival: 'Look for our table on the terrace.', parking: 'Use the lot behind the terrace or the marked spaces along the street.',
  details: 'Join us for a toast and a group photo.',
}

// The sample code selects the local event list. Group is the existing protocol
// identifier used to keep replies and edits separate between invitations.
const fixtures: { code: string, group: Group, events: Occasion[] }[] = [
  {
    code: DEMO_CODES.Family, group: 'Friday',
    events: [
      {
        id: 'ceremony', title: 'Graduation Ceremony', date: '2031-09-05', start: '10:00', end: '12:00',
        closed: false, venue: 'Example Hall', address: '101 Sample Avenue, Example City',
        arrival: 'Use the main entrance for the ceremony.',
        parking: 'The campus garage is across from the hall. Allow time to walk to the entrance.',
        details: 'Please be seated before the procession begins.',
      },
      {
        id: 'dinner', title: 'Graduation Dinner', date: '2031-09-05', start: '18:00',
        closed: false, venue: 'Example Garden Room', address: '100 Sample Lane, Example City',
        parking: 'Valet and self-parking are available.', arrival: 'Ask the host for the graduation dinner.',
      },
      party,
    ],
  },
  { code: DEMO_CODES.Friend, group: 'Saturday', events: [party] },
]

function normalize(code: string) {
  const compact = code.replace(/[\s\u2010-\u2015-]+/g, '')
  return code.length <= 96 && /^[a-zA-Z0-9]{6,32}$/.test(compact) ? compact.toUpperCase() : ''
}

async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
}

// Only digests and versions are needed to model duplicate handling and safe edits.
const records = new Map<string, { revision: number, requestId: string, key: string, fingerprint: string }>()

export function resetSamples() {
  records.clear()
}

export const demo: RequestGuest = async (code, change) => {
  await new Promise(resolve => setTimeout(resolve, 280))
  const compact = normalize(code)
  const fixture = fixtures.find(sample => normalize(sample.code) === compact)
  if (!fixture) return { ok: false, error: 'invalid' }
  const { group, events } = fixture
  const result = { ok: true, group, events, mode: 'Test', revision: 0 } as const
  if (!change) return result
  const email = change.email.trim().toLowerCase()
  const [id, otherId, key, fingerprint] = await Promise.all([
    digest(group + '|' + email), digest((group === 'Friday' ? 'Saturday' : 'Friday') + '|' + email),
    digest(change.editKey), digest(JSON.stringify(change)),
  ])
  const previous = records.get(id)
  if (previous && previous.key !== key) return { ok: false, error: 'contact' }
  const other = records.get(otherId)
  if (group === 'Saturday' && other && !previous) return { ok: false, error: 'contact' }
  const partyUnchanged = group === 'Friday' && !!other
  const editable = partyUnchanged && !change.answers.some(a => a.id === 'party')
    ? events.filter(e => e.id !== 'party') : events
  if (change.mode !== 'Test' || change.group !== group || !validName(change.name)
    || !validEmail(change.email) || change.note.length > 500 || change.answers.length !== editable.length
    || !editable.every(event => {
      const a = change.answers.find(item => item.id === event.id)
      if (!a) return false
      if (a.status === 'No') return a.count === 0 && !a.companion
      return a.status === 'Yes' && Number.isSafeInteger(a.count) && a.count > 0 && a.count <= limitFor(event)
        && (event.id !== 'ceremony' && a.count === 2 ? validName(a.companion) : !a.companion)
    })) return { ok: false, error: 'validation' }

  const { requestId, revision } = change
  const receipt = { ...result, saved: true, requestId, ...(partyUnchanged && { partyUnchanged: true as const }) } as const
  if (previous?.requestId === requestId) {
    if (previous.fingerprint !== fingerprint) return { ok: false, error: 'stale' }
    return { ...receipt, revision: previous.revision }
  }
  if ((previous?.revision ?? 0) !== revision) return { ok: false, error: 'stale' }
  records.set(id, { key, fingerprint, requestId, revision: revision + 1 })
  return { ...receipt, revision: revision + 1 }
}
