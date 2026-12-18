import { afterEach, expect, it, vi } from 'vitest';
import { loadCatalog } from '../src/adapters/catalog';
import { resolveStoreTrack } from '../src/adapters/storeCatalog';
import { clean } from '../src/domain/clean';
import { genreStats, scenes, semanticGenre } from '../src/domain/genres';
import { aggregate } from '../src/domain/stats';
import { defaultSettings, type Period, type RawScrobble, type TrackLookup } from '../src/domain/model';

const period: Period = { kind: 'year', value: '2025' };
const settings = { ...defaultSettings, timeZone: 'UTC' };
const song = (artistName: string, trackName: string, ms: number, collectionName = 'Album') => ({
  artistName, trackName, collectionName, trackTimeMillis: ms, primaryGenreName: 'Alternative',
  artworkUrl100: 'https://is1-ssl.mzstatic.com/example/100x100bb.jpg',
  previewUrl: 'https://audio-ssl.itunes.apple.com/example.m4a',
});
const lookup = (artist: string, title: string, album = ''): TrackLookup => ({
  artist, title, album, key: `${artist}\0${title}`, artistKey: artist,
});
const useFakeStore = (year: number) => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${year}-04-01`));
  const map = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (id: string) => map.get(id), setItem: (id: string, value: string) => map.set(id, value) });
};
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('matches missing punctuation and intact Billie Eilish credits, then finds media for a cleaned edit without inheriting duration', async () => {
  useFakeStore(2045);
  const queries: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (value: string) => {
    const term = new URL(value).searchParams.get('term')!;
    queries.push(term);
    return Response.json({ results: term === 'Gorillaz Feel Good Inc.' ? [
      song('Gorillaz & De La Soul', 'Feel Good Inc. (feat. De La Soul)', 222000, 'Demon Days'),
      song('Gorillaz', 'Feel Good Inc', 221000),
    ] : term === 'Billie Eilish Bad Guy' ? [song('Billie Eilish', 'bad guy', 194088)] : [] });
  }));
  const signal = new AbortController().signal;
  const work = Promise.all([
    resolveStoreTrack(lookup('Gorillaz - Topic', 'Feel Good Inc.', 'Demon Days'), signal, true),
    resolveStoreTrack(lookup('Billie Eilish, Guest', 'Bad Guy (sped up) [Fan Edit]'), signal, true),
  ]);
  await vi.runAllTimersAsync();
  const [exact, fallback] = await work;
  expect(exact).toMatchObject({ durationMs: 222000, artworkUrl: expect.stringContaining('600x600bb'), previewUrl: expect.stringContaining('.m4a') });
  expect(exact.mediaVersion).toBeUndefined();
  expect(fallback).toMatchObject({ mediaVersion: 'related', mediaTitle: 'bad guy', mediaArtist: 'Billie Eilish', previewUrl: expect.stringContaining('.m4a') });
  expect(fallback.durationMs).toBeUndefined();
  expect(queries).toEqual(['Gorillaz Feel Good Inc.', 'Billie Eilish, Guest Bad Guy (sped up) [Fan Edit]', 'Billie Eilish Bad Guy']);
  await resolveStoreTrack(lookup('Billie Eilish, Guest', 'Bad Guy (sped up) [Fan Edit]'), signal, true);
  expect(queries).toHaveLength(3);
});

it('prioritizes an on-demand search ahead of background jobs without spacing requests closer than 3.2 seconds', async () => {
  useFakeStore(2046);
  const calls: { term: string; at: number }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (value: string) => {
    const term = new URL(value).searchParams.get('term')!;
    calls.push({ term, at: Date.now() });
    const title = term.split(' ').at(-1)!;
    return Response.json({ results: [song('Artist', title, 190000)] });
  }));
  const { signal } = new AbortController();
  const background = ['First', 'Second', 'Third'].map(title => resolveStoreTrack(lookup('Artist', title), signal));
  const urgent = resolveStoreTrack(lookup('Artist', 'Interactive'), signal, true);
  await vi.runAllTimersAsync();
  await Promise.all([...background, urgent]);
  expect(calls.map(c => c.term)).toEqual(['Artist First', 'Artist Interactive', 'Artist Second', 'Artist Third']);
  expect(calls.slice(1).every((c, i) => c.at - calls[i].at >= 3200)).toBe(true);
});

const row = (artist: string, track: string, album = '', offset = 0): RawScrobble => ({
  id: `${artist}:${track}:${offset}`, uts: Date.UTC(2025, 1, 1) / 1000 + offset,
  artist, track, album, artistMbid: '', trackMbid: '',
});
it('covers 75 artists and leaves no recognized artist title without a genre or baseline mood', async () => {
  useFakeStore(2047);
  const a = aggregate(clean(Array.from({ length: 82 }, (_, i) => row(`Artist ${i}`, `Track ${i}`, '', i * 20)), settings), period);
  const calls: Record<string, number[]> = {};
  vi.stubGlobal('fetch', vi.fn(async (value: string) => {
    const method = new URL(value).searchParams.get('method')!;
    (calls[method] ??= []).push(Date.now());
    return Response.json({ toptags: { tag: [{ name: 'Synthwave', count: 25 }] } });
  }));
  expect(a.artistTags).toHaveLength(75);
  const request = loadCatalog({ artists: a.artistTags, tracks: [] }, 'last.fm-key', new AbortController().signal, vi.fn());
  await vi.runAllTimersAsync();
  const metadata = await request;
  expect(calls['artist.getTopTags']).toHaveLength(75);
  expect(calls['artist.getTopTags'].slice(1).every((time, i) => time - calls['artist.getTopTags'][i] >= 200)).toBe(true);
  expect(genreStats(a.music, metadata)).toMatchObject({ covered: 75, weightedMood: 75 });
});

it('inherits a genre and mood from tags of one track or an informative release, without treating Cyrillic as a genre', () => {
  const a = aggregate(clean([
    row('Unnamed A', 'A', 'Cyber Retrowave Mix'), row('Unnamed A', 'B', '', 20),
    row('Артист Б', 'Intro', 'Русский рэп', 40), row('Артист Б', 'Outro', '', 60),
    row('Unnamed C', 'III', '', 80), row('Unnamed C', 'IV', '', 100),
  ], settings), period);
  const single = a.music.find(t => t.versionLabel === 'III')!;
  const data = { artistTags: {}, tracks: { [single.versionKey]: { tags: ['Jazz'] } } };
  const stats = genreStats(a.music, data);
  expect(stats.weightedMood).toBe(6);
  expect(Object.fromEntries(stats.top)).toMatchObject({
    [scenes.retroWave]: 2, [scenes.russianRap]: 2, [scenes.instrumental]: 2,
  });
  expect(semanticGenre('Артист', 'Без названия', '')).toBe(scenes.underground);
  expect(semanticGenre('Anonymous', 'Late Night Study Beats', '')).toBe(scenes.bedroom);
  expect(semanticGenre('Anonymous', 'Vintage Swing', '')).toBe(scenes.instrumental);
  expect(semanticGenre('Unknown', 'Club Bass', '')).toBe(scenes.techno);
});
