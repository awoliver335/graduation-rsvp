import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, CalendarDays, Check, Download, ExternalLink, LockKeyhole, MapPin, Minus, Plus, X } from 'lucide-react'
import { calendar, formatDate, formatTime } from './calendar'
import { limitFor, validEmail, validName, type Answer, type Choice, type EventId, type Invitation, type Occasion } from './protocol'
import type { Session } from './useInvitation'

interface Draft {
  status?: Choice
  count: string
  companion: string
}
type Drafts = Partial<Record<EventId, Draft>>
const empty: Draft = { count: '', companion: '' }

function needsCompanion(event: Occasion, answer: Draft) {
  return event.id !== 'ceremony' && answer.status === 'Yes' && Number(answer.count) === 2
}

function countProblem(event: Occasion, answer: Draft) {
  if (answer.status !== 'Yes') return ''
  const count = Number(answer.count)
  const max = limitFor(event)
  if (max === 0) return 'This event is full. Please contact Austin.'
  if (!/^\d+$/.test(answer.count) || !Number.isSafeInteger(count) || count < 1) return 'Enter a whole number of at least 1.'
  if (count > max) return max === 1 ? 'Only 1 person can attend on this reply.' : 'Choose a count of ' + max + ' or fewer.'
  return ''
}

function Details({ event, receipt }: { event: Occasion, receipt: boolean }) {
  const { date, start, end } = event
  return <>
    <div className="date-block">
      {date ? <time dateTime={date}>
        <span>{formatDate(date, { weekday: 'long' })}</span>
        <b>{formatDate(date, { month: 'short', day: 'numeric' })}</b>
        <span>{date.slice(0, 4)}</span>
      </time> : <span>Date to come</span>}
    </div>
    <div className="event-info">
      <h3>{event.title}</h3>
      <p className="event-time">{start ? formatTime(start) + (end ? ' – ' + formatTime(end) : '') + ' PT' : 'Time to come'}</p>
      {event.venue && <p className="venue">{event.venue}</p>}
      {event.address && <a href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(event.address)}
        target="_blank" rel="noreferrer"><MapPin />{event.address}</a>}
      {!event.venue && !event.address && <p>Location to come</p>}
      {!receipt && <>
        {event.arrival && <p>{event.arrival}</p>}
        {event.directions && <p><strong>Directions</strong> {event.directions}</p>}
        {event.parking && <p><strong>Parking</strong> {event.parking}</p>}
        {event.access && <p><strong>Accessibility</strong> {event.access}</p>}
        {event.cutoff && !event.closed && <p className="deadline">RSVP by {event.cutoff}</p>}
      </>}
      {event.id === 'ceremony' && <>
        <p className="ceremony-note">This helps Austin plan and doesn’t reserve a USC seat.</p>
        <a href="https://viterbigrad.usc.edu/masters-commencement-ceremonies/" target="_blank" rel="noreferrer">
          USC Viterbi guest information <ExternalLink />
        </a>
      </>}
    </div>
  </>
}

function Result({ event, answer }: { event: Occasion, answer?: Draft }) {
  const attending = answer?.status === 'Yes'
  const links = attending ? calendar({ ...event, status: 'Yes' }) : null
  return <>
    {attending && <strong className="confirmed"><Check />Confirmed · {Number(answer.count)} attending</strong>}
    {answer?.status === 'No' && <strong>Can’t make it · 0 attending</strong>}
    {event.closed && <p className="closed">
      <strong>RSVP closed</strong>
      {answer ? 'Your saved answer stays the same.' : 'No answer on this form.'}
    </p>}
    {links && <div className="calendar">
      <a href={links.google} target="_blank" rel="noreferrer"><CalendarDays />Google Calendar</a>
      <a download="graduation.ics" href={'data:text/calendar;charset=utf-8,' + encodeURIComponent(links.ics)}>
        <Download />Download .ics
      </a>
    </div>}
  </>
}

function ErrorText({ id, message }: { id: string, message?: string }) {
  return message ? <span id={id} className="field-error">{message}</span> : null
}

function PersonField({ id, label, value, onChange, error, hint, readOnly = false, autoComplete = 'off' }: {
  id: string, label: string, value: string, onChange: (value: string) => void,
  error?: string, hint?: string, readOnly?: boolean, autoComplete?: string
}) {
  const email = autoComplete === 'email'
  return <div className="person-field">
    <label htmlFor={id}>{label}</label>
    <input type={email ? 'email' : 'text'} id={id} value={value} required={!readOnly} readOnly={readOnly}
      autoComplete={autoComplete} autoCapitalize={email ? 'off' : 'words'} maxLength={email ? 254 : 120}
      spellCheck={false} aria-invalid={Boolean(error)}
      aria-describedby={error ? id + '-error' : hint ? id + '-hint' : undefined}
      onChange={readOnly ? undefined : e => onChange(e.target.value)} />
    {hint && <small id={id + '-hint'}>{hint}</small>}
    <ErrorText id={id + '-error'} message={error} />
  </div>
}

