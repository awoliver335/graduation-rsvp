import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'

const baseURL = 'http://127.0.0.1:4281/graduation-rsvp/'
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
export default defineConfig({
  testDir: './e2e',
  use: { baseURL },
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium', launchOptions: existsSync(chrome) ? { executablePath: chrome } : {} },
    },
    {
      name: 'webkit',
      testMatch: /(?:flows|backup|demo|layout|torch)\.spec\.ts$/,
      use: { browserName: 'webkit', isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } },
    },
  ],
  workers: 2,
  globalSetup: './e2e/serve.ts',
})
