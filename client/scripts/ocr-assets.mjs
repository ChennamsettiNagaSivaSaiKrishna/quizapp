// Copies the screenshot reader (Tesseract, text recognition in WebAssembly) and its small English data from
// the installed packages into public/ocr/<version>, so the app serves them itself and no other site is asked.
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const OCR_VERSION = '7.0.0';

export function copyOcrAssets() {
  const require = createRequire(import.meta.url);
  const main = dirname(require.resolve('tesseract.js/package.json'));
  const installed = JSON.parse(readFileSync(join(main, 'package.json'), 'utf8')).version;
  if (installed !== OCR_VERSION) throw new Error(`tesseract.js ${installed} is installed; the app is set up for ${OCR_VERSION}`);
  const core = dirname(require.resolve('tesseract.js-core/package.json', { paths: [main] }));
  const data = dirname(require.resolve('@tesseract.js-data/eng/package.json'));

  const target = join(fileURLToPath(new URL('..', import.meta.url)), 'public', 'ocr', OCR_VERSION);
  mkdirSync(target, { recursive: true });
  // Only the text-recognition (LSTM) builds; the worker picks the one the device can run.
  const files = [
    [join(main, 'dist', 'worker.min.js'), 'worker.min.js'],
    ...['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'].map((name) => [join(core, name), name]),
    [join(data, '4.0.0_best_int', 'eng.traineddata.gz'), 'eng.traineddata.gz'],
  ];
  for (const [from, name] of files) {
    const to = join(target, name);
    if (!existsSync(to) || statSync(to).size !== statSync(from).size) copyFileSync(from, to);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) copyOcrAssets();
