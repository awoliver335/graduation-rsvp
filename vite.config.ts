import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const url = loadEnv(mode, process.cwd()).VITE_APPS_SCRIPT_URL || ''
  if (url && !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url)) {
    throw new Error('VITE_APPS_SCRIPT_URL must be a production Apps Script /exec URL.')
  }
  return {
    base: '/graduation-rsvp/',
    define: { __ENDPOINT__: JSON.stringify(url) },
    build: { sourcemap: false },
  }
})
