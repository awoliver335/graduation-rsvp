import { build, createServer, preview } from 'vite'

// Test a separate production bundle. Never send simulated replies to a real deployment.
export default async function setup() {
  process.env.NODE_ENV = 'production'
  process.env.VITE_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/test-deployment/exec'
  const config = { build: { outDir: 'dist-e2e' }, logLevel: 'error' as const }
  await build(config)
  const server = await preview({
    ...config, preview: { host: '127.0.0.1', port: 4281, strictPort: true },
  })
  // Exercise the same development-only adapter as npm run dev, without
  // sharing a running dev instance's optimizer cache.
  process.env.NODE_ENV = 'development'
  let demo
  try {
    demo = await createServer({
      logLevel: 'error', cacheDir: 'node_modules/.vite-demo-e2e',
      server: { host: '127.0.0.1', port: 4282, strictPort: true, watch: null, hmr: false },
    })
    await demo.listen()
  } catch (error) {
    await Promise.all([demo?.close(), server.close()])
    throw error
  }
  return async () => { await Promise.all([demo.close(), server.close()]) }
}
