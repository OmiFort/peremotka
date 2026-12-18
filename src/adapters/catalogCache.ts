import type { TrackMetadata } from '../domain/model';

const cacheKey = 'peremotka:catalog:v1';
type Cache = Record<string, { at: number; meta: TrackMetadata }>;
const day = 86400000;
export const meaningful = (m?: TrackMetadata) => !!(m?.durationMs || m?.tags?.length || m?.artworkUrl || m?.previewUrl || m?.listeners);
function entries(id = cacheKey): Cache {
  try { return JSON.parse(localStorage.getItem(id) ?? '{}') || {}; } catch { return {}; }
}
export function cached(id: string, emptyTtl = day) {
  const row = entries()[id];
  const now = Date.now();
  if (!row || now - row.at >= (meaningful(row.meta) ? 30 * day : emptyTtl)) return;
  if (row.meta.previewExpiresAt && now >= row.meta.previewExpiresAt - 10000) return;
  return row.meta;
}
export function saveCatalog(id: string, meta: TrackMetadata) {
  try {
    // Read before writing so a background response cannot erase a newly resolved interactive query.
    const cache = { ...entries(), [id]: { at: Date.now(), meta } };
    const last = Object.entries(cache).sort((a, b) => b[1].at - a[1].at).slice(0, 1800);
    localStorage.setItem(cacheKey, JSON.stringify(Object.fromEntries(last)));
  } catch { /* optional storage */ }
}
export function clearEmptyCatalogCache() {
  for (const id of [cacheKey, 'peremotka:tags:v1']) {
    try {
      const good = Object.entries(entries(id)).filter(([, value]) => {
        const row = value as { at?: number; meta?: TrackMetadata; tags?: string[]; error?: unknown } | null;
        return !!row && !row.error && Number.isFinite(row.at) && meaningful(row.meta ?? row);
      });
      localStorage.setItem(id, JSON.stringify(Object.fromEntries(good)));
    } catch { /* optional storage */ }
  }
}
