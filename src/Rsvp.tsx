import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, CalendarDays, Check, Download, MapPin, Minus, Plus, LockKeyhole, X } from 'lucide-react'
import { calendar, formatDate, formatTime } from './calendar'
import type { Choice, Invitation, Occasion, Submission } from './protocol'
import type { Session } from './useInvitation'

type Answer = { status: Choice | 'Pending', count: number }
type Answers = Record<string, Answer>

export function focusQuestion() {
  const field = document.querySelector<HTMLElement>('.unanswered input:enabled')
    ?? document.querySelector<HTMLElement>('.rsvp:has(.choices) .reply-actions button:enabled')
    ?? document.querySelector<HTMLElement>('.rsvp-heading')
  if (!field) return
  field.focus({ preventScroll: true })
  const target = field.closest('.stub') || field
  target.scrollIntoView({ block: 'center' })
}

export function Backup({ endpoint, credential }: { endpoint: string, credential: string }) {
  return <form method="post" action={endpoint} target="_self" className="backup">
    <p>The backup form opens on Google’s script domain. It checks your latest RSVP first. Unsaved changes won’t carry over.</p>
    <input type="hidden" name="action" value="open" />
    <input type="hidden" name="credential" value={credential} />
    <button className="primary">Continue to RSVP <ArrowRight /></button>
  </form>
}

function CalendarLinks({ event }: { event: Occasion }) {
  const links = calendar(event)
  if (!links) return null
  return <div className="calendar">
    <a href={links.google} target="_blank" rel="noreferrer"><CalendarDays /> Google Calendar</a>
    <a download="graduation.ics" href={'data:text/calendar;charset=utf-8,' + encodeURIComponent(links.ics)}><Download /> Download .ics</a>
  </div>
}

function Details({ event }: { event: Occasion }) {
  return <>
    <div className="date-block">
      {event.date ? <time dateTime={event.date}>
        <span>{formatDate(event.date, { weekday: 'long' })}</span>
        <b>{formatDate(event.date, { month: 'short', day: 'numeric' })}</b>
        <span>{event.date.slice(0, 4)}</span>
      </time> : <span>Date to come</span>}
    </div>
    <div className="event-info">
      <h3>{event.title}</h3>
      <p>{event.start ? formatTime(event.start) + (event.end ? ' – ' + formatTime(event.end) : '') + ' PT' : 'Time to come'}</p>
      {event.venue && <p>{event.venue}</p>}
      {event.address && <a href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(event.address)} target="_blank" rel="noreferrer"><MapPin />{event.address}</a>}
      {!event.venue && !event.address && <p>Location to come</p>}
      {event.directions && <p><strong>Directions</strong> {event.directions}</p>}
      {event.parking && <p><strong>Parking</strong> {event.parking}</p>}
      {event.access && <p><strong>Accessibility</strong> {event.access}</p>}
      {event.cutoff && <p className="deadline">RSVP by {event.cutoff}</p>}
    </div>
  </>
}

function AnswerControls({ event, answer, update }: {
  event: Occasion, answer: Answer, update: (a: Answer) => void
}) {
  const { status, count } = answer
  return <>
    <fieldset className={status === 'Pending' ? 'unanswered' : ''}>
      <legend><span className="sr-only">{event.title} · </span>Can you make it?</legend>
      <div className="choices">
        {(['Yes', 'No'] as const).map(option =>
          <label key={option}>
            <input type="radio" name={event.id} value={option}
              required checked={status === option}
              onChange={() => update({ status: option, count: option === 'Yes' ? 1 : 0 })} />
            <span>{option === 'Yes' ? <Check /> : <X />}
              {option === 'Yes' ? 'Count me in' : 'Can’t make it'}</span>
          </label>
        )}
      </div>
    </fieldset>
    {status === 'Yes' && event.seats > 1 && <div className="guests">
      <div>How many, including you?<small>Up to {event.seats} people</small></div>
      <div className="stepper">
        <button type="button" aria-label="Remove one guest" disabled={count <= 1} onClick={() => update({ status, count: count - 1 })}><Minus /></button>
        <output aria-label="Number attending">{count}</output>
        <button type="button" aria-label="Add one guest" disabled={count >= event.seats} onClick={() => update({ status, count: count + 1 })}><Plus /></button>
      </div>
    </div>}
  </>
}

function Result({ event }: { event: Occasion }) {
  return <>
    {event.status === 'Yes' ? <strong className="confirmed"><Check /> Confirmed · {event.count} attending</strong>
      : event.status === 'No' ? <strong>Can’t make it · 0 attending</strong>
      : <strong>No reply · 0 attending</strong>}
    {event.closed && <p>RSVP closed</p>}
    <CalendarLinks event={event} />
  </>
}

type NoteMode = 'keep' | 'replace' | 'clear'

