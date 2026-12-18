import { expect, it } from 'vitest';
import { clean } from '../src/domain/clean';
import { buildDeck } from '../src/domain/deck';
import { genreStats, resolveGenre, scenes } from '../src/domain/genres';
import { defaultSettings, emptyMetadata, type Metadata, type Period, type RawScrobble } from '../src/domain/model';
import { fanTier, makeQuestion, quizOptions, quizVerdict, timeComparisons } from '../src/domain/recap';
import { aggregate } from '../src/domain/stats';
import { storyDuration } from '../src/features/stories/useStoryTimer';

const period: Period = { kind: 'year', value: '2025' };
const settings = { ...defaultSettings, timeZone: 'UTC' };
function row(artist: string, track: string, i = 0): RawScrobble {
  return { id: `${artist}:${track}:${i}`, uts: Date.UTC(2025, 0, 1, 2) / 1000 + i * 40, artist, track,
    artistMbid: '', album: '', trackMbid: '' };
}

it('prefers specific compound genres and excludes the generic fallback from the monthly lead and tower', () => {
  expect(resolveGenre(['Electronic', 'Hyperpop / Glitchcore'])).toBe(scenes.glitch);
  expect(resolveGenre(['Alternative, Music, Rock'])).toBe(scenes.altRock);
  expect(resolveGenre(['Hip-Hop/Rap', 'Experimental hip hop'])).toBe(scenes.experimentalRap);
  const rows = [...Array.from({ length: 10 }, (_, i) => row('Artist A', 'AAA', i)), row('Artist B', 'Hyperpop test', 11)];
  const a = aggregate(clean(rows, settings), period);
  const g = genreStats(a.music, emptyMetadata);
  expect(g.top[0][0]).toBe(scenes.underground);
  expect(g.months[0]).toMatchObject({ name: scenes.glitch, count: 1, total: 11 });
  expect(g.trackGenres).toEqual([[scenes.glitch, 1]]);
});

it('uses actual cover and preview for the hit and stores all 12 months with separate artist and track counts', () => {
  const a = aggregate(clean([row('Artist', 'Night Ambient'), row('Artist', 'Night Ambient', 1), row('Artist', 'Other', 2)], settings), period);
  const key = a.active[0].versionKey;
  const url = 'https://audio-ssl.itunes.apple.com/sound.m4a';
  const cover = 'https://is1-ssl.mzstatic.com/test/600x600bb.jpg';
  const data: Metadata = { artistTags: {}, artistProfiles: { 'name:artist': { listeners: 55555 } },
    tracks: { [key]: { previewUrl: url, artworkUrl: cover, tags: ['ambient'] } } };
  const deck = buildDeck(a, period, settings, data, 42);
  expect(deck.find(s => s.id === 'track-spotlight')).toMatchObject({ cover, preview: { artist: 'Artist', url } });
  expect(deck.find(s => s.id === 'one-artist')?.preview?.url).toBe(url);
  expect(deck.find(s => s.id === 'fan-club')).toMatchObject({ entries: [expect.objectContaining({ detail: expect.stringContaining('Last.fm') })] });
  expect(deck.find(s => s.id === 'mood-pads')).toMatchObject({ pads: expect.arrayContaining([expect.objectContaining({ label: 'Ночной чилл', preview: { id: key, artist: 'Artist', title: 'Night Ambient', cover, url } })]) });
  const favorites = deck.find(s => s.kind === 'favorites');
  expect(favorites?.entries).toHaveLength(12);
  expect(favorites?.entries[0]).toMatchObject({ artist: { value: '3×' }, track: { value: '2×', cover } });
  expect(favorites?.entries[1].track).toBeUndefined();
});

it('displays the fan scale thresholds and offers 3 quiz choices, with tied peaks accepted', () => {
  expect([9, 10, 25, 50, 100, 300].map(fanTier)).toEqual(['На радаре', 'Топ 25%', 'Топ 10%', 'Топ 5%', 'Топ 2%', 'Топ 0,5%']);
  const options = quizOptions([{ label: 'Ночью', value: 30 }, { label: 'Утром', value: 5 }, { label: 'Вечером', value: 30 }, { label: 'Днём', value: 4 }], 22);
  expect(options).toHaveLength(3);
  expect(options.filter(o => o.correct).map(o => o.label).sort()).toEqual(['Вечером', 'Ночью']);
});

it('uses only real distractors, counts only answerable questions and stops the auto-advance timer throughout the quiz', () => {
  const available = Array.from({ length: 10 }, (_, i) => ({ id: `artist-${i}`, label: `Artist ${i}` }));
  const first = makeQuestion('artists', 'Топ артистов', available, 0);
  expect(first.options).toHaveLength(3);
  expect(new Set(first.options.map(x => x.id)).size).toBe(3);
  expect(first.options).toContainEqual(available[0]);
  expect(makeQuestion('artists', 'Топ артистов', available, 0)).toEqual(first);
  const missing = makeQuestion('genre', 'Жанр', [], 0);
  const one = makeQuestion('tracks', 'Трек', [{ id: 'song', label: 'Song' }], 0);
  expect(quizVerdict({ questions: [first, missing, one], answers: [first.correct!, null, one.correct!], step: 2, done: true }))
    .toMatchObject({ correct: 2, max: 2 });
  const a = aggregate(clean([row('A', 'Ambient')], settings), period);
  const deck = buildDeck(a, period, settings);
  const position = deck.findIndex(s => s.id === 'music-quiz');
  expect(position).toBeLessThan(deck.findIndex(s => s.id === 'artists'));
  expect(storyDuration(deck[position], 1, false)).toBe(0);
  expect(storyDuration(deck[0], 1, false)).toBeGreaterThan(0);
  expect(storyDuration(deck[0], 2, false)).toBe(0);
});

it('adapts listening-time comparisons to short, normal and huge histories', () => {
  expect(timeComparisons(3).map(e => e.value)).toEqual(['< 1', '< 1', '< 1', '< 0,1']);
  expect(timeComparisons(500).map(e => e.value)).toEqual(['1', '11', '71', '0,3']);
  const big = timeComparisons(50000);
  expect(big.map(e => Number(e.value.replace(/\s/g, '').replace(',', '.')))).toEqual([104, 1111, 7143, 34.7]);
  expect(big[2].note).not.toBe(timeComparisons(500)[2].note);
});
