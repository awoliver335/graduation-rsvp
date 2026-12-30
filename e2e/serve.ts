import { build, preview } from 'vite'

// Test a separate production bundle. Never send simulated replies to a real deployment.
export default async function setup() {
  process.env.VITE_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/test-deployment/exec'
  const config = { build: { outDir: 'dist-e2e' }, logLevel: 'error' as const }
  await build(config)
  const server = await preview({
    ...config, preview: { host: '127.0.0.1', port: 4281, strictPort: true },
  })
  return async () => { await server.close() }
}
