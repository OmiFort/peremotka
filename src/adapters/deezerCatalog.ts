import { apiArtist, apiTitle, catalogKey, simpleArtist, simpleTitle } from '../domain/catalogNames';
import { resolveGenre } from '../domain/genres';
import type { TrackLookup, TrackMetadata } from '../domain/model';
import { cached, meaningful, saveCatalog } from './catalogCache';
import { deezerJsonp } from './deezerJsonp';
import { matchSongCandidates, matchStoreTrack, mediaUrl, validDuration, type Song } from './storeCatalog';

type Jsonp = (url: URL, signal: AbortSignal) => Promise<unknown>;
type DeezerSong = Song & { albumId?: number; artistCover?: string };
const same = (value: string | undefined, target: string) => !!value && !!target && catalogKey(value) === catalogKey(target);
const string = (value: unknown) => typeof value === 'string' ? value : undefined;
const object = (value: unknown) => value && typeof value === 'object' ? value as Record<string, unknown> : {};
const idOf = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;
const quote = (value: string) => `"${value.slice(0, 200).replace(/["\\]/g, ' ')}"`;
const expiry = (value?: string) => {
  if (!value) return;
  const { searchParams } = new URL(value);
  const token = /(?:^|~)exp=(\d+)(?:~|$)/.exec(searchParams.get('hdnea') ?? '');
  const sec = Number(token?.[1] ?? searchParams.get('Expires'));
  return sec > 0 && Number.isSafeInteger(sec) ? sec * 1000 : undefined;
};

function songFrom(value: unknown): DeezerSong {
  const row = object(value);
  const artist = object(row.artist);
  const album = object(row.album);
  const ms = (typeof row.duration === 'number' || typeof row.duration === 'string') ? Number(row.duration) * 1000 : NaN;
  const preview = mediaUrl(string(row.preview));
  const previewExpiresAt = expiry(preview);
  return {
    artistName: string(artist.name), trackName: string(row.title), collectionName: string(album.title),
    trackTimeMillis: validDuration(ms), artworkUrl100: mediaUrl(string(album.cover_big)),
    previewUrl: previewExpiresAt && previewExpiresAt <= Date.now() + 10000 ? undefined : preview,
    previewExpiresAt, albumId: idOf(album.id), artistCover: mediaUrl(string(artist.picture_big)),
  };
}

class DeezerUnavailable extends Error {
  constructor() { super('Deezer пока недоступен.'); }
}

