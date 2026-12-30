import { defineConfig, loadEnv } from 'vite'
import { isWebAppUrl } from './src/endpoint.ts'

export default defineConfig(({ mode }) => {
  const url = loadEnv(mode, process.cwd()).VITE_APPS_SCRIPT_URL || ''
  if (url && !isWebAppUrl(url)) {
    throw new Error('VITE_APPS_SCRIPT_URL must be a production Apps Script /exec URL.')
  }
  return {
    base: '/graduation-rsvp/',
    define: { __ENDPOINT__: JSON.stringify(url) },
    server: {
      fs: { deny: [
        '.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.local/**', '**/USC_Graduation_Website_Codex_Prompt.md',
        '**/Paper_Sunset_Kit*/**', '**/Paper_Sunset_Kit*.zip', '**/Paper_Sunset_Codex_Prompt*.md',
        '**/events-private.tsv', '**/USC_Graduation_RSVP_Setup.pdf',
      ] },
    },
    build: { sourcemap: false },
  }
})
