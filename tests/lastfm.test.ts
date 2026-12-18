import { afterEach, expect, it, vi } from 'vitest';
import { clearEmptyCatalogCache, loadCatalog, matchStoreTrack } from '../src/adapters/catalog';
import { recentTracks } from '../src/adapters/lastfm';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('paginates a bounded Last.fm request and skips the in-progress entry', async () => {
  vi.useFakeTimers();
  const urls: URL[] = [];
  vi.stubGlobal('fetch', vi.fn(async (value: string) => {
    const query = new URL(value);
    urls.push(query);
    const page = query.searchParams.get('page');
    const track = { name: 'Song', artist: { '#text': 'Artist', mbid: '' }, album: { '#text': '' }, mbid: '' };
    return Response.json({ recenttracks: { '@attr': { totalPages: '2' }, track: page === '1' ? [track, { ...track, date: { uts: '1735690100' } }]
      : [{ ...track, date: { uts: '1735690000' } }] } });
  }));
  const loading = recentTracks('example', 'key', { kind: 'month', value: '2025-01' }, new AbortController().signal, vi.fn());
  await vi.runAllTimersAsync();
  expect((await loading).map(t => t.uts)).toEqual([1735690100, 1735690000]);
  expect(urls.map(u => u.searchParams.get('page'))).toEqual(['1', '2']);
  expect(urls[0].searchParams.get('from')).toBe(`${Date.UTC(2025, 0, 1) / 1000 - 172800}`);
});

it('caches Last.fm tags and stops gracefully when an upstream service is unavailable', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2035-01-01'));
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => values.get(k), setItem: (k: string, v: string) => values.set(k, v) });
  const fetcher = vi.fn(async (url: string) => url.includes('itunes.apple.com')
    ? (url.includes('Missing') ? new Response('{}', { status: 503 }) : Response.json({ results: [song] }))
    : Response.json({ toptags: { tag: [{ name: 'electronic', count: 100 }] } }));
  vi.stubGlobal('fetch', fetcher);
  const artists = [{ key: 'name:artist', name: 'Artist', mbid: '' }];
  const signal = new AbortController().signal;
  const plan = { artists, tracks: [] };
  const loading = loadCatalog(plan, 'key', signal, vi.fn());
  await vi.runAllTimersAsync();
  expect((await loading).artistTags).toEqual({ 'name:artist': ['electronic'] });
  await loadCatalog(plan, 'key', signal, vi.fn());
  expect(fetcher).toHaveBeenCalledTimes(2);
  const fallback = loadCatalog({ artists: [{ key: 'name:missing', name: 'Missing', mbid: '' }], tracks: [] }, '', signal, vi.fn());
  await vi.runAllTimersAsync();
  expect((await fallback).artistTags).toEqual({});
  expect(fetcher).toHaveBeenCalledTimes(3);
});

const spin = { key: 'name:artist\0loop', artistKey: 'name:artist', artist: 'Artist', title: 'Loop', album: 'Interludes' };
const song = { artistName: 'Artist', trackName: 'Loop', collectionName: 'Interludes', trackTimeMillis: 29870, primaryGenreName: 'Alternative',
  artworkUrl100: 'https://is1-ssl.mzstatic.com/test/100x100bb.jpg',
  previewUrl: 'https://audio-ssl.itunes.apple.com/test.m4a' };

it('matches only the requested iTunes artist and version and avoids ambiguous lengths', () => {
  expect(matchStoreTrack(spin, [{ ...song, trackName: 'Loop (Remix)' }, { ...song, artistName: 'Other' }])).toEqual({});
  expect(matchStoreTrack(spin, [{ ...song, trackTimeMillis: 210000, collectionName: 'Other' }, song]))
    .toMatchObject({ durationMs: 29870, tags: ['Alternative'], artworkUrl: 'https://is1-ssl.mzstatic.com/test/600x600bb.jpg', previewUrl: song.previewUrl });
  expect(matchStoreTrack({ ...spin, album: '' }, [{ ...song, trackTimeMillis: 59700 }, { ...song, trackTimeMillis: 60100 }]))
    .toEqual({ tags: ['Alternative'], artworkUrl: 'https://is1-ssl.mzstatic.com/test/600x600bb.jpg' });
});

