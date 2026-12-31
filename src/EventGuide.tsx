import { useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, ChevronRight, Images, MapPin, X } from 'lucide-react'
import { formatDate, formatTime } from './calendar'
import { guideLink, type Occasion } from './protocol'

export function eventTime({ start, end }: Occasion) {
  return start ? formatTime(start) + (end ? ' – ' + formatTime(end) : '') + ' PT' : 'Time to come'
}

export function mapUrl(address: string) {
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address)
}

function VenuePhoto({ event }: { event: Occasion }) {
  const src = guideLink(event.photoUrl)
  const [failed, setFailed] = useState(false)
  if (!src || failed) return null
  return <figure>
    <img src={src} alt={event.venue || event.title + ' venue'} referrerPolicy="no-referrer"
      onError={() => setFailed(true)} />
    {event.photoCredit && <figcaption>{event.photoCredit}</figcaption>}
  </figure>
}

function Note({ title, text }: { title: string, text?: string }) {
  if (!text?.trim()) return null
  return <section className="guide-note"><h3>{title}</h3><p>{text}</p></section>
}

export function EventGuide({ event }: { event: Occasion }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [opened, setOpened] = useState(false)
  const { date, id, address, venue } = event
  const gallery = guideLink(event.galleryUrl)
  const info = guideLink(event.infoUrl)
  const usc = 'https://viterbigrad.usc.edu/masters-commencement-ceremonies/'

  return <>
    <button type="button" className="view-details" ref={trigger} aria-haspopup="dialog"
      aria-label={'View details for ' + event.title} onClick={() => {
        setOpened(true)
        dialog.current?.showModal()
        dialog.current?.scrollTo(0, 0)
      }}>
      View details <ChevronRight />
    </button>
    <dialog className="guide" ref={dialog} aria-labelledby={id + '-guide-title'}
      onClose={() => {
        setOpened(false)
        trigger.current?.focus({ preventScroll: true })
      }}>
      <div className="guide-nav">
        <button type="button" onClick={() => dialog.current?.close()}><ArrowLeft />Back to RSVP</button>
        <button type="button" aria-label="Close details" onClick={() => dialog.current?.close()}><X /></button>
      </div>
      <div className="guide-title">
        <h2 id={id + '-guide-title'}>{event.title}</h2>
        <p>{date ? formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' }) : 'Date to come'}
          {' · '}{eventTime(event)}</p>
      </div>
      {opened && <VenuePhoto event={event} key={event.photoUrl} />}
      <div className="guide-body">
        <div className="guide-place">
          <h3>{venue || (address ? 'Location' : 'Location to come')}</h3>
          {address && <p>{address}</p>}
          <div className="guide-actions">
            {address && <a href={mapUrl(address)} target="_blank" rel="noreferrer"><MapPin />Get directions</a>}
            {gallery && <a href={gallery} target="_blank" rel="noreferrer"><Images />View venue photos</a>}
          </div>
        </div>
        <Note title="When you arrive" text={event.arrival} />
        <Note title="Directions" text={event.directions} />
        <Note title="Parking" text={event.parking} />
        <Note title="What to know" text={event.details} />
        <Note title="Accessibility" text={event.access} />
        {id === 'ceremony' && <a href={usc} target="_blank" rel="noreferrer">
          USC Viterbi guest information <ArrowUpRight />
        </a>}
        {info && !(id === 'ceremony' && info === usc) && <a href={info} target="_blank" rel="noreferrer">
          More information <ArrowUpRight />
        </a>}
      </div>
    </dialog>
  </>
}
