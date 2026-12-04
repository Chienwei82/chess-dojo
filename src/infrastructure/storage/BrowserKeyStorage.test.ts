import { describe, expect, it } from 'vitest';
import { BrowserKeyStorage } from './BrowserKeyStorage';

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  };
}

describe('almacenamiento BYOK', () => {
  it('usa sessionStorage por defecto y migra a localStorage solo al recordar', () => {
    const session = memoryStorage();
    const local = memoryStorage();
    const storage = new BrowserKeyStorage(session, local);
    storage.save('secreto', false);
    expect(session.getItem('chess-dojo:llm-api-key')).toBe('secreto');
    expect(local.getItem('chess-dojo:llm-api-key')).toBeNull();
    expect(storage.load()).toEqual({ key: 'secreto', remembered: false });
    storage.save('secreto', true);
    expect(session.getItem('chess-dojo:llm-api-key')).toBeNull();
    expect(storage.load()).toEqual({ key: 'secreto', remembered: true });
    storage.forget();
    expect(storage.load()).toEqual({ key: '', remembered: false });
  });
});
