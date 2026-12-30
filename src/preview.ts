// This module is loaded only by the Vite dev server. Persist fictional replies in this tab.
import type { Invitation, Occasion, RequestGuest } from './protocol'

const first: Occasion = {
  id: 'one', title: 'Demo dinner', seats: 2, date: '2031-09-05',
  start: '18:00', end: '20:00', status: 'Pending', count: 0, closed: false,
}
const second: Occasion = {
  id: 'two', title: 'Demo party', seats: 4, date: '2031-09-06',
  status: 'Pending', count: 0, closed: false,
}
const samples: Record<string, [string, Occasion[]]> = {
  'DEMO-BOTH': ['The Rivera Family', [first, second]],
  'DEMO-DINNER': ['Jordan', [{ ...first, seats: 1 }]],
  'DEMO-PARTY': ['The Park Family', [second]],
  'DEMO-CLOSED': ['The Patel Family', [{ ...first, closed: true, status: 'Yes', count: 2 }, second]],
}

export const demo: RequestGuest = async (credential, change) => {
  await new Promise(resolve => setTimeout(resolve, 180))
  const code = credential.trim().toUpperCase()
  if (!Object.hasOwn(samples, code)) return { ok: false, error: 'invalid' }
  const [household, events] = samples[code]
  const key = 'sample.' + code
  const current: Invitation = JSON.parse(sessionStorage.getItem(key) || 'null') ||
    { ok: true, revision: 0, hasNote: false, household, events }
  if (!change) return current
  if (change.revision !== current.revision) return { ok: false, error: 'stale' }
  const open = current.events.filter(event => !event.closed)
  if (change.answers.length !== open.length || !open.every(event => {
    const a = change.answers.find(item => item.id === event.id)
    return a && (a.status === 'Yes' ? Number.isInteger(a.count) && a.count > 0 && a.count <= event.seats : a.status === 'No' && a.count === 0)
  })) return { ok: false, error: 'validation' }
  const next: Invitation = {
    ...current, revision: current.revision + 1,
    hasNote: change.note === undefined ? current.hasNote : Boolean(change.note),
    events: current.events.map(event => ({ ...event, ...change.answers.find(a => a.id === event.id) })),
  }
  sessionStorage.setItem(key, JSON.stringify(next))
  return next
}
