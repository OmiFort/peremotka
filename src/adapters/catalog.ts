import { apiArtist, apiTitle, catalogKey, simpleArtist, simpleTitle, withoutCredits } from '../domain/catalogNames';
import { cleanTags, resolveGenre, tagsFromBio } from '../domain/genres';
import type { Metadata, TagArtist, TrackLookup, TrackMetadata } from '../domain/model';
import { cached, meaningful, saveCatalog } from './catalogCache';
import { delay, LastFmError, lastFmRequest } from './lastfm';
import { StoreError, validDuration } from './storeCatalog';
import { mediaCatalog } from './mediaCatalog';

export { clearEmptyCatalogCache } from './catalogCache';
export { matchStoreTrack, validDuration } from './storeCatalog';
type Provider = 'lastfm' | 'itunes' | 'deezer';
let nextRequest = 0;
export const maxCatalogArtists = 75;

export interface CatalogProgress {
  done: number;
  total: number;
  provider?: Provider;
  paused: boolean;
}

async function reserve(signal: AbortSignal) {
  while (Date.now() < nextRequest) await delay(nextRequest - Date.now(), signal);
  signal.throwIfAborted();
  nextRequest = Date.now() + 200;
}

const same = (a: string | undefined, b: string) => !!a && !!b && catalogKey(a) === catalogKey(b);
type LastFmTag = { name: string; count?: number | string };

const tagsFrom = (tags: LastFmTag[] = []) => cleanTags(tags
  .filter(tag => tag.name && (tag.count === undefined || +tag.count > 0))
  .sort((a, b) => Number(b.count ?? 0) - Number(a.count ?? 0)).map(tag => tag.name)).slice(0, 20);

async function batch<T>(items: T[], signal: AbortSignal, job: (item: T) => Promise<void>) {
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(3, items.length) }, async () => {
    while (index < items.length) {
      signal.throwIfAborted();
      await job(items[index++]);
    }
  }));
}

