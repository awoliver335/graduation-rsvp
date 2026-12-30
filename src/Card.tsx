import { useState } from 'react'
import { FlagTriangleRight, GraduationCap, RefreshCw } from 'lucide-react'

// To use a portrait, add it to public/ and change these two fields.
const artwork = {
  file: 'coliseum.svg',
  description: 'A graduation cap above the Coliseum’s arches at sunset, framed by Los Angeles palms.',
}
const scoutingReport = [
  ['Draft class', '2027'],
  ['Specialty', 'Applied Data Science'],
  ['Off the clock', 'Fantasy football, golf & collecting cards'],
]

const path = import.meta.env.BASE_URL

export function Card() {
  const [flipped, setFlipped] = useState(false)
  return <div className="collectible">
    <div className="tilt">
      <div className={'card' + (flipped ? ' is-flipped' : '')} id="collectible">
        <div className="face front" aria-hidden={flipped}>
          <div className="field">
            <img className="scene" src={path + artwork.file} alt={artwork.description} />
            <div className="serial">No. 027</div>
            <div className="banner">
              <div className="player">Austin Oliver</div>
              <div className="card-year">Class of 2027</div>
            </div>
            <div className="crest"><img src={path + 'favicon.svg'} alt="AO" /></div>
          </div>
        </div>
        <div className="face reverse" aria-hidden={!flipped}>
          <div className="report">
            <span>★ &nbsp; Austin Oliver &nbsp; ★</span>
            <h2>Scouting report</h2>
            <dl>
              {scoutingReport.map(([label, detail]) =>
                <div key={label}><dt>{label}</dt><dd>{detail}</dd></div>
              )}
            </dl>
            <div className="route" aria-hidden="true">
              <FlagTriangleRight />
              <svg viewBox="0 0 200 52" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M1 43C92 41 109 3 80 5S64 74 197 6" strokeDasharray="4 5"/>
                <path d="M185 5L198 5L192 16"/>
              </svg>
              <GraduationCap />
            </div>
          </div>
        </div>
      </div>
    </div>
    <span role="status" className="sr-only">{flipped ? 'Scouting report shown. ' + scoutingReport.map(line => line.join(' · ')).join('. ') : ''}</span>
    {scoutingReport.length > 0 &&
      <button className="flip" aria-pressed={flipped} aria-controls="collectible" onClick={() => setFlipped(!flipped)}>
        <RefreshCw /> Flip card
      </button>}
  </div>
}
