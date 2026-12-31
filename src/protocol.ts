export type Group = 'Friday' | 'Saturday'
export type EventId = 'ceremony' | 'dinner' | 'party'
export type Choice = 'Yes' | 'No'

export interface Occasion {
  id: EventId
  title: string
  closed: boolean
  date?: string
  start?: string
  end?: string
  venue?: string
  address?: string
  directions?: string
  parking?: string
  access?: string
  arrival?: string
  details?: string
  infoUrl?: string
  galleryUrl?: string
  photoUrl?: string
  photoCredit?: string
  cutoff?: string
  limit?: number
  remaining?: number
}

export interface Invitation {
  ok: true
  group: Group
  mode: 'Test' | 'Live'
  revision: number
  events: Occasion[]
  saved?: true
  requestId?: string
  partyUnchanged?: true
}

export interface Answer {
  id: EventId
  status: Choice
  count: number
  companion: string
}

export interface ResponseData {
  name: string
  email: string
  note: string
  answers: Answer[]
}

export interface Submission extends ResponseData {
  mode: Invitation['mode']
  group: Group
  revision: number
  requestId: string
  editKey: string
}

export const messages = {
  invalid: 'That code didn’t work. Please check your invitation or contact Austin.',
  limited: 'Too many tries. Please wait a few minutes and try again.',
  validation: 'Please check your details and guest counts before trying again.',
  contact: 'We couldn’t confirm this RSVP. Please contact Austin for help.',
  stale: 'We couldn’t update this reply. Please contact Austin for help.',
  busy: 'The guest list is busy. Give it a moment and try again.',
  unavailable: 'The guest list is temporarily unavailable. Please try again soon.',
  capacity: 'The space available has changed. Check your count or contact Austin.',
  closed: 'An RSVP window has closed. Check the remaining choices before saving.',
  uncertain: 'We couldn’t confirm the save. Retry the same reply here or contact Austin to check it.',
}

export interface Failure {
  ok: false
  error: keyof typeof messages
  eventId?: EventId
  remaining?: number
}

export type Reply = Invitation | Failure
export type RequestGuest = (credential: string, change?: Submission) => Promise<Reply>

export function requestBody(credential: string, change?: Submission) {
  return change
    ? { action: 'save', credential, payload: JSON.stringify(change) }
    : { action: 'lookup', credential }
}

export const validName = (s: string) => s.trim().length >= 2 && s.trim().length <= 120 && !/[\u0000-\u001f\u007f]/.test(s)
export const validEmail = (s: string) => s.trim().length <= 254 && !/[\u0000-\u001f\u007f]/.test(s)
  && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim())
export const limitFor = (event: Occasion) => Math.min(
  event.id === 'ceremony' ? event.limit ?? Infinity : 2,
  event.remaining ?? Infinity,
)

const eventIds: EventId[] = ['ceremony', 'dinner', 'party']
const details = ['venue', 'address', 'directions', 'parking', 'access', 'arrival', 'cutoff', 'details', 'photoCredit'] as const
const links = ['infoUrl', 'galleryUrl', 'photoUrl'] as const

// A broken external link shouldn't keep anyone from responding. Only render
// absolute HTTPS links without credentials, including in the Google backup UI.
export function guideLink(value?: string) {
  if (!value || !/^https:\/\//i.test(value)) return
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch { /* Ignore malformed optional links. */ }
}
const whole = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

function validEvent(value: unknown): value is Occasion {
  if (!isObject(value) || !eventIds.includes(value.id as EventId)
    || typeof value.title !== 'string' || !value.title.trim() || typeof value.closed !== 'boolean') return false
  if (!Object.keys(value).every(key => ['id', 'title', 'closed', 'date', 'start', 'end', 'limit', 'remaining', ...details, ...links].includes(key))) return false
  if (value.date !== undefined) {
    if (typeof value.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) return false
    const date = new Date(value.date + 'T12:00Z')
    if (isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value.date) return false
  }
  return [...details, ...links].every(key => value[key] === undefined || typeof value[key] === 'string')
    && [value.start, value.end].every(t => t === undefined ||
      (typeof t === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)))
    && (value.remaining === undefined || whole(value.remaining))
    && (value.limit === undefined || (whole(value.limit) && value.limit > 0))
}

// An HTML sign-in page, legacy payload or malformed "ok" must never unlock the form.
export function readResponse(data: unknown): Reply {
  if (isObject(data)) {
    if (data.ok === false && typeof data.error === 'string' && Object.hasOwn(messages, data.error)
      && Object.keys(data).every(k => ['ok', 'error', 'eventId', 'remaining'].includes(k))
      && (data.eventId === undefined || eventIds.includes(data.eventId as EventId))
      && (data.remaining === undefined || whole(data.remaining))) return data as unknown as Failure
    if (data.ok === true && (data.mode === 'Test' || data.mode === 'Live')
      && (data.group === 'Friday' || data.group === 'Saturday')
      && Array.isArray(data.events) && data.events.every(validEvent) && whole(data.revision)
      && Object.keys(data).every(k => ['ok', 'mode', 'group', 'events', 'revision', 'saved', 'requestId', 'partyUnchanged'].includes(k))) {
      const ids = data.events.map(event => event.id).sort().join(',')
      // The site can be released before the organizer upgrades the bound tracker.
      const family = data.group === 'Friday' && ids === 'ceremony,dinner,party'
      const allowed = family || (data.group === 'Friday' ? ids === 'ceremony,dinner' : ids === 'party')
      const acknowledged = data.saved === true && typeof data.requestId === 'string'
        && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.requestId)
      const fresh = data.saved === undefined && data.requestId === undefined
      const validSkip = data.partyUnchanged === undefined || (family && acknowledged && data.partyUnchanged === true)
      if (allowed && validSkip && (data.revision === 0 ? fresh : acknowledged)) return data as unknown as Invitation
    }
  }
  throw new Error('Unreadable response')
}
