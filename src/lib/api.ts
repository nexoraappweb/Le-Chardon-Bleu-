export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T = any>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method, credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(url.startsWith('/api/admin') ? { 'x-dashmade': '1' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Connexion impossible. Vérifie ta connexion internet.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || `Erreur ${res.status}`);
  return data as T;
}

export const eur = (cents: number, cur = 'eur') =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: cur.toUpperCase() }).format(cents / 100);
