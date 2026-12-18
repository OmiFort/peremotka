import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { clean } from '../src/domain/clean';
import { buildDeck } from '../src/domain/deck';
import { cleanTags, genreStats, resolveGenre, scenes, semanticGenre, tagsFromBio } from '../src/domain/genres';
import { listeningStats } from '../src/domain/listening';
import { defaultSettings, emptyMetadata, type Period, type RawScrobble } from '../src/domain/model';
import { aggregate } from '../src/domain/stats';
import { artworkBySlide, selectArtwork } from '../src/features/stories/art';

const settings = { ...defaultSettings, timeZone: 'UTC', aliases: 'Me' };
const year: Period = { kind: 'year', value: '2026' };
const row = (date: string, artist: string, track: string, i = 0): RawScrobble => ({
  id: `${date}:${artist}:${track}:${i}`, uts: Date.parse(`${date}T12:00:00Z`) / 1000 + i * 35,
  artist, track, album: '', artistMbid: '', trackMbid: '',
});
const analyze = (rows: RawScrobble[]) => aggregate(clean(rows, settings), year);

it('uses all earlier years for genuine discoveries and requires 50 cleaned scrobbles for year-on-year', () => {
  const prior = Array.from({ length: 49 }, (_, i) => row('2025-02-01', 'Previous', 'Orbit', i));
  const now = [
    row('2024-12-10', 'Old Friend', 'Familiar'),
    row('2026-03-01', 'Old Friend', 'Familiar'), row('2026-05-01', 'Previous', 'Orbit'),
    ...Array.from({ length: 3 }, (_, i) => row('2026-08-03', 'New Voice', 'Big Bang', i)),
    row('2026-08-04', 'Previous', 'Brand New Track'), row('2026-08-05', 'Me', 'Demo'),
  ];
  expect(analyze([...prior, ...now]).calendarYear?.previous).toBeUndefined();
  const analysis = analyze([...prior, row('2025-03-01', 'Me', 'Old Demo'), ...now]);
  expect(analysis.calendarYear?.previous).toMatchObject({ count: 50, uniqueArtists: 2, own: 1 });
  expect(analysis.calendarYear?.discoveries.artists.map(a => a.label)).toEqual(['New Voice']);
  expect(analysis.calendarYear?.discoveries.track?.label).toBe('Big Bang');
  const deck = buildDeck(analysis, year, settings);
  expect(deck.find(s => s.id === 'yoy')).toMatchObject({ label: '2026 VS 2025', entries: expect.arrayContaining([
    expect.objectContaining({ label: 'Свои треки в студии', value: '0%' }),
  ]) });
});

it('uses July–December against January–June when no pre-year history is loaded', () => {
  const a = analyze([row('2026-01-02', 'Old', 'First'), row('2026-07-02', 'Old', 'First'), row('2026-07-02', 'New', 'Second')]);
  expect(a.calendarYear?.discoveries).toMatchObject({ earlierHistory: false, artists: [{ label: 'New' }], track: { label: 'Second' } });
});

it('moves a single manually tagged short track without inventing a catalog duration', () => {
  const a = analyze([row('2026-05-01', 'Artist', 'Miniature'), row('2026-05-01', 'Else', 'Full song')]);
  const s = { ...settings, rules: { ...settings.rules, short: ['artist\0miniature'] } };
  const result = listeningStats(a, s, emptyMetadata);
  expect(result.short[0]).toMatchObject({ count: 1, manual: true });
  expect(result.short[0].durationMs).toBeUndefined();
  expect(result.mainTracks.map(t => t.label)).toEqual(['Full song']);
  expect(result.totalMs).toBe(2 * 60000 * s.minutes);
  expect(buildDeck(a, year, s).find(slide => slide.id === 'short-tracks')).toMatchObject({
    entries: [expect.objectContaining({ detail: expect.stringContaining('Ручная отметка') })],
  });
});

it('filters junk tags and identifies both names and biography fragments without an API', () => {
  expect(cleanTags(['seen live', 'favorites', '2020', 'Japan', 'breakcore'])).toEqual(['breakcore']);
  expect(resolveGenre(tagsFromBio('Music from a video game. <a href="x">More pop</a>'))).toBe(scenes.games);
  expect(semanticGenre('Fantastep BGM Music', 'Forgotten Room', '')).toBe(scenes.games);
  expect(semanticGenre('Offline', 'FM Shift', 'YM2612')).toBe(scenes.chip);
  expect(semanticGenre('Indie', 'Blue', 'DNB Sessions')).toBe(scenes.breakcore);
  expect(semanticGenre('ひらり', '水', '')).toBe(scenes.doujin);
  expect(semanticGenre('Unknown', 'III', '')).toBe(scenes.underground);
  const a = analyze([row('2026-01-02', 'Fantastep BGM Music', 'Forgotten Room')]);
  expect(genreStats(a.active, emptyMetadata)).toMatchObject({ covered: 0, top: [[scenes.games, 1]] });
  expect(buildDeck(a, year, settings).map(s => s.id)).toEqual(expect.arrayContaining(['genres', 'genre-months', 'city', 'moods', 'archetype']));
});

it('maps all 60 verified manifest assets to distinct live placements on the full deck', () => {
  const root = new URL('../public/assets-pack/', import.meta.url);
  const files = readdirSync(root).filter(f => /\.(mp4|png)$/.test(f)).sort();
  const manifest = readFileSync(new URL('manifest.txt', root), 'utf8').trim().split(/\r?\n/).map(s => s.split(' : ')[0]).sort();
  const placement = Object.values(selectArtwork(Object.keys(artworkBySlide)))
    .flatMap(a => [...(a.scene ? [a.scene] : []), ...(a.stickers ?? []).map(s => s.file)]).sort();
  expect(files).toHaveLength(60);
  expect(manifest).toEqual(files);
  expect(placement).toEqual(files);
  const withoutOptional = Object.keys(artworkBySlide).filter(id => !['city', 'genres', 'poster', 'streak', 'repeat', 'vibe',
    'studio-time', 'studio-tracks', 'studio-hours', 'short-tracks', 'yoy', 'discoveries', 'genre-tower', 'genre-months'].includes(id));
  const reassigned = Object.values(selectArtwork(withoutOptional))
    .flatMap(a => [...(a.scene ? [a.scene] : []), ...a.stickers.map(s => s.file)]).sort();
  expect(reassigned).toEqual(files);
  for (const video of files.filter(f => f.endsWith('.mp4'))) {
    expect(existsSync(new URL(`../public/assets-pack-previews/${video.replace(/\.mp4$/, '.jpg')}`, import.meta.url))).toBe(true);
  }
});
