const KEY_NAME = 'chess-dojo:llm-api-key';

export interface StoredKey {
  key: string;
  remembered: boolean;
}

export class BrowserKeyStorage {
  constructor(
    private readonly session: Storage,
    private readonly local: Storage,
  ) {}

  load(): StoredKey {
    const localKey = this.read(this.local);
    if (localKey) return { key: localKey, remembered: true };
    return { key: this.read(this.session), remembered: false };
  }

  save(key: string, remembered: boolean): void {
    this.forget();
    if (!key) return;
    try {
      (remembered ? this.local : this.session).setItem(KEY_NAME, key);
    } catch {
      // La clave sigue disponible en memoria aunque el navegador bloquee el almacenamiento.
    }
  }

  forget(): void {
    try {
      this.session.removeItem(KEY_NAME);
      this.local.removeItem(KEY_NAME);
    } catch {
      // No hay datos adicionales que limpiar fuera de los dos almacenes.
    }
  }

  private read(storage: Storage): string {
    try {
      return storage.getItem(KEY_NAME) ?? '';
    } catch {
      return '';
    }
  }
}