it('uses iTunes as a paced fallback and caches matched versions without losing Last.fm durations', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2039-04-04'));
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => values.get(k), setItem: (k: string, v: string) => values.set(k, v) });
  const storeTimes: number[] = [];
  const fetcher = vi.fn(async (value: string) => {
    const url = new URL(value);
    if (url.hostname === 'itunes.apple.com') {
      storeTimes.push(Date.now());
      const term = url.searchParams.get('term');
      return Response.json({ results: [term === 'Artist Loop' ? song : term === 'Artist Long'
        ? { ...song, trackName: 'Long', trackTimeMillis: 210000 } : { ...song, trackName: 'Other Loop', trackTimeMillis: 31000 }] });
    }
    if (url.searchParams.get('method') === 'track.getInfo') {
      const title = url.searchParams.get('track');
      return Response.json({ track: { name: title, artist: { name: 'Artist' }, duration: title === 'Long' ? '190000' : '0' } });
    }
    return Response.json({ toptags: { tag: [] } });
  });
  vi.stubGlobal('fetch', fetcher);
  const plan = { artists: [{ key: spin.artistKey, name: spin.artist, mbid: '' }],
    tracks: [spin, { ...spin, key: 'long', title: 'Long' }, { ...spin, key: 'other', title: 'Other Loop' }] };
  const signal = new AbortController().signal;
  const request = loadCatalog(plan, 'key', signal, vi.fn());
  await vi.runAllTimersAsync();
  const result = await request;
  expect(result.tracks[spin.key]).toMatchObject({ tags: ['Alternative'], durationMs: 29870, previewUrl: song.previewUrl });
  expect(result.tracks.long.durationMs).toBe(190000);
  expect(storeTimes).toHaveLength(3);
  expect(storeTimes[1] - storeTimes[0]).toBeGreaterThanOrEqual(3200);
  expect(result.tracks.other.durationMs).toBe(31000);
  expect(fetcher).toHaveBeenCalledTimes(11);
  expect(await loadCatalog(plan, 'key', signal, vi.fn())).toEqual(result);
  expect(fetcher).toHaveBeenCalledTimes(11);
});

it('drops failed cache rows, falls through to biography tags, and never gives a sped-up version the original duration', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2042-06-01'));
  const values = new Map<string, string>([['peremotka:catalog:v1', JSON.stringify({
    keep: { at: Date.now(), meta: { tags: ['Ambient'] } }, empty: { at: Date.now(), meta: {} },
    bad: { at: Date.now(), error: '403', meta: { tags: ['Bad'] } },
  })]]);
  vi.stubGlobal('localStorage', { getItem: (k: string) => values.get(k), setItem: (k: string, v: string) => values.set(k, v) });
  clearEmptyCatalogCache();
  expect(Object.keys(JSON.parse(values.get('peremotka:catalog:v1')!))).toEqual(['keep']);
  const methods: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (value: string) => {
    const url = new URL(value);
    if (url.hostname === 'itunes.apple.com') return Response.json({ results: [song] });
    const method = url.searchParams.get('method')!;
    methods.push(method);
    expect(url.searchParams.get('artist')).toBe('Artist');
    if (method === 'track.getInfo') {
      if (url.searchParams.get('autocorrect') === '0') {
        expect(url.searchParams.get('track')).toBe('Loop (sped up)');
        return Response.json({ error: 6 });
      }
      expect(url.searchParams.get('track')).toBe('Loop');
      return Response.json({ track: { name: 'Loop', artist: { name: 'Artist' }, duration: '150000' } });
    }
    if (method === 'artist.getInfo') return Response.json({ artist: { bio: { summary: 'He composes chiptune with a retro sound chip.' } } });
    return Response.json({ toptags: { tag: [{ name: 'favorites', count: 100 }, { name: '2012', count: 98 }] } });
  }));
  const plan = { artists: [{ key: spin.artistKey, name: 'Artist – тема', mbid: '' }],
    tracks: [{ ...spin, title: 'Loop (sped up) 🅴', key: 'name:artist\0loop (sped up)', artist: 'Artist - Topic' }] };
  const request = loadCatalog(plan, 'key', new AbortController().signal, vi.fn());
  await vi.runAllTimersAsync();
  const result = await request;
  expect(methods).toEqual(['artist.getTopTags', 'track.getInfo', 'track.getInfo', 'track.getTopTags', 'artist.getInfo']);
  expect(result.artistBioTags?.[spin.artistKey]).toEqual(['chiptune']);
  expect(result.tracks[plan.tracks[0].key]?.durationMs).toBeUndefined();
});
