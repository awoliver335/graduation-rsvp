import { useState } from 'react'
import type { AppProps } from './App'
import { PaperSunset } from './Coliseum'
import { isWebAppUrl } from './endpoint'
import { googleRequest } from './network'
import { demo, resetSamples, DEMO_CODES } from './preview'
import './demo.css'

// This entire module is loaded exclusively by the development server.
export function Demo({ configuredUrl }: { configuredUrl: string }) {
  const [endpoint, setEndpoint] = useState('')
  const [revision, setRevision] = useState(0)

  function restart(url = endpoint) {
    history.replaceState(null, '', location.pathname)
    setEndpoint(url)
    setRevision(v => v + 1)
    requestAnimationFrame(() => {
      document.getElementById('invitation-code')?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: 'instant' })
    })
  }
  if (import.meta.env.MODE === 'screenshots') return <PaperSunset request={demo}/>

  const tools: AppProps['preview'] = {
    invalid: endpoint ? undefined : 'Choose a sample below, or use Google Sheet mode for a code from your tracker.',
    hint: endpoint
      ? <>Saves write to your Sheet · <a href="#samples">Settings</a></>
      : <>Local demo · <a href="#samples">Try a sample invitation</a></>,
    entry: (choose, busy) => endpoint
      ? <div className="demo-tools" id="samples" tabIndex={-1}>
          <p><strong>Google Sheet mode</strong> Saves write to your Sheet. Check that Test mode is active.</p>
          <button disabled={busy} onClick={() => restart('')}>Back to demo</button>
        </div>
      : <div className="demo-tools" id="samples" tabIndex={-1}>
          <p><strong>Local demo</strong> Sample replies stay in this tab.</p>
          <div className="samples">
            {Object.entries(DEMO_CODES).map(([label, code]) => <button key={code} disabled={busy} title={code}
              onClick={() => {
                history.replaceState(null, '', location.pathname)
                window.scrollTo({ top: 0, behavior: 'instant' })
                choose(code)
              }}>{label} sample</button>)}
          </div>
          <GoogleMode configuredUrl={configuredUrl} busy={busy} connect={restart} />
        </div>,
    controls: busy => <aside aria-label="Preview controls" className="demo-switch">
      <span>{endpoint ? 'Google Sheet mode · Saves write to your Sheet' : 'Local demo · Replies stay in this tab'}</span>
      <button disabled={busy} onClick={() => restart()}>Switch invitation</button>
      {endpoint
        ? <button disabled={busy} onClick={() => restart('')}>Back to demo</button>
        : <button disabled={busy} onClick={() => { resetSamples(); restart() }}>Reset demo</button>}
    </aside>,
  }
  return <PaperSunset key={revision} endpoint={endpoint} request={endpoint ? googleRequest(endpoint) : demo} preview={tools}/>
}

function GoogleMode({ configuredUrl, busy, connect }: {
  configuredUrl: string, busy: boolean, connect: (url: string) => void
}) {
  const [url, setUrl] = useState(configuredUrl)
  const [invalid, setInvalid] = useState(false)
  return <details>
    <summary>Use Google Sheet codes</summary>
    <p>Paste your own Apps Script web app URL. Saving an RSVP in this mode updates your Sheet. Refresh to return to the demo.</p>
    <form onSubmit={e => {
      e.preventDefault()
      if (!isWebAppUrl(url.trim())) return setInvalid(true)
      connect(url.trim())
    }}>
      <label htmlFor="web-app">Apps Script web app URL</label>
      <input id="web-app" inputMode="url" autoComplete="off" spellCheck={false} required
        value={url} placeholder="https://script.google.com/…/exec"
        onChange={e => { setUrl(e.target.value); setInvalid(false) }} />
      {invalid && <p role="alert" className="error">Use a script.google.com web app URL ending in /exec.</p>}
      <button disabled={busy}>Use my Google Sheet</button>
    </form>
  </details>
}
