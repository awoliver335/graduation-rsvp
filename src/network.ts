import { readResponse, requestBody, type RequestGuest } from './protocol.ts'

export const googleRequest = (endpoint: string): RequestGuest => async (credential, change) => {
  if (!endpoint) return { ok: false, error: 'unavailable' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20000)
  try {
    const fields = requestBody(credential, change)
    const body = new URLSearchParams({ action: fields.action, credential })
    if (fields.payload) body.set('payload', fields.payload)
    const response = await fetch(endpoint, {
      body, method: 'POST', credentials: 'omit', redirect: 'follow',
      referrerPolicy: 'no-referrer', signal: controller.signal,
    })
    if (!response.ok) throw new Error('Request failed')
    return readResponse(await response.json())
  } finally {
    clearTimeout(timer)
  }
}
