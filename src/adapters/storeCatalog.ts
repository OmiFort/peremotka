import { apiArtist, apiTitle, catalogKey, simpleArtist, simpleTitle, withoutCredits } from '../domain/catalogNames';
import { resolveGenre } from '../domain/genres';
import type { TrackLookup, TrackMetadata } from '../domain/model';
import { cached, meaningful, saveCatalog } from './catalogCache';

export interface Song {
  artistName?: string; trackName?: string; collectionName?: string; trackTimeMillis?: number; primaryGenreName?: string;
  artworkUrl100?: string; previewUrl?: string;
  albumId?: number; previewExpiresAt?: number;
}
export class StoreError extends Error {
  constructor(readonly status: number, readonly retryAt: number) { super(`iTunes: HTTP ${status}`); }
}
const spacing = 3200; // ~19 starts per minute, including user-initiated queries.
type Job = { url: string; urgent: boolean; abort: AbortController; users: number; run: Promise<Song[]>; begin: () => void };
const jobs = new Map<string, Job>();
const queue: Job[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let nextStart = 0;
let blockedUntil = 0;
let active = 0;

function drain() {
  if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
  if (!queue.length || active >= 2) return;
  const wait = nextStart - Date.now();
  if (wait > 0) { timer = setTimeout(drain, wait); return; }
  const priority = queue.findIndex(job => job.urgent);
  const [job] = queue.splice(priority < 0 ? 0 : priority, 1);
  if (!job.abort.signal.aborted) {
    if (Date.now() >= blockedUntil) nextStart = Date.now() + spacing;
    job.begin();
  }
  drain();
}

function search(artist: string, title: string | undefined, signal: AbortSignal, urgent: boolean, simplified = false) {
  signal.throwIfAborted();
  const text = `${artist} ${title ?? ''}`.trim();
  if (!text) return Promise.resolve([]);
  const country = /\p{Script=Hangul}/u.test(text) ? 'KR' : /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) ? 'JP' : 'US';
  const params = new URLSearchParams({
    term: text, entity: title ? 'song' : 'musicArtist', limit: simplified && title ? '8' : '3', country,
    ...(!title ? { attribute: 'artistTerm' } : {}),
  });
  const url = `https://itunes.apple.com/search?${params}`;
  let pending = jobs.get(url);
  if (!pending || pending.abort.signal.aborted) {
    const abort = new AbortController();
    const job = { url, urgent, abort, users: 0 } as Job;
    job.run = new Promise<Song[]>((resolve, reject) => {
      job.begin = () => {
        if (Date.now() < blockedUntil) { reject(new StoreError(429, blockedUntil)); return; }
        active++;
        fetch(url, { signal: AbortSignal.any([abort.signal, AbortSignal.timeout(10000)]) }).then(async response => {
          if (!response.ok) {
            const header = response.headers.get('Retry-After');
            const delta = header && /^\d+$/.test(header) ? Date.now() + Number(header) * 1000 : Date.parse(header ?? '');
            const retryAt = Number.isFinite(delta) ? delta : Date.now() + 60000;
            if ([429, 503].includes(response.status)) blockedUntil = Math.max(blockedUntil, retryAt);
            throw new StoreError(response.status, retryAt);
          }
          const data = await response.json() as { results?: Song[] };
          return Array.isArray(data.results) ? data.results : [];
        }).then(resolve, reject).finally(() => { active--; drain(); });
      };
    }).finally(() => {
      if (jobs.get(url) === job) jobs.delete(url);
    });
    jobs.set(url, job);
    queue.push(job);
    pending = job;
  }
  const job = pending;
  if (urgent) job.urgent = true;
  job.users++;
  return new Promise<Song[]>((resolve, reject) => {
    const remove = () => {
      signal.removeEventListener('abort', onAbort);
      if (--job.users === 0 && jobs.get(url) === job) {
        job.abort.abort();
        const index = queue.indexOf(job);
        if (index >= 0) { queue.splice(index, 1); jobs.delete(url); }
      }
    };
    const onAbort = () => { remove(); reject(signal.reason); };
    signal.addEventListener('abort', onAbort, { once: true });
    job.run.then(value => { if (!signal.aborted) { remove(); resolve(value); } },
      err => { if (!signal.aborted) { remove(); reject(err); } });
    drain();
  });
}

export function validDuration(value: unknown): number | undefined {
  const ms = typeof value === 'string' || typeof value === 'number' ? Number(value) : NaN;
  return Number.isSafeInteger(ms) && ms > 0 && ms <= 86400000 ? ms : undefined;
}
export const mediaUrl = (value?: string) => {
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && (url.hostname.endsWith('.mzstatic.com') || url.hostname.endsWith('.dzcdn.net')
      || url.hostname === 'audio-ssl.itunes.apple.com')) return url.href;
  } catch { /* invalid CDN URL */ }
};
const artworkFrom = (song: Song) => mediaUrl(song.artworkUrl100)?.replace(/100x100bb(?=[.\-\/?]|$)/, '600x600bb');
const same = (left: string | undefined, right: string) => !!left && !!right && catalogKey(left) === catalogKey(right);

