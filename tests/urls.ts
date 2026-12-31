// Keep the test servers and the URLs used by Playwright on the same ports.
function localServer(port: number) {
  const host = '127.0.0.1'
  return {
    url: `http://${host}:${port}/graduation-rsvp/`,
    options: { host, port, strictPort: true },
  }
}

export const previewServer = localServer(4281)
export const demoServer = localServer(4282)

// Intercept the whole host so an unexpected request cannot reach Google.
export const scriptRoute = 'https://script.google.com/**'
export const testEndpoint = 'https://script.google.com/macros/s/test-deployment/exec'
