import { afterEach, expect, it, vi } from 'vitest';
import { createDeezerCatalog } from '../src/adapters/deezerCatalog';
import { createMediaCatalog, mergeTrackSources } from '../src/adapters/mediaCatalog';
import { clean } from '../src/domain/clean';
import { genreStats, scenes } from '../src/domain/genres';
import { listeningStats } from '../src/domain/listening';
import { defaultSettings, type TrackLookup } from '../src/domain/model';
import { resolvedPreview } from '../src/domain/recap';
import { aggregate } from '../src/domain/stats';

const artist = 'Artist';
const image = 'https://cdn-images.dzcdn.net/cover/500x500.jpg';
const staticMp3 = 'https://cdnt-preview.dzcdn.net/preview.mp3';
const track = (title: string, name = artist): TrackLookup => ({
  key: `${name}\0${title}`, artistKey: `name:${name.toLowerCase()}`, artist: name, title, album: 'Album',
});
const song = (title: string, duration: number, preview = staticMp3) => ({
  title, duration, preview, artist: { name: artist }, album: { id: 17, title: 'Album', cover_big: image },
});
function storage(year: number) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${year}-04-01`));
  const cache = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (id: string) => cache.get(id), setItem: (id: string, value: string) => cache.set(id, value) });
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('retries with clean titles, keeps the MP3 and cover, and never copies a different version’s duration', async () => {
  storage(2049);
  const jsonp = vi.fn(async (url: URL) => {
    expect(url.searchParams.get('output')).toBe('jsonp');
    expect(url.searchParams.get('limit')).toBe('3');
    const q = url.searchParams.get('q');
    return { data: q === 'Artist Night Walk' ? [song('Night Walk', 38)] : [] };
  });
  const db = createDeezerCatalog(jsonp);
  const input = track('Night Walk (Live [2024]) slowed ost', 'Artist feat. Guest');
  const signal = new AbortController().signal;
  const result = db.track(input, signal, true, false);
  await vi.runAllTimersAsync();
  const meta = await result;
  expect(meta).toMatchObject({ previewSource: 'deezer', mediaVersion: 'related', previewUrl: staticMp3, artworkUrl: image, mediaTitle: 'Night Walk' });
  expect(meta.durationMs).toBeUndefined();
  expect(jsonp.mock.calls.map(([url]) => url.searchParams.get('q'))).toEqual([
    'artist:"Artist feat. Guest" track:"Night Walk (Live [2024]) slowed ost"', 'Artist Night Walk',
  ]);
  expect(await db.track(input, signal, true, false)).toEqual(meta);
  expect(jsonp).toHaveBeenCalledTimes(2);
});

it('converts an exact Deezer recording to milliseconds, maps its album genre and qualifies it for the short-track card', async () => {
  storage(2050);
  const jsonp = vi.fn(async (url: URL) => url.pathname === '/album/17'
    ? { genres: { data: [{ name: 'Jazz' }] } } : { data: [song('Interlude', 42)] });
  const db = createDeezerCatalog(jsonp);
  const period = { kind: 'all' as const, value: '' };
  const settings = { ...defaultSettings, timeZone: 'UTC' };
  const analysis = aggregate(clean(Array.from({ length: 15 }, (_, i) => ({
    id: `${i}`, uts: 1740000000 + 65 * i, artist, artistMbid: '', album: 'Album', track: 'Interlude', trackMbid: '',
  })), settings), period);
  const target = analysis.trackLookups[0];
  const task = db.track(target, new AbortController().signal);
  await vi.runAllTimersAsync();
  const meta = await task;
  expect(meta).toMatchObject({ durationMs: 42000, tags: ['Jazz'], previewSource: 'deezer', artworkUrl: image });
  const catalog = { tracks: { [target.key]: meta }, artistTags: {} };
  expect(listeningStats(analysis, settings, catalog).short[0]).toMatchObject({ count: 15, durationMs: 42000 });
  expect(genreStats(analysis.active, catalog).top).toEqual([[scenes.instrumental, 15]]);
});

it('prefers iTunes, fills a missing preview with Deezer and still falls back when iTunes is unavailable', async () => {
  const input = track('Song');
  const itunesPreview = 'https://audio-ssl.itunes.apple.com/test.m4a';
  const cover = 'https://is1-ssl.mzstatic.com/example/600x600bb.jpg';
  const itunesTrack = vi.fn(async () => ({ durationMs: 80000, tags: ['Pop'], artworkUrl: cover, previewUrl: itunesPreview }))
    .mockResolvedValueOnce({ durationMs: 80000, tags: ['Pop'], artworkUrl: cover, previewUrl: itunesPreview })
    .mockResolvedValueOnce({ durationMs: 80000, tags: ['Pop'], artworkUrl: cover, previewUrl: '' })
    .mockRejectedValueOnce(new Error('iTunes unavailable'));
  const deezerTrack = vi.fn(async () => ({ durationMs: 85000, tags: ['Jazz'], artworkUrl: image, previewUrl: staticMp3 }));
  const resolver = createMediaCatalog({
    itunesTrack, itunesArtist: vi.fn(async () => ({})), deezer: { track: deezerTrack, artist: vi.fn(async () => ({ tags: ['Jazz'] })) },
  });
  const { signal } = new AbortController();
  expect((await resolver.track(input, signal)).previewUrl).toBe(itunesPreview);
  expect(deezerTrack).not.toHaveBeenCalled();
  expect(await resolver.track(input, signal)).toMatchObject({
    durationMs: 80000, tags: ['Pop'], artworkUrl: cover, previewUrl: staticMp3, previewSource: 'deezer',
  });
  expect(await resolver.track(input, signal, { urgent: true, genres: false })).toMatchObject({ durationMs: 85000, previewUrl: staticMp3 });
  expect(deezerTrack).toHaveBeenLastCalledWith(input, signal, true, false);
  expect(await resolver.artist('Missing artist', signal)).toMatchObject({ tags: ['Jazz'] });
});

it('refreshes expiring signed previews instead of saving a broken link for 30 days', async () => {
  storage(2051);
  const input = track('Signed');
  const jsonp = vi.fn(async () => ({
    data: [song('Signed', 123, `${staticMp3}?hdnea=exp=${Math.floor(Date.now() / 1000) + 60}~hmac=abc`)],
  }));
  const db = createDeezerCatalog(jsonp);
  const signal = new AbortController().signal;
  const first = db.track(input, signal, true, false);
  await vi.runAllTimersAsync();
  const before = await first;
  expect(resolvedPreview(input, mergeTrackSources({}, before))?.source).toBe('deezer');
  vi.setSystemTime(Date.now() + 61000);
  expect(resolvedPreview(input, mergeTrackSources({}, before))).toBeUndefined();
  const second = db.track(input, signal, true, false);
  await vi.runAllTimersAsync();
  const current = await second;
  expect(current.previewUrl).not.toEqual(before.previewUrl);
  expect(jsonp).toHaveBeenCalledTimes(2);
});
