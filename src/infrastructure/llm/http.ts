import { LlmProviderError } from '../../domain/ports/LlmProvider';

export async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new LlmProviderError('server', 'El proveedor devolvió una respuesta HTTP no válida.', {
      status: response.status,
    });
  }
}

export function throwForHttpError(response: Response): Promise<void> {
  if (response.ok) return Promise.resolve();
  const kind =
    response.status === 401 || response.status === 403
      ? 'authentication'
      : response.status === 429
        ? 'rateLimit'
        : response.status === 408 || response.status === 504
          ? 'timeout'
          : response.status >= 500
            ? 'server'
            : 'invalidRequest';
  throw new LlmProviderError(kind, `El proveedor respondió HTTP ${response.status}.`, {
    status: response.status,
    ...(response.status === 429
      ? { retryAfterMs: parseRetryAfter(response.headers.get('retry-after')) }
      : {}),
  });
}

export function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, Math.min(30_000, seconds * 1000));
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, Math.min(30_000, date - Date.now()));
}

export async function fetchWithNetworkErrors(
  fetcher: typeof fetch,
  input: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await fetcher(input, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new LlmProviderError('aborted', 'La solicitud fue cancelada.', { cause: error });
    }
    throw new LlmProviderError('network', 'Fallo de red o CORS al contactar con el proveedor.', {
      cause: error,
    });
  }
}
