import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { OFFLINE_MARK } from './src/adapters/secondary/offline/offlineMark.js';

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

// Offline use (production builds): writes /sw.js from the offline worker with this build's file list and id. Cached
// on install: the page, its JS and CSS, and the reference media. Left for the worker to keep once used: the hand
// tracker (SDK chunk, WASM and model, about 22 MB), so camera-free learners never download it.
const OFFLINE_WORKER = 'src/adapters/secondary/offline/offlineWorker.js';
const filesIn = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(join(dir, e.name)) : [join(dir, e.name)]));

function offlineWorker(): Plugin {
  let publicDir = '';
  return {
    name: 'handson-offline',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    generateBundle(_, bundle) {
      const tracker = (name: string) => {
        const file = bundle[name];
        return name.startsWith('mediapipe/') || (file.type === 'chunk' && file.moduleIds.some((id) => id.includes('@mediapipe/tasks-vision')));
      };
      const built = Object.keys(bundle).filter((name) => name !== 'index.html' && !name.endsWith('.map') && !tracker(name));
      const media = filesIn(join(publicDir, 'media')).map((file) => relative(publicDir, file).split(sep).join('/'));
      const files = ['/', ...[...built, ...media].sort().map((name) => `/${name}`)];
      // The build id changes whenever a cached file could: built names are content-hashed, media files are hashed here.
      const id = createHash('sha256');
      const html = bundle['index.html'];
      if (html?.type === 'asset') id.update(html.source);
      for (const name of built) id.update(name);
      for (const name of media) id.update(name).update(readFileSync(join(publicDir, name)));
      const source = readFileSync(OFFLINE_WORKER, 'utf8')
        .replace("'HANDSON_BUILD'", JSON.stringify(id.digest('hex').slice(0, 12)))
        .replace("['HANDSON_FILES']", JSON.stringify(files))
        .replace("'HANDSON_OFFLINE_MARK'", JSON.stringify(OFFLINE_MARK));
      if (source.includes('HANDSON_')) throw new Error('handson-offline: a placeholder in the offline worker was not filled in');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [mediapipeWasm(), offlineWorker()],
  optimizeDeps: { include: ['@mediapipe/tasks-vision'] },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