function AnswerControls({ event, answer, attempted, update }: {
  event: Occasion, answer: Draft, attempted: boolean, update: (value: Draft) => void
}) {
  const { id } = event
  const { status, count, companion } = answer
  const max = limitFor(event)
  const unavailable = max === 0 && status === 'Yes'
  const missing = attempted && !status
  const descriptions = [missing && id + '-required', max === 0 && id + '-full'].filter(Boolean)
  const problem = countProblem(event, answer)
  const number = Number(count)
  const setNumber = (value: string) =>
    update({ ...answer, count: value, companion: Number(value) === 2 ? companion : '' })

  return <>
    <fieldset className="attendance">
      <legend><span className="sr-only">{event.title} · </span>Can you make it?</legend>
      <div className="choices">
        {(['Yes', 'No'] as const).map(choice =>
          <label key={choice}>
            <input type="radio" name={id} value={choice} required checked={status === choice && !unavailable}
              disabled={choice === 'Yes' && max === 0}
              aria-invalid={missing || unavailable}
              aria-describedby={descriptions.join(' ') || undefined}
              onChange={() => update({ status: choice, count: choice === 'Yes' ? '1' : '0', companion: '' })} />
            <span>{choice === 'Yes' ? <Check /> : <X />}{choice === 'Yes' ? 'Count me in' : 'Can’t make it'}</span>
          </label>)}
      </div>
      {missing && <ErrorText id={id + '-required'} message="Please choose an answer." />}
    </fieldset>
    {max === 0 && <p id={id + '-full'} className="field-error">This event is full. Please contact Austin.</p>}
    {status === 'Yes' && max > 0 && <>
      <div className="guests">
        <label htmlFor={id + '-count'}>How many people, including you?</label>
        <div className="stepper">
          <button type="button" aria-label="Remove one guest" disabled={!number || number <= 1}
            onClick={() => setNumber(String(Math.max(1, Math.min(max, Math.floor(number) - 1))))}><Minus /></button>
          <input id={id + '-count'} type="number" inputMode="numeric" required min="1" step="1"
            max={Number.isFinite(max) ? max : undefined} value={count} autoComplete="off"
            onChange={e => setNumber(e.target.value)} aria-invalid={Boolean(problem)}
            aria-describedby={problem ? id + '-count-error' : Number.isFinite(max) ? id + '-limit' : undefined} />
          <button type="button" aria-label="Add one guest" disabled={number >= max || number >= Number.MAX_SAFE_INTEGER}
            onClick={() => setNumber(String(Math.max(1, Math.floor(number) + 1)))}><Plus /></button>
        </div>
        {Number.isFinite(max) && <small id={id + '-limit'}>{max === 1 ? 'Just you' : id === 'ceremony' ? 'Up to ' + max + ' people' : 'You and up to one companion'}</small>}
        <ErrorText id={id + '-count-error'} message={problem} />
      </div>
      {needsCompanion(event, answer) && !problem &&
        <PersonField id={id + '-companion'} label="Companion’s full name" value={companion}
          error={attempted && !validName(companion) ? 'Enter your companion’s full name.' : undefined}
          onChange={name => update({ ...answer, companion: name })} />}
    </>}
  </>
}

