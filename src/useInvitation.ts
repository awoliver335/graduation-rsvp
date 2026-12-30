import { useRef, useState } from 'react'
import { messages, type Invitation, type RequestGuest, type Submission } from './protocol'

export function useInvitation(request: RequestGuest) {
  const [invitation, setInvitation] = useState<Invitation>()
  const [credential, setCredential] = useState('')
  const [notice, setNotice] = useState('')
  const [unreadable, setUnreadable] = useState(false)
  const [needsCheck, setNeedsCheck] = useState(false)
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)
  const running = useRef(false)

  async function run(key: string, submission?: Submission) {
    if (running.current) return
    running.current = true
    setBusy(true)
    setCredential(key)
    setNotice('')
    setUnreadable(false)
    try {
      const reply = await request(key, submission)
      if (!reply.ok) {
        setNotice(messages[reply.error])
        if (reply.error === 'invalid') setInvitation(undefined)
        if (reply.error === 'invalid') setNeedsCheck(false)
        else if (submission) setNeedsCheck(true)
        return
      }
      setInvitation(reply)
      setNeedsCheck(false)
      if (invitation && reply.revision === invitation.revision && !submission) {
        setNotice(reply.events.every(e => e.closed)
          ? 'The RSVP window has closed. Your changes weren’t saved.'
          : 'Your changes haven’t been saved. Check your answers and try again.')
      } else {
        setVersion(v => v + 1)
      }
    } catch {
      setUnreadable(true)
      setNeedsCheck(Boolean(invitation))
      setNotice(invitation
        ? 'We couldn’t confirm your reply. Check the saved RSVP before trying again.'
        : 'We couldn’t read your invitation. Please try again.')
    } finally {
      setBusy(false)
      running.current = false
    }
  }
  return { invitation, credential, notice, unreadable, needsCheck, busy, version, run }
}

export type Session = ReturnType<typeof useInvitation>
