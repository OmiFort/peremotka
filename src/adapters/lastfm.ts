import type { Period, RawScrobble } from '../domain/model';

export const appKey = (import.meta.env.VITE_LASTFM_API_KEY as string | undefined)?.trim() ?? '';
const lastfmUrl = 'https://ws.audioscrobbler.com/2.0/';

export class LastFmError extends Error {
  constructor(message: string, readonly code: number, readonly http = false) { super(message); }
}
export async function lastFmRequest<T>(params: Record<string, string>, signal: AbortSignal): Promise<T> {
  const url = `${lastfmUrl}?${new URLSearchParams({ ...params, format: 'json' })}`;
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) });
  if (response.status === 429 || response.status === 503) throw new LastFmError('Сервис просит снизить частоту запросов. Попробуй позже.', response.status, true);
  if (!response.ok) throw new LastFmError(`Сервис не ответил (${response.status}).`, response.status, true);
  const data = await response.json();
  if (data.error !== undefined) {
    const code = Number(data.error);
    if (code === 6) throw new LastFmError('Пользователь не найден или передан неверный параметр.', code);
    if (code === 10 || code === 26) throw new LastFmError('Last.fm не принял API-ключ.', code);
    if (code === 17) throw new LastFmError('История пользователя закрыта для публичного доступа.', code);
    if (code === 29) throw new LastFmError('Last.fm ограничил частоту запросов. Попробуй позже.', code);
    throw new LastFmError(data.message || 'Ошибка Last.fm.', code);
  }
  return data as T;
}
export const delay = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) { reject(signal.reason); return; }
  const abort = () => { clearTimeout(timer); reject(signal.reason); };
  const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
  signal.addEventListener('abort', abort, { once: true });
});

interface Recent {
  recenttracks: {
    '@attr': { totalPages: string };
    track: { name: string; mbid: string; artist: { '#text': string; mbid: string };
      album: { '#text': string }; date?: { uts: string } }[];
  };
}

export async function recentTracks(user: string, apiKey: string, period: Period, signal: AbortSignal,
  progress: (read: number, pages: number, total: number) => void) {
  const now = Math.floor(Date.now() / 1000);
  const bounds: Record<string, string> = { to: String(now) };
  if (period.kind !== 'all') {
    const [y, m = 1] = period.value.split('-').map(Number);
    // Pad by two days for IANA UTC offsets and grouping at local period edges.
    const padding = 172800;
    // Keep earlier years when importing a calendar year, for discoveries and year-on-year.
    if (period.kind === 'month') bounds.from = String(Date.UTC(y, m - 1, 1) / 1000 - padding);
    bounds.to = String(Math.min(now, Date.UTC(y + (period.kind === 'year' ? 1 : 0), period.kind === 'year' ? 0 : m, 1) / 1000 + padding));
    if (Date.UTC(y, m - 1, 1) / 1000 - padding > now) return [];
  }
  const rows: RawScrobble[] = [];
  let total = 1;
  for (let page = 1; page <= total; page++) {
    const data = await lastFmRequest<Recent>({ method: 'user.getRecentTracks', user, api_key: apiKey, limit: '200', page: `${page}`, ...bounds }, signal);
    if (page === 1) total = Number(data.recenttracks['@attr'].totalPages) || 1;
    for (const [i, t] of data.recenttracks.track.entries()) {
      if (!t.date?.uts || !Number.isFinite(+t.date.uts)) continue;
      rows.push({ id: `api:${page}:${i}`, uts: +t.date.uts, artist: t.artist['#text'] || '', artistMbid: t.artist.mbid || '',
        album: t.album?.['#text'] || '', track: t.name || '', trackMbid: t.mbid || '' });
    }
    progress(rows.length, page, total);
    if (page < total) await delay(220, signal);
  }
  return rows;
}
