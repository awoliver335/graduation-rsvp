export type Choice = 'Yes' | 'No'
export interface Occasion {
  id: string
  title: string
  seats: number
  closed: boolean
  status: Choice | 'Pending'
  count: number
  date?: string
  start?: string
  end?: string
  venue?: string
  address?: string
  directions?: string
  parking?: string
  access?: string
  cutoff?: string
}
export interface Invitation {
  ok: true
  household: string
  revision: number
  hasNote: boolean
  events: Occasion[]
}
export interface Submission {
  revision: number
  requestId: string
  answers: {id: string, status: Choice, count: number}[]
  note?: string
}
export type Reply = Invitation | {
  ok: false
  error: 'invalid' | 'limited' | 'stale' | 'validation' | 'busy' | 'unavailable'
}
export type RequestGuest = (credential: string, change?: Submission) => Promise<Reply>

export function requestBody(credential: string, change?: Submission) {
  return change
    ? { action: 'save', credential, payload: JSON.stringify(change) }
    : { action: 'lookup', credential }
}

export function readResponse(data: Reply) {
  if (data?.ok === false && data.error) return data
  if (data?.ok && typeof data.household === 'string' && Number.isInteger(data.revision)
    && Array.isArray(data.events) && data.events.length > 0) return data
  throw new Error('Unreadable response')
}

export const messages = {
  invalid: 'That code didn’t work. Check your invitation or ask Austin for a new code.',
  limited: 'Too many tries. Please wait a few minutes and try again.',
  stale: 'Your invitation changed. Check the latest reply before editing again.',
  validation: 'Please check your answers and guest counts. Your invitation may have changed.',
  busy: 'The guest list is busy. Give it a moment and try again.',
  unavailable: 'The guest list is temporarily unavailable. Please try again soon.',
}
