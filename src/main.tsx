import { createRoot } from 'react-dom/client'
import { PaperSunset } from './Coliseum'
import { googleRequest } from './network'
import './shared.css'

declare const __ENDPOINT__: string

function clearLegacyLink() {
  if (location.hash || location.search) history.replaceState(null, '', location.pathname)
}
clearLegacyLink()
window.addEventListener('hashchange', clearLegacyLink)

const root = createRoot(document.getElementById('root')!)
if (import.meta.env.DEV) {
  void import('./Demo').then(({ Demo }) => root.render(<Demo configuredUrl={__ENDPOINT__}/>))
} else {
  root.render(<PaperSunset endpoint={__ENDPOINT__} request={googleRequest(__ENDPOINT__)}/>)
}
