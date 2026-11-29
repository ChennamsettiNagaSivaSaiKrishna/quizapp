// Copies the MediaPipe WebAssembly files from the installed package into public/, so the app serves them itself,
// and keeps a gzipped copy of each so the server does not compress megabytes for every student.
// The two models beside them (public/proctor/<version>/models) are part of the source.
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const VERSION = '0.10.21';
const FILES = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'vision_wasm_nosimd_internal.js', 'vision_wasm_nosimd_internal.wasm'];

export function copyProctorAssets() {
  const packageDir = dirname(createRequire(import.meta.url).resolve('@mediapipe/tasks-vision'));
  const installed = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')).version;
  if (installed !== VERSION) throw new Error(`@mediapipe/tasks-vision ${installed} is installed; the app is set up for ${VERSION}`);

  const target = join(fileURLToPath(new URL('..', import.meta.url)), 'public', 'proctor', VERSION, 'wasm');
  mkdirSync(target, { recursive: true });
  for (const file of FILES) {
    const from = join(packageDir, 'wasm', file);
    const to = join(target, file);
    if (!existsSync(to) || statSync(to).size !== statSync(from).size) copyFileSync(from, to);
    if (file.endsWith('.wasm') && !existsSync(`${to}.gz`)) writeFileSync(`${to}.gz`, gzipSync(readFileSync(from), { level: 9 }));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) copyProctorAssets();
