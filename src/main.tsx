import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDown, ArrowRight, CalendarDays, Ticket } from 'lucide-react'
import { Card } from './Card'
import { formatDate } from './calendar'
import { endpoint, requestGuest } from './network'
import { Backup, Rsvp, focusQuestion } from './Rsvp'
import { useInvitation } from './useInvitation'
import './shared.css'
import './site.css'

function Masthead() {
  return <header className="masthead">
    <img width="56" height="46" src={import.meta.env.BASE_URL + 'favicon.svg'} alt="AO" />
    <span>Austin’s Graduation Weekend</span>
    <div className="edition" aria-label="Los Angeles, California">
      <i aria-hidden="true">★ ★ ★</i> Los Angeles, CA
    </div>
  </header>
}

const fragment = new URLSearchParams(location.hash.slice(1)).get('invite')?.slice(0, 97)

function App() {
  const session = useInvitation(requestGuest)
  const { invitation, run, busy, notice, unreadable, credential } = session
  const [code, setCode] = useState('')
  const typed = useRef(false)
  useEffect(() => {
    if (fragment) void run(fragment)
    const refresh = () => location.reload()
    window.addEventListener('hashchange', refresh)
    return () => window.removeEventListener('hashchange', refresh)
  }, [])
  useEffect(() => {
    if (invitation && typed.current) {
      typed.current = false
      focusQuestion()
    }
  }, [invitation])
  const backup = <Backup endpoint={endpoint} credential={credential} />
  const dates = [...new Set(invitation?.events.map(e => e.date).filter((d): d is string => !!d))]
  return <>
    <Masthead />
    <main>
      <section className="hero" aria-label="Graduation announcement">
        <div className="announcement">
          <div className="kicker">USC Viterbi School of Engineering <span>·</span> Class of 2027</div>
          <h1>Austin Oliver</h1>
          <p className="degree">Master of Science in Applied Data Science</p>
          <div className="stripe" aria-hidden="true" />
          <p className="letter">I’m graduating from USC! I’d love to celebrate with you. Hope you can make it!</p>
          <p className="signature">Fight On! <span>— Austin</span></p>
          {invitation ? <div className="invite-action">
            {dates.length > 0 && <div className="dates">
              <CalendarDays /><span>{dates.map(date => formatDate(date, { weekday: 'short', month: 'long', day: 'numeric' })).join('  ·  ')}</span>
            </div>}
            <button className="primary" onClick={focusQuestion}>
              {invitation.events.some(e => !e.closed && e.status === 'Pending') ? 'RSVP' : 'View RSVP'} <ArrowDown />
            </button>
          </div> : fragment && !typed.current && !notice ? <div role="status" className="entry">Opening your invitation…</div> : <div className="entry">
            <form onSubmit={e => {
              e.preventDefault()
              typed.current = true
              void run(code.trim())
            }}>
              <label htmlFor="invitation-code">Enter invitation code</label>
              <div className="entry-row">
                <div className="code-field">
                  <Ticket />
                  <input id="invitation-code" aria-describedby="hint" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                    placeholder="XXXX-XXXX-XXXX-XXXX" maxLength={96} required pattern=".*\S.*"
                    value={code} onChange={e => setCode(e.target.value)} readOnly={busy} />
                </div>
                <button className="primary" disabled={busy}>RSVP <ArrowRight /></button>
              </div>
            </form>
            <div role="status">{busy && 'Opening your invitation…'}</div>
            {notice && <div className="error" role="alert">{notice}</div>}
            {notice && !unreadable && !typed.current && fragment && <button className="retry" onClick={() => run(fragment)}>Try again</button>}
            {unreadable && <>
              <button className="retry" disabled={busy} onClick={() => run(credential)}>Try again</button>
              {backup}
            </>}
            <p id="hint">Can’t find your code? Text me and I’ll send it again. <span>— Austin</span></p>
          </div>}
        </div>
        <Card />
      </section>
      <span className="sr-only" aria-live="polite">{invitation && 'Your invitation is open. RSVP details follow the graduation card.'}</span>
      {invitation && <Rsvp key={session.version} session={session} invitation={invitation} backup={backup} />}
    </main>
    <footer>
      <span>A personal celebration with Austin</span>
      <span aria-hidden="true" className="footer-stars">★ ★ ★</span>
      <span>No USC ceremony or game admission</span>
    </footer>
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