export function matchSongCandidates(track: TrackLookup, songs: Song[], allowRelated = false) {
  const exactSong = (s: Song) => same(s.trackName && withoutCredits(s.trackName), withoutCredits(track.title))
    && (same(s.artistName, track.artist) || (!!track.album && same(s.collectionName, track.album)
      && same(s.artistName && simpleArtist(s.artistName), simpleArtist(track.artist))));
  const exact = songs.filter(exactSong);
  const related = allowRelated ? songs.filter(s =>
    same(s.trackName && withoutCredits(s.trackName), simpleTitle(track.title))
    && same(s.artistName && simpleArtist(s.artistName), simpleArtist(track.artist))) : [];
  const matching = exact.length ? exact : related;
  const onAlbum = track.album ? matching.filter(s => same(s.collectionName, track.album)) : [];
  const candidates = onAlbum.length ? onAlbum : matching;
  return { candidates, exact: !!exact.length };
}
export function matchStoreTrack(track: TrackLookup, songs: Song[], allowRelated = false): TrackMetadata {
  const { candidates, exact } = matchSongCandidates(track, songs, allowRelated);
  const genreNames = [...new Set(candidates.map(s => s.primaryGenreName).filter((tag): tag is string => !!resolveGenre(tag ? [tag] : [])))];
  const durations = candidates.map(s => validDuration(s.trackTimeMillis)).filter((n): n is number => n !== undefined);
  const min = Math.min(...durations);
  const max = Math.max(...durations);
  const compatible = max - min <= 3000 && !(min < 60000 && max >= 60000);
  const durationMs = exact && durations.length && compatible ? durations[0] : undefined;
  const artworkUrl = candidates.map(artworkFrom).find(Boolean);
  const ambiguous = durations.length > 1 && !compatible;
  const previewSong = ambiguous && !allowRelated ? undefined : candidates.find(s => mediaUrl(s.previewUrl));
  const previewUrl = mediaUrl(previewSong?.previewUrl);
  return {
    ...(durationMs !== undefined ? { durationMs } : {}), ...(genreNames.length === 1 ? { tags: genreNames } : {}),
    ...(artworkUrl ? { artworkUrl } : {}), ...(previewUrl ? { previewUrl } : {}),
    ...(previewUrl && previewSong?.previewExpiresAt ? { previewExpiresAt: previewSong.previewExpiresAt } : {}),
    ...((!exact || (ambiguous && previewUrl)) && (previewUrl || artworkUrl) ? {
      mediaVersion: 'related' as const, mediaTitle: previewSong?.trackName ?? candidates[0]?.trackName,
      mediaArtist: previewSong?.artistName ?? candidates[0]?.artistName,
    } : {}),
  };
}

export async function resolveStoreArtist(name: string, signal: AbortSignal, urgent = false): Promise<TrackMetadata> {
  const exact = apiArtist(name);
  const simple = simpleArtist(exact);
  if (!exact) return {};
  const id = `itunes:artist-v3:${catalogKey(exact)}`;
  const hit = cached(id, 600000);
  if (hit) return hit;
  const find = (rows: Song[], artist: string) => rows.find(s => same(s.artistName, artist) && resolveGenre([s.primaryGenreName ?? '']));
  const match = find(await search(exact, undefined, signal, urgent), exact)
    ?? ((!same(simple, exact)) ? find(await search(simple, undefined, signal, urgent), simple) : undefined);
  const result = match?.primaryGenreName ? { tags: [match.primaryGenreName], artworkUrl: artworkFrom(match) } : {};
  saveCatalog(id, result);
  return result;
}

export async function resolveStoreTrack(track: TrackLookup, signal: AbortSignal, urgent = false, lookupArtist = true): Promise<TrackMetadata> {
  const artist = apiArtist(track.artist);
  const title = apiTitle(track.title);
  if (!artist || !title) return {};
  const id = `itunes:track-v3:${track.key}\0${catalogKey(track.album)}`;
  const hit = cached(id, 600000);
  if (hit) return hit;
  const item = { ...track, artist, title };
  const simplerArtist = simpleArtist(artist);
  const simplerTitle = simpleTitle(title);
  const first = await search(artist, title, signal, urgent).catch((error: unknown) => {
    // Some storefronts reject a particular query. Retry only with materially simpler terms.
    if (error instanceof StoreError && [400, 403].includes(error.status)
      && (!same(simplerArtist, artist) || !same(simplerTitle, title))) return [];
    throw error;
  });
  const exact = matchStoreTrack(item, first);
  let result = exact;
  if (!exact.previewUrl || !exact.artworkUrl) {
    const firstRelated = matchStoreTrack(item, first, true);
    let next = firstRelated;
    if (!firstRelated.previewUrl || !firstRelated.artworkUrl) {
      try { next = matchStoreTrack(item, await search(simplerArtist, simplerTitle || title, signal, urgent, true), true); }
      catch (error) {
        signal.throwIfAborted();
        if (meaningful(exact) || meaningful(firstRelated)) return { ...firstRelated, ...exact };
        throw error;
      }
    }
    result = {
      ...next, ...exact, ...(exact.tags || next.tags ? { tags: exact.tags ?? next.tags } : {}),
      ...(exact.previewUrl && next.mediaVersion === 'related' ? { mediaVersion: undefined, mediaArtist: undefined, mediaTitle: undefined } : {}),
    };
  }
  if (lookupArtist && !result.tags?.length && !result.previewUrl && !result.durationMs) {
    const fallback = await resolveStoreArtist(artist, signal, urgent);
    if (fallback.tags?.length) result = { ...result, tags: fallback.tags };
  }
  signal.throwIfAborted();
  saveCatalog(id, result);
  return result;
}
