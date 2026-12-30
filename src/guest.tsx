import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Rsvp } from './Rsvp'
import { readResponse, requestBody, type Reply, type RequestGuest } from './protocol'
import { useInvitation } from './useInvitation'

interface Runner {
  withSuccessHandler(fn: (reply: Reply) => void): Runner
  withFailureHandler(fn: () => void): Runner
  guestRequest(fields: ReturnType<typeof requestBody>): void
}
declare const google: { script: { run: Runner } }

const request: RequestGuest = (key, change) => new Promise<Reply>((resolve, reject) => {
  const timer = setTimeout(reject, 30000)
  google.script.run
    .withSuccessHandler(result => { clearTimeout(timer); resolve(result) })
    .withFailureHandler(() => { clearTimeout(timer); reject() })
    .guestRequest(requestBody(key, change))
}).then(readResponse)

const root = document.getElementById('guest')!
const key = root.dataset.key || ''
root.removeAttribute('data-key')

function Guest() {
  const session = useInvitation(request)
  useEffect(() => { void session.run(key) }, [])
  return session.invitation
    ? <Rsvp key={session.version} session={session} invitation={session.invitation} />
    : <div className="loading">
      <p role="status">{session.busy ? 'Checking your invitation…' : session.notice}</p>
      {!session.busy && <button className="primary" onClick={() => session.run(key)}>Try again</button>}
    </div>
}

createRoot(root).render(<Guest />)