function Note({ existing, mode, setMode, value, change }: {
  existing: boolean, mode: NoteMode, setMode: (value: NoteMode) => void,
  value: string, change: (value: string) => void
}) {
  return <div className="note">
    {existing && <>
      <p>Your saved note is private. Keep it, replace it, or clear it.</p>
      <select aria-label="Saved note" value={mode} onChange={e => setMode(e.target.value as NoteMode)}>
        <option value="keep">Keep saved note</option>
        <option value="replace">Replace saved note</option>
        <option value="clear">Clear saved note</option>
      </select>
    </>}
    {(!existing || mode === 'replace') && <label>Dietary or access needs <small>{existing ? '(new note)' : '(optional)'}</small>
      <textarea rows={2} maxLength={500} autoComplete="off" value={value}
        required={existing} onChange={e => change(e.target.value)} />
    </label>}
  </div>
}

export function Rsvp({ session, invitation, backup }: {
  session: Session, invitation: Invitation, backup?: ReactNode
}) {
  const { run, credential, busy, notice, needsCheck, unreadable } = session
  const { events, household, revision, hasNote } = invitation
  const [editing, setEdit] = useState(events.some(e => !e.closed && e.status === 'Pending'))
  const [answers, setAnswers] = useState<Answers>(() => Object.fromEntries(events.map(e =>
    [e.id, { status: e.status, count: e.count }])))
  const [noteMode, setNoteMode] = useState<NoteMode>('keep')
  const [note, setNote] = useState('')
  const [validation, setValidation] = useState(false)
  const last = useRef<Submission | null>(null)
  const open = events.filter(e => !e.closed)
  const edit = editing && open.length > 0
  const accepted = events.some(e => e.status === 'Yes')
  const declined = events.every(e => e.status === 'No')
  const receipt = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (!edit && session.version > 1) {
      receipt.current?.focus({ preventScroll: true })
      receipt.current?.scrollIntoView({ block: 'start' })
    }
  }, [edit, session.version])

  function submit() {
    if (busy || needsCheck) return
    const choices = open.map(({ id }) => ({ id, ...answers[id] }))
    if (choices.some(a => a.status === 'Pending')) {
      setValidation(true)
      return focusQuestion()
    }
    const next: Submission = { answers: choices as Submission['answers'], revision, requestId: '' }
    if (noteMode === 'clear') next.note = ''
    else if ((!hasNote || noteMode === 'replace') && note.trim()) next.note = note.trim()
    const prior = last.current
    next.requestId = prior && JSON.stringify(prior.answers) === JSON.stringify(next.answers) && prior.note === next.note
      ? prior.requestId : crypto.randomUUID()
    last.current = next
    void run(credential, next)
  }

  return <section className="rsvp" aria-labelledby="reply-title">
    <h2 className="rsvp-heading" id="reply-title" ref={receipt} tabIndex={-1}>
      {edit ? 'Your RSVP' : accepted ? 'See you there! Fight On!' : declined ? 'Thanks for letting me know. You’ll be missed!' : 'Your invitation'}
    </h2>
    <p className="welcome">Hi, {household}!</p>
    <div aria-busy={busy}>
      {events.map(event => <article className="stub" key={event.id} aria-label={event.title}>
        <Details event={event} />
        <div className="response">
          {event.closed || !edit ? <Result event={event} /> :
            <fieldset disabled={busy || needsCheck}>
              <AnswerControls event={event} answer={answers[event.id]}
                update={answer => { setValidation(false); setAnswers({ ...answers, [event.id]: answer }) }} />
            </fieldset>}
        </div>
      </article>)}
      {edit && <fieldset disabled={busy || needsCheck}>
        <Note existing={hasNote} mode={noteMode} setMode={setNoteMode} value={note} change={setNote} />
      </fieldset>}
      <p className="privacy"><LockKeyhole /> <span>Austin saves replies and notes in a private planning sheet. Anyone with your link can view and change your RSVP. Saved notes stay private.</span></p>
    </div>
    <div role="status">{busy ? (needsCheck ? 'Checking your RSVP…' : 'Saving your RSVP…') : ''}</div>
    {validation && <p role="alert" className="error">Please choose whether you can make it.</p>}
    {notice && <p role="alert" className="error">{notice}</p>}
    <div className="reply-actions">
      {needsCheck ? <button className="primary" disabled={busy} onClick={() => run(credential)}>Check saved RSVP</button>
        : edit ? <button className="primary" disabled={busy || (noteMode === 'replace' && !note.trim())}
          onClick={submit}>Save RSVP <ArrowRight /></button>
        : open.length > 0 && <button className="primary" onClick={() => {
          setEdit(true)
          requestAnimationFrame(() => {
            const first = document.querySelector<HTMLInputElement>('.response input:checked')
            if (first) first.focus()
            else focusQuestion()
          })
        }}>Edit RSVP</button>}
    </div>
    {unreadable && backup}
  </section>
}
