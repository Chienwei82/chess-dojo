import type { ArchivePort } from '../../domain/ports/ArchivePort';
import { IndexedDbArchive } from './IndexedDbArchive';
import { MemoryArchive } from './MemoryArchive';

/**
 * IndexedDB cuando el navegador lo permite; memoria (solo sesión) en modo privado o con el
 * almacenamiento bloqueado. El resto de la aplicación no distingue los dos casos.
 */
export function createArchive(): ArchivePort {
  try {
    if (typeof indexedDB === 'undefined' || indexedDB === null) return new MemoryArchive();
    return new IndexedDbArchive();
  } catch {
    return new MemoryArchive();
  }
}
