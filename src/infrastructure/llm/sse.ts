import { LlmProviderError } from '../../domain/ports/LlmProvider';

/**
 * Lee un flujo SSE y devuelve el payload de cada línea `data:`. No interpreta el formato de cada
 * proveedor: eso queda en el adaptador.
 */
export async function* readServerSentEvents(response: Response): AsyncGenerator<string> {
  if (!response.body) throw new LlmProviderError('server', 'El proveedor no envió cuerpo.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload) yield payload;
      }
    }
    const tail = buffer.trim();
    if (tail.startsWith('data:')) {
      const payload = tail.slice(5).trim();
      if (payload) yield payload;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export function parseJsonPayload(payload: string): unknown {
  try {
    return JSON.parse(payload) as unknown;
  } catch {
    return null;
  }
}
