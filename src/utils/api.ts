const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'https://g-creative-ai-chord-api-xboe.onrender.com').replace(/\/+$/, '');

/** Resolve API and media URLs for browser hosting and native Capacitor builds. */
export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}
