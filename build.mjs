import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const vendor = resolve(root, 'vendor');
mkdirSync(vendor, { recursive: true });

const files = [
  ['node_modules/kokoro-js/dist/kokoro.web.js', 'vendor/kokoro.web.js'],
  ['node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.mjs', 'vendor/ort-wasm-simd-threaded.jsep.mjs'],
  ['node_modules/@huggingface/transformers/dist/ort-wasm-simd-threaded.jsep.wasm', 'vendor/ort-wasm-simd-threaded.jsep.wasm'],
];

for (const [src, dst] of files) {
  const from = resolve(root, src);
  const to = resolve(root, dst);
  if (!existsSync(from)) throw new Error(`Missing required asset: ${src}. Run "npm install" first.`);
  cpSync(from, to);
  console.log(`Copied ${src} -> ${dst}`);
}
