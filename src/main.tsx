import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Card } from './Card'
import { googleRequest } from './network'
import './shared.css'
import './card.css'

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
  root.render(<App endpoint={__ENDPOINT__} request={googleRequest(__ENDPOINT__)}><Card/></App>)
}
