import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import { fileURLToPath } from 'node:url'
import { themePreviewPlugin } from './vite/themePreview.ts'

// The canonical development origin. The learner's progress lives in this
// origin's localStorage (localhost:5173); every other port is a different
// origin with its own, empty storage. So `npm run dev` must always start here:
// with strictPort it fails when the port is taken instead of silently moving
// to 5174, 5175... Automated tests choose a temporary port with `--port`.
const CANONICAL_PORT = 5173

// Warns, loudly, when the server runs anywhere else.
function canonicalOriginGuard(): Plugin {
  return {
    name: 'devlife-canonical-origin',
    configureServer(server) {
      server.httpServer?.once('listening', () => {
        const address = server.httpServer?.address()
        const port = typeof address === 'object' && address !== null ? address.port : null

        if (port !== null && port !== CANONICAL_PORT) {
          server.config.logger.warn(
            `\n[devlife] Running on port ${port}, NOT the canonical http://localhost:${CANONICAL_PORT}.\n` +
              `[devlife] The learner's real progress is stored on http://localhost:${CANONICAL_PORT}; ` +
              `this origin has separate storage.\n` +
              `[devlife] Use it for tests only: never restore, sync or migrate learner data from here, ` +
              `and never run localStorage.clear() on localhost:${CANONICAL_PORT}.\n`,
          )
        }
      })
    },
  }
}

// The port of the Java bridge, read the way the bridge reads it: DEVLIFE_API_PORT, then api.port in
// config/storage.properties, then 8787.
function bridgePort(): number {
  const fromEnv = Number(process.env.DEVLIFE_API_PORT)

  if (Number.isInteger(fromEnv) && fromEnv > 0) {
    return fromEnv
  }

  try {
    const file = readFileSync(new URL('../config/storage.properties', import.meta.url), 'utf8')
    const match = file.match(/^\s*api\.port\s*=\s*(\d+)/m)

    if (match) {
      return Number(match[1])
    }
  } catch {
    // No file: the default.
  }

  return 8787
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // The Firebase build ships no public/ folder: it holds only the lesson videos (links to files on the developer's
  // machine, gigabytes of them), which are served from VITE_VIDEOS_BASE_URL and never from Hosting.
  publicDir: mode === 'firebase' ? false : 'public',
  plugins: [react(), canonicalOriginGuard(), themePreviewPlugin(fileURLToPath(new URL('./src/index.css', import.meta.url)))],
  server: {
    port: CANONICAL_PORT,
    strictPort: true,
    // /api on this page's own origin reaches the bridge. Where the bridge's own port cannot be
    // reached from the browser (a remote or WSL workspace that forwards only this port, a blocked
    // port), the app switches to it by itself (src/platform/runtime/apiUrl.ts).
    proxy: {
      '^/api(?:/|$)': `http://127.0.0.1:${bridgePort()}`,
    },
  },
}))