export interface CatalogPlan { artists: TagArtist[]; tracks: TrackLookup[]; featured?: TrackLookup[] }
export async function loadCatalog(plan: CatalogPlan, apiKey: string, signal: AbortSignal,
  onProgress: (progress: CatalogProgress, data: Metadata) => void): Promise<Metadata> {
  const artists = plan.artists.slice(0, maxCatalogArtists);
  const topTracks = plan.tracks.slice(0, 40);
  const trackKeys = new Set(topTracks.map(t => t.key));
  const featured = (plan.featured ?? []).filter(t => !trackKeys.has(t.key)).slice(0, 14);
  const tracks = [...topTracks.slice(0, 15), ...featured, ...topTracks.slice(15)];
  const bio: Metadata['artistTags'] = {};
  const profiles: NonNullable<Metadata['artistProfiles']> = {};
  const data: Metadata = { tracks: {}, artistTags: {}, artistBioTags: bio, artistProfiles: profiles };
  const votes = new Map<string, Map<string, { tag: string; count: number }>>();
  const total = artists.length + tracks.length;
  let done = 0;
  const disabled = new Set<Provider>();
  const failures = { lastfm: 0, itunes: 0, deezer: 0 };
  let published: Metadata = { tracks: {}, artistTags: {}, artistBioTags: {}, artistProfiles: {} };
  const emit = (provider?: Provider, changed = false) => {
    if (changed) published = { tracks: { ...data.tracks }, artistTags: { ...data.artistTags }, artistBioTags: { ...bio }, artistProfiles: { ...profiles } };
    onProgress({ done, total, provider, paused: disabled.size > 0 }, published);
  };

  async function lookup(id: string, fetcher: () => Promise<TrackMetadata>): Promise<TrackMetadata> {
    signal.throwIfAborted();
    const cacheId = `lastfm:${id}`;
    const hit = cached(cacheId);
    if (hit) return hit;
    if (disabled.has('lastfm')) return {};
    emit('lastfm');
    try {
      await reserve(signal);
      if (disabled.has('lastfm')) return {};
      const meta = await fetcher().catch((error: unknown) => {
        if (error instanceof LastFmError && !error.http && error.code === 6) return {};
        throw error;
      });
      signal.throwIfAborted();
      failures.lastfm = 0;
      saveCatalog(cacheId, meta);
      return meta;
    } catch (error) {
      signal.throwIfAborted();
      if ((error instanceof LastFmError && (error.http ? [401, 403, 429, 503].includes(error.code) : [10, 26, 29].includes(error.code)))
          || ++failures.lastfm >= 2) disabled.add('lastfm');
      // Transport failures are not cached as misses.
      return {};
    }
  }

  function addArtistVote(artistKey: string, tags: string[] = []) {
    const genre = resolveGenre(tags);
    if (!genre) return;
    const byGenre = votes.get(artistKey) ?? new Map<string, { tag: string; count: number }>();
    const row = byGenre.get(genre) ?? { tag: tags.find(t => resolveGenre([t]) === genre)!, count: 0 };
    row.count++;
    byGenre.set(genre, row);
    votes.set(artistKey, byGenre);
  }

  async function publicCatalog(provider: 'itunes' | 'deezer', work: () => Promise<TrackMetadata>): Promise<TrackMetadata> {
    if (disabled.has(provider)) return {};
    emit(provider);
    try { const result = await work(); failures[provider] = 0; return result; }
    catch (error) {
      signal.throwIfAborted();
      if ((error instanceof StoreError && [401, 429, 503].includes(error.status))
        || ++failures[provider] >= (provider === 'deezer' ? 2 : 4)) disabled.add(provider);
      return {};
    }
  }
  const trackId = (track: TrackLookup) => `track:${track.key}\0${catalogKey(track.album)}`;
  const finishTrack = (track: TrackLookup, meta: TrackMetadata) => {
    if (meaningful(meta)) {
      data.tracks[track.key] = meta;
      addArtistVote(track.artistKey, meta.tags);
      const vote = bestVote(track.artistKey);
      if (vote && !finishedArtists.has(track.artistKey)) data.artistTags[track.artistKey] = [vote.tag];
      if (meta.artworkUrl && !profiles[track.artistKey]?.artworkUrl) {
        profiles[track.artistKey] = { ...profiles[track.artistKey], artworkUrl: meta.artworkUrl };
      }
    }
    done++;
    emit(undefined, meaningful(meta));
  };
  const finishArtist = (artist: TagArtist, tags: string[] | undefined, artworkUrl?: string) => {
    if (tags?.length) data.artistTags[artist.key] = tags;
    if (artworkUrl) profiles[artist.key] = { ...profiles[artist.key], artworkUrl };
    done++;
    emit(undefined, !!tags?.length || !!artworkUrl);
  };
  const bestVote = (key: string) => [...(votes.get(key)?.values() ?? [])].sort((a, b) => b.count - a.count)[0];
  const finishedArtists = new Set<string>();
  const prelim = new Map<string, TrackMetadata>();
  if (apiKey) {
    await batch(artists, signal, async artist => {
      const requestTags = (name: string, strict: boolean) => lookup(`artist-v3:${artist.key}:${catalogKey(name)}`, async () => {
        type Info = { toptags?: { tag?: LastFmTag[] } };
        const info = await lastFmRequest<Info>({
          method: 'artist.getTopTags', api_key: apiKey, artist: name,
          ...(strict && artist.mbid ? { mbid: artist.mbid } : {}), autocorrect: strict ? '0' : '1',
        }, signal);
        return { tags: tagsFrom(info.toptags?.tag) };
      });
      const name = apiArtist(artist.name);
      const simple = simpleArtist(name);
      let meta = await requestTags(name, true);
      if (!resolveGenre(meta.tags) && !same(name, simple)) meta = await requestTags(simple, false);
      const tags = cleanTags(meta.tags ?? []);
      if (resolveGenre(tags)) { finishedArtists.add(artist.key); data.artistTags[artist.key] = tags; emit(undefined, true); }
    });
    await batch(topTracks.slice(0, 25), signal, async track => {
      const artist = apiArtist(track.artist);
      const title = apiTitle(track.title);
      if (!title) return;
      const getTrack = (name: string, song: string, strict: boolean) => lookup(`info-v3:${trackId(track)}:${strict}`, async () => {
        type Info = { track?: { name?: string; artist?: { name?: string }; duration?: string | number; toptags?: { tag?: LastFmTag[] } } };
        const { track: hit } = await lastFmRequest<Info>({
          method: 'track.getInfo', api_key: apiKey, artist: name, track: song, autocorrect: strict ? '0' : '1',
        }, signal);
        return hit && same(hit.artist?.name, name) && same(hit.name && withoutCredits(hit.name), withoutCredits(song))
          ? { durationMs: strict && same(hit.name && withoutCredits(hit.name), withoutCredits(title)) ? validDuration(hit.duration) : undefined,
            tags: tagsFrom(hit.toptags?.tag) } : {};
      });
      const base = simpleTitle(title);
      const primary = simpleArtist(artist);
      const info = await getTrack(artist, title, true);
      const fallback = !meaningful(info) && (!same(base, title) || !same(primary, artist))
        ? await getTrack(primary, base || title, false) : {};
      const genreArtist = data.artistTags[track.artistKey];
      let tags = cleanTags(info.tags?.length ? info.tags : fallback.tags ?? []);
      if (!genreArtist && !resolveGenre(tags)) {
        const meta = await lookup(`tags-v3:${trackId(track)}`, async () => {
          type Info = { toptags?: { tag?: LastFmTag[] } };
          const hit = await lastFmRequest<Info>({ method: 'track.getTopTags', api_key: apiKey,
            artist: primary, track: base || title, autocorrect: '1' }, signal);
          return { tags: tagsFrom(hit.toptags?.tag) };
        });
        tags = cleanTags(meta.tags ?? []);
      }
      const meta = { durationMs: info.durationMs, tags: tags.length ? tags : undefined };
      if (meaningful(meta)) {
        prelim.set(track.key, meta);
        data.tracks[track.key] = meta;
        addArtistVote(track.artistKey, tags);
        emit(undefined, true);
      }
    });
    await batch(artists.filter((a, i) => i < 5 || (!finishedArtists.has(a.key) && !votes.has(a.key))), signal, async artist => {
      const meta = await lookup(`profile-v3:${artist.key}`, async () => {
        type Info = { artist?: { bio?: { summary?: string }; stats?: { listeners?: string | number } } };
        const name = apiArtist(artist.name);
        const simple = simpleArtist(name);
        const request = (n: string, correct: string) => lastFmRequest<Info>({
          method: 'artist.getInfo', api_key: apiKey, artist: n, autocorrect: correct,
        }, signal).catch((error: unknown) => {
          if (error instanceof LastFmError && !error.http && error.code === 6) return {} as Info;
          throw error;
        });
        const hit = await request(name, '0');
        const resolved = hit.artist?.bio?.summary || same(name, simple) ? hit : await request(simple, '1');
        const listeners = Number(resolved.artist?.stats?.listeners ?? hit.artist?.stats?.listeners);
        return { tags: tagsFromBio(resolved.artist?.bio?.summary ?? ''), listeners: Number.isSafeInteger(listeners) && listeners > 0 ? listeners : undefined };
      });
      if (meta.tags?.length) bio[artist.key] = meta.tags;
      if (meta.listeners) profiles[artist.key] = { ...profiles[artist.key], listeners: meta.listeners };
      if (meta.listeners || meta.tags?.length) emit(undefined, true);
      if (!finishedArtists.has(artist.key) && !votes.has(artist.key) && resolveGenre(meta.tags)) {
        finishedArtists.add(artist.key); data.artistTags[artist.key] = meta.tags!; emit(undefined, true);
      }
    });
  }
  async function enrichTrack(track: TrackLookup) {
    signal.throwIfAborted();
    const lastfm = prelim.get(track.key) ?? {};
    const recognized = resolveGenre(lastfm.tags);
    const meta = await mediaCatalog.track(track, signal, { run: publicCatalog, genres: !recognized });
    const tags = recognized ? lastfm.tags : meta.tags ?? lastfm.tags;
    finishTrack(track, { ...meta, durationMs: lastfm.durationMs ?? meta.durationMs, tags });
  }
  async function enrichArtist(artist: TagArtist) {
    signal.throwIfAborted();
    const vote = bestVote(artist.key);
    const finished = finishedArtists.has(artist.key);
    const fallback = !finished && !vote ? await mediaCatalog.artist(artist.name, signal, publicCatalog) : undefined;
    if (fallback?.tags?.length) finishedArtists.add(artist.key);
    finishArtist(artist, finished ? undefined : vote ? [vote.tag] : fallback?.tags, fallback?.artworkUrl);
  }
  // Give the first hit a head start, then share slots between artist coverage and track media.
  if (tracks[0]) await enrichTrack(tracks[0]);
  await Promise.all([
    (async () => { for (const track of tracks.slice(1)) await enrichTrack(track); })(),
    (async () => { for (const artist of artists) await enrichArtist(artist); })(),
  ]);
  return data;
}