export function Rsvp({ session, invitation }: { session: Session, invitation: Invitation }) {
  const { busy, notice, uncertain, save, reset } = session
  const { events, revision, mode } = invitation
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [answers, setAnswers] = useState<Drafts>({})
  const [confirmed, setConfirmed] = useState<Drafts>({})
  const [attempted, setAttempted] = useState(false)
  const [receipt, setReceipt] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const open = events.filter(event => !event.closed)
  const editing = !receipt && open.length > 0
  const accepted = events.some(event => confirmed[event.id]?.status === 'Yes')

  useEffect(() => {
    // Do not scroll the torch away on initial unlock.
    if (revision > 0) {
      heading.current?.focus({ preventScroll: true })
      heading.current?.scrollIntoView({ block: 'start' })
    }
  }, [revision, receipt])

  const valid = validName(name) && validEmail(email) && open.every(event => {
    const draft = answers[event.id]
    return draft?.status && !countProblem(event, draft)
      && (!needsCompanion(event, draft) || validName(draft.companion))
  })

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!editing || busy) return
    if (!uncertain && !valid) {
      setAttempted(true)
      requestAnimationFrame(() => {
        form.current?.querySelector<HTMLElement>('[aria-invalid=true]:enabled')?.focus()
      })
      return
    }
    const choices = open.map((event): Answer => {
      const draft = answers[event.id]!
      return {
        id: event.id, status: draft.status!, count: draft.status === 'No' ? 0 : Number(draft.count),
        companion: needsCompanion(event, draft) ? draft.companion.trim() : '',
      }
    })
    const saved = await save(uncertain ? undefined : {
      name: name.trim(), email: email.trim().toLowerCase(), note: note.trim(), answers: choices,
    })
    if (saved) {
      setConfirmed({ ...confirmed, ...Object.fromEntries(open.map(event => [event.id, answers[event.id]])) })
      setReceipt(true)
      setAttempted(false)
    }
  }

  return <section className="rsvp" id="rsvp" aria-labelledby="reply-title">
    <div className="reply-header">
      <h2 className="rsvp-heading" id="reply-title" ref={heading} tabIndex={-1}>
        {receipt ? 'RSVP saved' : revision && editing ? 'Edit my RSVP' : 'Your RSVP'}
      </h2>
      {mode === 'Test' && <span className="test-mode">Test mode · Use fictional details</span>}
    </div>
    {receipt && <p className="thanks">{accepted ? 'See you there! Fight On!' : 'Thanks for letting me know. You’ll be missed!'}</p>}
    <form onSubmit={submit} ref={form} noValidate>
      {editing && <fieldset className="respondent" disabled={busy || uncertain}>
        <legend className="sr-only">Your details</legend>
        <PersonField id="guest-name" label="Full name" autoComplete="name" value={name} onChange={setName}
          error={attempted && !validName(name) ? 'Enter your full name.' : undefined} />
        <PersonField id="guest-email" label="Email address" autoComplete="email" value={email} readOnly={revision > 0}
          hint={revision > 0 ? 'Contact Austin to change your email address.' : undefined}
          onChange={setEmail} error={attempted && !validEmail(email) ? 'Enter a valid email address.' : undefined} />
        <p className="count-children">Include yourself and any children in each count.</p>
      </fieldset>}
      {events.map(event =>
        <article key={event.id} className="stub" aria-label={event.title}>
          <Details event={event} receipt={receipt} />
          <div className="response">
            {event.closed || !editing ? <Result event={event} answer={confirmed[event.id]} /> :
              <fieldset disabled={busy || uncertain}>
                <legend className="sr-only">{event.title} response</legend>
                <AnswerControls event={event} answer={answers[event.id] || empty} attempted={attempted}
                  update={value => setAnswers({ ...answers, [event.id]: value })} />
              </fieldset>}
          </div>
        </article>)}
      {editing && <>
        <label className="note">Dietary or accessibility needs <small>(optional)</small>
          <textarea rows={2} maxLength={500} autoComplete="off" disabled={busy || uncertain}
            value={note} onChange={e => setNote(e.target.value)} />
        </label>
        <p className="privacy"><LockKeyhole /><span>Austin receives your contact details, attendance and note in a private planning sheet.</span></p>
      </>}
      {!editing && <p className="privacy"><LockKeyhole /><span>
        {receipt && open.length > 0 ? 'You can edit here until you leave this page or enter another code. ' : ''}
        Need to change a reply? Contact Austin.
      </span></p>}
      <div role="status">{busy && 'Saving your RSVP…'}</div>
      {attempted && !valid && editing && !notice && <p role="alert" className="error">Please check the highlighted fields.</p>}
      {notice && <p id="save-error" role="alert" className="error">
        {open.length ? notice : 'The RSVP window has closed. Contact Austin for changes.'}
      </p>}
      <div className="reply-actions">
        {editing && <button type="submit" className="primary" disabled={busy} aria-describedby={notice ? 'save-error' : undefined}>
          {uncertain ? 'Retry same RSVP' : 'Save RSVP'} <ArrowRight />
        </button>}
        {receipt && open.length > 0 && <button type="button" className="primary" onClick={() => setReceipt(false)}>Edit my RSVP</button>}
        {!uncertain && <button type="button" className="reset" disabled={busy} onClick={reset}>Enter another code</button>}
      </div>
      {editing && <p className="contact">Need to change a reply? Contact Austin.</p>}
    </form>
  </section>
}