// Separate lane from iTunes: one response at a time, interactive jobs promoted at the next slot.
export function createDeezerCatalog(transport: Jsonp = deezerJsonp) {
  type Job = { urgent: boolean; begin: () => void };
  const queue: Job[] = [];
  let busy = false;
  let nextStart = 0;
  let blockedUntil = 0;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function drain() {
    if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
    if (!queue.length || busy) return;
    const wait = nextStart - Date.now();
    if (wait > 0) { timer = setTimeout(drain, wait); return; }
    const priority = queue.findIndex(job => job.urgent);
    const [job] = queue.splice(priority < 0 ? 0 : priority, 1);
    job.begin();
  }
  function get(path: string, search: Record<string, string>, signal: AbortSignal, urgent: boolean): Promise<unknown> {
    signal.throwIfAborted();
    const url = new URL(path, 'https://api.deezer.com/');
    url.search = new URLSearchParams({ ...search, output: 'jsonp' }).toString();
    return new Promise((resolve, reject) => {
      const abort = () => {
        const index = queue.indexOf(job);
        if (index >= 0) queue.splice(index, 1);
        reject(signal.reason);
        drain();
      };
      const job = {
        urgent, begin: () => {
          signal.removeEventListener('abort', abort);
          if (signal.aborted || Date.now() < blockedUntil) {
            reject(signal.aborted ? signal.reason : new DeezerUnavailable());
            drain();
            return;
          }
          nextStart = Date.now() + 400;
          busy = true;
          Promise.resolve().then(() => transport(url, signal)).then(payload => {
            signal.throwIfAborted();
            const error = object(object(payload).error);
            if (error.code === 800) { failures = 0; return {}; } // missing data, not a transport failure
            if (error.code !== undefined) {
              if (Number(error.code) === 4) blockedUntil = Date.now() + 60000;
              throw new DeezerUnavailable();
            }
            failures = 0;
            return payload;
          }).catch(error => {
            if (!signal.aborted && ++failures >= 2) blockedUntil = Math.max(blockedUntil, Date.now() + 45000);
            throw error;
          }).then(resolve, reject).finally(() => { busy = false; drain(); });
        },
      };
      queue.push(job);
      signal.addEventListener('abort', abort, { once: true });
      drain();
    });
  }
  async function search(artist: string, title: string | undefined, signal: AbortSignal, urgent: boolean, relaxed = false) {
    const q = relaxed && title ? `${artist} ${title}`.slice(0, 400) : `artist:${quote(artist)}${title ? ` track:${quote(title)}` : ''}`;
    const data = object(await get('search', { q, limit: '3' }, signal, urgent)).data;
    return Array.isArray(data) ? data.slice(0, 3).map(songFrom) : [];
  }
  async function albumTags(id: number | undefined, signal: AbortSignal, urgent: boolean) {
    if (!id) return;
    const key = `deezer:album-v1:${id}`;
    const hit = cached(key, 600000);
    if (hit) return hit.tags;
    const data = object(await get(`album/${id}`, {}, signal, urgent));
    const genres = object(data.genres).data;
    let tags = Array.isArray(genres) ? genres.flatMap(genre => {
      const name = string(object(genre).name);
      return name && resolveGenre([name]) ? [name] : [];
    }) : [];
    const genreId = idOf(data.genre_id);
    if (!tags.length && genreId) {
      const genreKey = `deezer:genre-v1:${genreId}`;
      const hit = cached(genreKey, 600000);
      if (hit) tags = hit.tags ?? [];
      else {
        const name = string(object(await get(`genre/${genreId}`, {}, signal, urgent)).name);
        tags = name && resolveGenre([name]) ? [name] : [];
        saveCatalog(genreKey, tags.length ? { tags } : {});
      }
    }
    saveCatalog(key, tags.length ? { tags } : {});
    return tags;
  }
  return {
    async track(track: TrackLookup, signal: AbortSignal, urgent = false, lookupGenre = true): Promise<TrackMetadata> {
      const artist = apiArtist(track.artist);
      const title = apiTitle(track.title);
      if (!artist || !title) return {};
      const key = `deezer:track-v1:${track.key}\0${catalogKey(track.album)}`;
      const hit = cached(key, 600000);
      if (hit) return hit;
      const quickKey = `${key}:quick`;
      const quick = urgent && !lookupGenre ? cached(quickKey, 600000) : undefined;
      if (quick) return quick;
      const query = { ...track, artist, title };
      const first = await search(artist, title, signal, urgent);
      const strict = matchStoreTrack(query, first);
      let candidates = first;
      if (!strict.previewUrl || !strict.artworkUrl) {
        const simplified = simpleTitle(title) || title;
        try { candidates = [...first, ...await search(simpleArtist(artist), simplified, signal, urgent, true)]; }
        catch (error) {
          signal.throwIfAborted();
          if (!meaningful(strict)) throw error;
          return strict;
        }
      }
      const result = matchStoreTrack(query, candidates, true);
      const best = matchSongCandidates(query, candidates, true).candidates[0] as DeezerSong | undefined;
      if (result.previewUrl) result.previewSource = 'deezer';
      if (lookupGenre && best?.albumId) {
        try {
          const tags = await albumTags(best.albumId, signal, urgent);
          if (tags?.length) result.tags = tags;
        } catch { signal.throwIfAborted(); return result; } // preserve good media if the extra genre request failed
      }
      // The background pass can still enrich a result that was cached for quick playback only.
      saveCatalog(lookupGenre || !meaningful(result) ? key : quickKey, result);
      return result;
    },
    async artist(name: string, signal: AbortSignal, urgent = false): Promise<TrackMetadata> {
      const artist = apiArtist(name);
      if (!artist) return {};
      const key = `deezer:artist-v1:${catalogKey(artist)}`;
      const hit = cached(key, 600000);
      if (hit) return hit;
      const simple = simpleArtist(artist);
      let songs = (await search(artist, undefined, signal, urgent)).filter(s => same(s.artistName, artist));
      if (!songs.length && !same(artist, simple)) songs = (await search(simple, undefined, signal, urgent)).filter(s => same(s.artistName, simple));
      const tags = await albumTags(songs.find(s => s.albumId)?.albumId, signal, urgent);
      const artworkUrl = songs.find(s => s.artistCover)?.artistCover;
      const result = { ...(tags?.length ? { tags } : {}), ...(artworkUrl ? { artworkUrl } : {}) };
      saveCatalog(key, result);
      return result;
    },
  };
}

export const deezerCatalog = createDeezerCatalog();
