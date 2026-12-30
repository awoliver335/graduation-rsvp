import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { ArrowDown, ArrowRight, CheckCircle2, Ticket } from 'lucide-react'
import { Countdown } from './Countdown'
import { Rsvp } from './Rsvp'
import { useInvitation } from './useInvitation'
import { messages, type RequestGuest } from './protocol'

export interface AppProps {
  request: RequestGuest
  endpoint?: string
  Banner?: ComponentType<{ unlocked: boolean, checking: boolean }>
  children?: ReactNode
  preview?: {
    invalid?: string
    hint: ReactNode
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

function BackupLight({ unlocked, checking }: { unlocked: boolean, checking: boolean }) {
  return <div className="backup-light">
    <svg className="landscape" aria-hidden="true" viewBox="0 0 44 54"
      data-phase={unlocked ? 'settled' : checking ? 'checking' : 'idle'} data-lit={unlocked}>
      {unlocked && <>
        <path fill="#ffad1e" d="M12 34Q3 26 12 14L16 20Q24 10 21 1C32 5 30 19 34 16Q41 27 32 34Z"/>
        <path fill="#fff19a" d="M16 34Q11 28 18 23L19 27L24 13Q34 28 28 34Z"/>
      </>}
      <path fill="#ffdb70" d="M4 33H40L34 41H25V49H31V53H13V49H19V41H10Z"/>
    </svg>
    <span>USC Viterbi · Class of 2027</span>
  </div>
}

export function App({ endpoint, request, children, preview, Banner = BackupLight }: AppProps) {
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
      <Banner unlocked={unlocked} checking={busy && !unlocked}/>
      <section className="entry" aria-label="Invitation">
        <div role="status" className="sr-only">{unlocked ? 'Invitation unlocked.' : busy ? 'Checking your code…' : ''}</div>
        {unlocked ? <div className="entry-row unlocked">
          <strong><CheckCircle2/> Invitation unlocked.</strong>
          <button className="primary" ref={next} onClick={() => {
            const field = document.querySelector<HTMLElement>('#rsvp input:enabled, #rsvp textarea:enabled')
            const title = document.getElementById('reply-title')
            const target = field || title
            target?.focus({ preventScroll: true })
            title?.scrollIntoView({ block: 'start', behavior: 'instant' })
          }}>View RSVP <ArrowDown/></button>
        </div> : <>
          <form onSubmit={e => { e.preventDefault(); choose(code) }} autoComplete="off">
            <div className="entry-row">
              <label className="code-field">
                <Ticket aria-hidden="true"/>
                <span className="sr-only">Enter invitation code</span>
                <input ref={input} type="password" id="invitation-code" aria-describedby={notice ? 'hint code-error' : 'hint'}
                  aria-invalid={!!notice && notice === messages.invalid}
                  autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false}
                  placeholder="Enter invitation code" maxLength={96} required
                  value={code} onChange={e => setCode(e.target.value)} readOnly={busy}/>
              </label>
              <button className="primary" disabled={busy}>RSVP <ArrowRight/></button>
            </div>
          </form>
          <p id="hint">{busy ? 'Checking your code…' : preview?.hint ?? 'Can’t find your code? Text Austin for help.'}</p>
          {notice && <div id="code-error" className="error" role="alert">
            {notice === messages.invalid && preview?.invalid ? preview.invalid : notice}
          </div>}
          {unreadable && endpoint && credential === code && <Backup endpoint={endpoint}/>}
        </>}
      </section>
      <section className="hero" aria-label="Graduation announcement">
        <div className="announcement">
          <div className="kicker">USC Viterbi School of Engineering <span>·</span> Class of 2027</div>
          <h1>Austin Oliver</h1>
          <p className="degree">Master of Science in Applied Data Science</p>
        </div>
        {children}
        <div className="message">
          <Countdown/>
          <p className="letter">I’m graduating from USC! I’d love to celebrate with you. Hope you can make it!</p>
          <p className="signature">Fight On! <span>— Austin</span></p>
        </div>
      </section>
      {invitation ? preview?.controls(busy) : preview?.entry(choose, busy)}
      {invitation && <Rsvp session={session} invitation={invitation}/>}
    </main>
    <footer>
      <span>A personal celebration with Austin</span>
      <span aria-hidden="true" className="footer-stars">★ ★ ★</span>
      <span>No USC ceremony or game admission</span>
    </footer>
  </>
}
