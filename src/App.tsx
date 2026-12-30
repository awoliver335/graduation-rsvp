import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowRight, CheckCircle2, Ticket } from 'lucide-react'
import { Coliseum } from './Coliseum'
import { Countdown } from './Countdown'
import { Rsvp } from './Rsvp'
import { useInvitation } from './useInvitation'
import { messages, type RequestGuest } from './protocol'

export interface AppProps {
  request: RequestGuest
  endpoint?: string
  children?: ReactNode
  preview?: {
    invalid?: string
    entry: (choose: (code: string) => void, busy: boolean) => ReactNode
    controls: (busy: boolean) => ReactNode
  }
}

function Backup({ endpoint }: { endpoint: string }) {
  return <form className="backup" method="post" action={endpoint} target="_self">
    <p>If this keeps happening, open the form on Google and enter your code again.</p>
    <input type="hidden" name="action" value="open"/>
    <button className="primary">Continue to RSVP <ArrowRight/></button>
  </form>
}

export function App({ endpoint, request, children, preview }: AppProps) {
  const session = useInvitation(request)
  const { invitation, busy, notice, unreadable, credential } = session
  const [code, setCode] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const opened = useRef(false)
  const unlocked = !!invitation
  useEffect(() => {
    if (unlocked) {
      setCode('')
      next.current?.focus({ preventScroll: true })
      // After keyboard entry from a scrolled page, bring the flame back into
      // view when both it and the next action will fit.
      const stage = document.querySelector('.panorama')?.getBoundingClientRect()
      if (stage && stage.top < 0 && stage.height + 82 <= innerHeight) {
        window.scrollBy({ top: stage.top, behavior: 'instant' })
      }
    } else if (opened.current) {
      input.current?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
    opened.current = unlocked
  }, [unlocked])

  function choose(value: string) {
    setCode(value)
    void session.lookup(value)
  }

  return <>
    <header className="masthead">
      <i className="monogram" aria-hidden="true"/>
      <span>Austin’s Graduation Weekend</span>
      <div className="edition"><i aria-hidden="true">★ ★ ★</i> Los Angeles, CA</div>
    </header>
    <main>
      <Coliseum unlocked={unlocked} checking={busy && !unlocked}/>
      <section className="entry" aria-label="Invitation">
        <div role="status" className="sr-only">{unlocked ? 'Invitation unlocked.' : busy ? 'Checking your code…' : ''}</div>
        {unlocked ? <div className="entry-row unlocked">
          <strong><CheckCircle2/> Invitation unlocked.</strong>
          <button className="primary" ref={next} onClick={() => {
            const title = document.getElementById('reply-title')
            title?.focus({ preventScroll: true })
            title?.scrollIntoView({ block: 'start' })
          }}>View RSVP <ArrowDown/></button>
        </div> : <>
          <form onSubmit={e => { e.preventDefault(); choose(code) }} autoComplete="off">
            <div className="entry-row">
              <label className="code-field">
                <Ticket aria-hidden="true"/>
                <span className="sr-only">Enter invitation code</span>
                <input ref={input} type="password" id="invitation-code" aria-describedby="hint"
                  autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false}
                  placeholder="Enter invitation code" maxLength={96} required
                  value={code} onChange={e => setCode(e.target.value)} readOnly={busy}/>
              </label>
              <button className="primary" disabled={busy}>RSVP <ArrowRight/></button>
            </div>
          </form>
          <p id="hint">{busy ? 'Checking your code…' : 'Can’t find your code? Text Austin for help.'}</p>
          {notice && <div className="error" role="alert">
            {notice === messages.invalid && preview?.invalid ? preview.invalid : notice}
          </div>}
          {unreadable && endpoint && credential === code && <Backup endpoint={endpoint}/>}
          {preview?.entry(choose, busy)}
        </>}
      </section>
      {invitation && preview?.controls(busy)}
      {invitation && <Rsvp session={session} invitation={invitation}/>}
      <section className="hero" aria-label="Graduation announcement">
        <div className="announcement">
          <div className="kicker">USC Viterbi School of Engineering <span>·</span> Class of 2027</div>
          <h1>Austin Oliver</h1>
          <p className="degree">Master of Science in Applied Data Science</p>
          <Countdown/>
          <p className="letter">I’m graduating from USC! I’d love to celebrate with you. Hope you can make it!</p>
          <p className="signature">Fight On! <span>— Austin</span></p>
        </div>
        {children}
      </section>
    </main>
    <footer>
      <span>A personal celebration with Austin</span>
      <span aria-hidden="true" className="footer-stars">★ ★ ★</span>
      <span>No USC ceremony or game admission</span>
    </footer>
  </>
}
