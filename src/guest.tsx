import { createRoot } from 'react-dom/client'
import { App } from './App'
import { readResponse, requestBody, type Reply, type RequestGuest } from './protocol'

interface Runner {
  withSuccessHandler(fn: (reply: Reply) => void): Runner
  withFailureHandler(fn: () => void): Runner
  guestRequest(fields: ReturnType<typeof requestBody>): void
}
declare const google: { script: { run: Runner } }

const request: RequestGuest = (key, change) => new Promise<Reply>((resolve, reject) => {
  const timer = setTimeout(reject, 30000)
  google.script.run
    .withSuccessHandler(result => { clearTimeout(timer); resolve(result) })
    .withFailureHandler(() => { clearTimeout(timer); reject() })
    .guestRequest(requestBody(key, change))
}).then(readResponse)

const root = document.getElementById('guest')!
createRoot(root).render(<App request={request}/>)
