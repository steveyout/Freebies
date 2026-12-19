/**
 * Normalizes a resource URL for duplicate detection:
 * trims whitespace, lowercases, removes leading `www.` on hostname, and strips trailing slashes.
 */
export function normalizeResourceUrl(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = parsed.pathname.replace(/\/+$/, '') || '';
    const search = parsed.search || '';
    const hash = parsed.hash && parsed.hash !== '#' ? parsed.hash : '';
    return `${parsed.protocol.toLowerCase()}//${host}${parsed.port ? `:${parsed.port}` : ''}${pathname}${search}${hash}`;
  } catch {
    return trimmed.replace(/\/+$/, '').toLowerCase();
  }
}
