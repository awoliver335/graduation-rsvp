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
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.local/**', '**/USC_Graduation_Website_Codex_Prompt.md'] },
    },
    build: { sourcemap: false },
  }
})
