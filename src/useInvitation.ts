import { useEffect, useRef, useState } from 'react'
import { messages, type Failure, type Invitation, type RequestGuest, type ResponseData, type Submission } from './protocol'

function editCredential() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

type Operation = { action: 'lookup', code: string } | { action: 'save' }

export function useInvitation(request: RequestGuest) {
  const [invitation, setInvitation] = useState<Invitation>()
  const [credential, setCredential] = useState('')
  const [notice, setNotice] = useState('')
  const [unreadable, setUnreadable] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [busy, setBusy] = useState(false)
  const active = useRef<Operation | null>(null)
  // Both the edit capability and the immutable retry body live only for this form.
  const editKey = useRef('')
  const pending = useRef<Submission | null>(null)

  // Google callbacks cannot be cancelled. Only the current operation may
  // change the form, including when it clears the busy state.
  function begin(operation: Operation) {
    active.current = operation
    setBusy(true)
    setNotice('')
    setUnreadable(false)
  }

  function finish(operation: Operation) {
    if (active.current !== operation) return
    active.current = null
    setBusy(false)
  }

  function invalidate() {
    active.current = null
    pending.current = null
    editKey.current = ''
  }
  useEffect(() => invalidate, [])

  function reset() {
    invalidate()
    setBusy(false)
    setInvitation(undefined)
    setNotice('')
    setCredential('')
    setUncertain(false)
    setUnreadable(false)
  }

  async function lookup(code: string) {
    const compact = code.replace(/[\s\u2010-\u2015-]/g, '').toUpperCase()
    if (invitation || active.current?.action === 'save' || active.current?.code === compact) return
    const operation: Operation = { action: 'lookup', code: compact }
    begin(operation)
    setCredential(code)
    try {
      if (!compact || code.length > 96) {
        setNotice(messages.invalid)
        return
      }
      const reply = await request(code)
      if (active.current !== operation) return
      if (!reply.ok) {
        setNotice(messages[reply.error])
        return
      }
      if (reply.saved || reply.revision !== 0) throw new Error('Unexpected lookup result')
      setInvitation(reply)
    } catch {
      if (active.current !== operation) return
      setUnreadable(true)
      setNotice('We couldn’t read your invitation. Please try again.')
    } finally {
      finish(operation)
    }
  }

  function rejected(reply: Failure) {
    setNotice(messages[reply.error])
    setUncertain(reply.error === 'uncertain')
    if (reply.eventId && ['capacity', 'closed'].includes(reply.error)) {
      setInvitation(current => current && ({
        ...current, events: current.events.map(event => {
          if (event.id !== reply.eventId) return event
          return reply.error === 'closed' ? { ...event, closed: true } : { ...event, remaining: reply.remaining ?? 0 }
        }),
      }))
    }
  }

  // Retry an uncertain write only with the exact original ID, revision, key and answers.
  async function save(form?: ResponseData) {
    if (active.current || !invitation) return false
    if (!pending.current) {
      if (!form) return false
      const { mode, group, revision } = invitation
      try {
        editKey.current ||= editCredential()
        pending.current = { ...form, mode, group, revision, requestId: crypto.randomUUID(), editKey: editKey.current }
      } catch {
        setNotice('This browser can’t save securely. Please open the original site in a current browser or contact Austin.')
        return false
      }
    }
    const submitted = pending.current
    const operation: Operation = { action: 'save' }
    begin(operation)
    try {
      const reply = await request(credential, submitted)
      if (active.current !== operation) return false
      if (!reply.ok) {
        if (reply.error === 'uncertain' || (uncertain && ['busy', 'unavailable', 'limited'].includes(reply.error))) {
          rejected({ ok: false, error: 'uncertain' })
        } else {
          pending.current = null
          rejected(reply)
        }
        return false
      }
      if (!reply.saved || reply.requestId !== submitted.requestId || reply.revision !== submitted.revision + 1
        || reply.mode !== submitted.mode || reply.group !== submitted.group) throw new Error('Unconfirmed write')
      pending.current = null
      setInvitation(reply)
      setUncertain(false)
      return reply
    } catch {
      if (active.current === operation) rejected({ ok: false, error: 'uncertain' })
      return false
    } finally {
      finish(operation)
    }
  }

  return { invitation, credential, notice, busy, unreadable, uncertain, lookup, save, reset }
}

export type Session = ReturnType<typeof useInvitation>
