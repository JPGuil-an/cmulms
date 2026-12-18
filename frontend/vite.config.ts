/// <reference types="vitest/config" />
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// In dev the API is proxied so the SPA and API share an origin (simplest Sanctum cookie setup).
const api = process.env.VITE_API_PROXY ?? 'http://127.0.0.1:8000';

/**
 * Serve MediaPipe's wasm runtime from our own origin (dev: from node_modules; build: copied to
 * dist/mediapipe/wasm), so the exam never loads code from a third-party CDN.
 */
function mediapipeWasm(): Plugin {
  const dir = fileURLToPath(new URL('./node_modules/@mediapipe/tasks-vision/wasm', import.meta.url));
  const files = () => readdirSync(dir).filter((f) => f.startsWith('vision_wasm_internal.')); // the non-module build is the one loaded
  return {
    name: 'mediapipe-wasm',
    configureServer(server) {
      server.middlewares.use('/mediapipe/wasm', (req, res, next) => {
        const name = (req.url ?? '').replace(/^\//, '').split('?')[0];
        if (!files().includes(name)) return next();
        res.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        res.end(readFileSync(`${dir}/${name}`));
      });
    },
    generateBundle() {
      for (const name of files()) this.emitFile({ type: 'asset', fileName: `mediapipe/wasm/${name}`, source: readFileSync(`${dir}/${name}`) });
    },
  };
}

export default defineConfig({
  plugins: [react(), mediapipeWasm()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: api, changeOrigin: false },
      '/sanctum': { target: api, changeOrigin: false },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
});
