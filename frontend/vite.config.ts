import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// MediaPipe WASM comes from the pinned npm package (never a CDN, never committed).
const WASM_FILES = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'];
const WASM_URL = '/mediapipe/wasm/';
const wasmDir = join(dirname(createRequire(import.meta.url).resolve('@mediapipe/tasks-vision')), 'wasm');

function mediapipeWasm(): Plugin {
  return {
    name: 'handson-mediapipe-wasm',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = req.url?.startsWith(WASM_URL) && req.url.slice(WASM_URL.length).split('?')[0];
        if (!file || !WASM_FILES.includes(file)) return next();
        res.setHeader('Content-Type', file.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        res.end(readFileSync(join(wasmDir, file)));
      });
    },
    generateBundle() {
      for (const file of WASM_FILES) {
        this.emitFile({ type: 'asset', fileName: `mediapipe/wasm/${file}`, source: readFileSync(join(wasmDir, file)) });
      }
    },
  };
}

export default defineConfig({
  plugins: [mediapipeWasm()],
  optimizeDeps: { include: ['@mediapipe/tasks-vision'] },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
