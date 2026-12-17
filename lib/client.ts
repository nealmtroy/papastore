export class RequestError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export async function studioRequest<T>(path: string, options: { body?: object; signal?: AbortSignal } = {}): Promise<T> {
  const request = await fetch("/api/studio/" + path, {
    method: options.body ? "POST" : "GET",
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
    cache: "no-store",
  });
  const data = await request.json().catch(() => null);
  if (!request.ok || data === null) {
    const code = data?.code ?? "REQUEST_FAILED";
    if (code === "SESSION_REQUIRED") window.location.assign("/login");
    const wait = request.headers.get("Retry-After");
    const message = data?.message ?? "Permintaan gagal. Coba lagi.";
    throw new RequestError(code, wait ? message + " Tunggu " + wait + " detik." : message);
  }
  return data as T;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Permintaan gagal. Coba lagi.";
}
