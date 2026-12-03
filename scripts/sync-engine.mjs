import { copyFile, mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceDirectory = path.join(root, 'node_modules', 'stockfish', 'bin');
const outputDirectory = path.join(root, 'public', 'engine');

const files = await readdir(sourceDirectory);
const script = files.find((file) => /^stockfish-.*-lite-single(?:-[a-f0-9]+)?\.js$/.test(file));

if (!script) {
  throw new Error(
    `No se encontró el build lite single-threaded en ${sourceDirectory}. Archivos: ${files.join(', ')}`,
  );
}

const wasm = script.replace(/\.js$/, '.wasm');
if (!files.includes(wasm)) {
  throw new Error(`Falta el WASM asociado a ${script}: ${wasm}`);
}

await mkdir(outputDirectory, { recursive: true });
await Promise.all(
  [script, wasm].map((file) =>
    copyFile(path.join(sourceDirectory, file), path.join(outputDirectory, file)),
  ),
);
await writeFile(
  path.join(outputDirectory, 'manifest.json'),
  `${JSON.stringify({ script, wasm }, null, 2)}\n`,
);

console.log(`Stockfish sincronizado: ${script} + ${wasm}`);
