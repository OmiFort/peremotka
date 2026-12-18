import type { TrackLookup, TrackMetadata } from '../domain/model';
import { meaningful } from './catalogCache';
import { deezerCatalog } from './deezerCatalog';
import { resolveStoreArtist, resolveStoreTrack } from './storeCatalog';

type Provider = 'itunes' | 'deezer';
type Runner = (provider: Provider, request: () => Promise<TrackMetadata>) => Promise<TrackMetadata>;
export interface SearchOptions { urgent?: boolean; genres?: boolean; run?: Runner }

export function mergeTrackSources(itunes: TrackMetadata, deezer: TrackMetadata): TrackMetadata {
  const pick = itunes.previewUrl && !(itunes.mediaVersion === 'related' && deezer.previewUrl && !deezer.mediaVersion) ? itunes : deezer;
  const artwork = itunes.artworkUrl ? itunes : deezer;
  const identity = pick.previewUrl ? pick : artwork;
  return {
    ...(itunes.tags?.length ? { tags: itunes.tags } : deezer.tags?.length ? { tags: deezer.tags } : {}),
    durationMs: itunes.durationMs ?? deezer.durationMs,
    artworkUrl: artwork.artworkUrl,
    previewUrl: pick.previewUrl,
    ...(pick.previewUrl && pick === deezer ? { previewSource: 'deezer' as const, previewExpiresAt: pick.previewExpiresAt } : {}),
    ...(identity.mediaVersion ? { mediaVersion: identity.mediaVersion, mediaArtist: identity.mediaArtist, mediaTitle: identity.mediaTitle } : {}),
  };
}

const direct: Runner = (_provider, request) => request();
export function createMediaCatalog(sources = { itunesTrack: resolveStoreTrack, itunesArtist: resolveStoreArtist, deezer: deezerCatalog }) {
  return {
    async track(track: TrackLookup, signal: AbortSignal, options: SearchOptions = {}): Promise<TrackMetadata> {
      const { urgent = false, genres = true, run = direct } = options;
      let failed: unknown;
      async function attempt(provider: Provider, request: () => Promise<TrackMetadata>) {
        signal.throwIfAborted();
        try { return await run(provider, request); }
        catch (error) { signal.throwIfAborted(); failed = error; return {}; }
      }
      const primary = await attempt('itunes', () => sources.itunesTrack(track, signal, urgent, false));
      const needDuration = primary.durationMs === undefined && primary.mediaVersion !== 'related' && !urgent;
      const alternate = !primary.previewUrl || !primary.artworkUrl || needDuration || (genres && !primary.tags?.length)
        ? await attempt('deezer', () => sources.deezer.track(track, signal, urgent, genres && !primary.tags?.length)) : {};
      const result = mergeTrackSources(primary, alternate);
      if (!meaningful(result) && failed) throw failed;
      return result;
    },
    async artist(name: string, signal: AbortSignal, run: Runner = direct): Promise<TrackMetadata> {
      const primary = await run('itunes', () => sources.itunesArtist(name, signal)).catch(() => {
        signal.throwIfAborted();
        return {} as TrackMetadata;
      });
      if (primary.tags?.length) return primary;
      signal.throwIfAborted();
      const alternate = await run('deezer', () => sources.deezer.artist(name, signal));
      return { ...alternate, ...primary, tags: primary.tags ?? alternate.tags, artworkUrl: primary.artworkUrl ?? alternate.artworkUrl };
    },
  };
}

export const mediaCatalog = createMediaCatalog();
