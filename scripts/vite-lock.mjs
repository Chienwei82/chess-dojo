/**
 * Inspecciona y libera el bloqueo que Vite 8 crea por proyecto en `node_modules/.vite/lock`.
 *
 * Vite 8 rechaza un segundo servidor de desarrollo para el mismo proyecto mientras el
 * primero siga vivo (`Found another Vite dev process for this project`). Si el proceso
 * quedó huérfano (por ejemplo al cerrar la terminal que lo lanzó), `npm run dev` falla
 * sin decir qué hacer. Este script lista los bloqueos reales del proyecto y permite
 * detenerlos:
 *
 *   node scripts/vite-lock.mjs status          # lista servidores vivos (código 1 si hay alguno)
 *   node scripts/vite-lock.mjs status --quiet  # solo informa, siempre código 0
 *   node scripts/vite-lock.mjs stop            # SIGTERM (y SIGKILL si no cede) + limpia bloqueos
 */
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lockDirectory = path.join(root, 'node_modules', '.vite', 'lock');

function readLocks() {
  if (!existsSync(lockDirectory)) return [];
  const records = [];
  for (const file of readdirSync(lockDirectory)) {
    if (!file.endsWith('.json')) continue;
    const lockPath = path.join(lockDirectory, file);
    let record;
    try {
      record = JSON.parse(readFileSync(lockPath, 'utf8'));
    } catch {
      // Bloqueo ilegible: se descarta junto con el resto de basura.
      removeQuietly(lockPath);
      continue;
    }
    if (!record || typeof record !== 'object') continue;
    if (record.root !== root) continue;
    if (typeof record.pid !== 'number') continue;
    records.push({ ...record, lockPath });
  }
  return records;
}

function removeQuietly(file) {
  try {
    rmSync(file, { force: true });
  } catch {
    // Sin permisos sobre el archivo: se mantiene y se informa por pantalla.
  }
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

function describe(record) {
  const urls = record.urls?.local?.length ? record.urls.local.join(', ') : 'sin URL';
  return `${record.command} · PID ${record.pid} · ${urls}`;
}

function status({ quiet }) {
  const alive = readLocks().filter((record) => {
    if (isAlive(record.pid)) return true;
    // Bloqueo huérfano: el proceso ya no existe, así que Vite lo ignoraría. Se limpia.
    removeQuietly(record.lockPath);
    return false;
  });
  if (alive.length === 0) return 0;
  const lines = alive.map((record) => `  - ${describe(record)}`);
  process.stderr.write(
    `Ya hay un servidor de Vite de este proyecto en marcha:\n${lines.join('\n')}\n` +
      'Ábrelo en el navegador o deténlo con `npm run dev:stop`.\n',
  );
  return quiet ? 0 : 1;
}

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function stop() {
  const records = readLocks();
  const alive = records.filter((record) => isAlive(record.pid));
  for (const record of alive) {
    process.stderr.write(`Deteniendo ${describe(record)}\n`);
    try {
      process.kill(record.pid, 'SIGTERM');
    } catch {
      // El proceso pudo terminar entre la comprobación y la señal.
    }
  }
  for (let attempt = 0; attempt < 30 && alive.some((record) => isAlive(record.pid)); attempt += 1) {
    await wait(100);
  }
  for (const record of alive) {
    if (!isAlive(record.pid)) continue;
    try {
      process.kill(record.pid, 'SIGKILL');
    } catch {
      // Sin permisos o ya terminado: el bloqueo se elimina igualmente.
    }
  }
  for (const record of readLocks()) {
    if (!isAlive(record.pid)) removeQuietly(record.lockPath);
  }
  const remaining = readLocks().filter((record) => isAlive(record.pid));
  if (remaining.length > 0) {
    process.stderr.write(
      `No se pudieron detener: ${remaining.map((record) => record.pid).join(', ')}\n`,
    );
    return 1;
  }
  process.stdout.write('Sin servidores de Vite activos para este proyecto.\n');
  return 0;
}

const [command = 'status', ...flags] = process.argv.slice(2);
if (command === 'status') {
  process.exitCode = status({ quiet: flags.includes('--quiet') });
} else if (command === 'stop') {
  process.exitCode = await stop();
} else {
  process.stderr.write(`Comando desconocido: ${command}. Usa "status" o "stop".\n`);
  process.exitCode = 2;
}
