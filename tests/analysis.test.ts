import { describe, expect, it } from 'vitest';
import { parseCsv } from '../src/adapters/csv';
import { clean, ownMatcher } from '../src/domain/clean';
import { buildDeck } from '../src/domain/deck';
import { listeningStats } from '../src/domain/listening';
import { defaultSettings, type Period, type RawScrobble, type Settings } from '../src/domain/model';
import { aggregate } from '../src/domain/stats';
import { demoMetadata, demoRows, demoTags } from '../src/features/demo';

const settings = { ...defaultSettings, timeZone: 'UTC' };
const all: Period = { kind: 'all', value: '' };
const time = Date.UTC(2025, 0, 31, 23, 58) / 1000;
const row = (n: number, artist: string, track: string, extra: Partial<RawScrobble> = {}): RawScrobble =>
  ({ id: `${n}-${artist}-${track}`, uts: time + n, artist, track, album: '', artistMbid: '', trackMbid: '', ...extra });

describe('CSV', () => {
  const header = 'uts,utc_time,artist,artist_mbid,album,album_mbid,track,track_mbid';
  it('handles BOM, quoted commas, CJK, bad dates and UTC fallback', () => {
    const data = parseCsv(`\ufeff${header}\n"","31 Jan 2025, 23:58","あ, 한","","","","Трек",""\nnot-a-date,invalid,A,,B,,T,\n`);
    expect(data.rows).toHaveLength(1);
    expect(data.rows[0]).toMatchObject({ uts: time, artist: 'あ, 한', track: 'Трек' });
    expect(data.skipped).toBe(1);
  });
  it('shows missing columns', () => expect(() => parseCsv('foo,bar\n1,2')).toThrow('uts'));
});

describe('cleaning', () => {
  it('compares latest retained version, treats 14 and 15 seconds differently and ignores adornments', () => {
    const data = clean([
      row(0, 'Band – тема', 'Song 🅴', { trackMbid: 'release-a' }),
      row(14, 'BAND', 'song [Official Video]', { trackMbid: 'release-b' }),
      row(15, 'band - Topic', 'SONG'),
      row(16, 'band', 'Song (sped up)'),
    ], settings);
    expect(data.map(d => d.status)).toEqual(['included', 'duplicate', 'included', 'included']);
    expect(aggregate(data, all).allTracks).toBe(2);
  });
  it('merges charts without discarding plays and honors named versions', () => {
    const data = clean([row(0, 'Band', 'Song'), row(5, 'Band', 'Song (sped up)'), row(10, 'Band', 'Song (ABM Remix)'),
      row(16, 'Band', 'Song (Demo)'), row(17, 'Band', 'Song - DJ ABM Remix')], { ...settings, mergeVersions: true });
    expect(aggregate(data, all).tracks.map(t => [t.label, t.value])).toEqual([['Song', 4], ['Song (Demo)', 1]]);
  });
  it('marks a contiguous short series across a month boundary for review, not removal', () => {
    const data = clean([row(0, 'Channel', 'Intro'), row(125, 'Channel', 'Setup'), row(280, 'Channel', 'Outro')], settings);
    expect(new Set(data.map(d => d.group)).size).toBe(1);
    expect(data.every(d => d.group && d.status === 'review')).toBe(true);
    expect(aggregate(data, { kind: 'month', value: '2025-02' }).active).toHaveLength(2);
  });
  it('keeps music-like metadata and lets manual rules hide or restore', () => {
    const data = [row(0, 'Band', 'FL Studio Mobile Cover'), row(100, 'Band', 'Review'),
      row(200, 'Video', 'FL Studio VST Tutorial'), row(300, '\u200b', '[]')];
    expect(clean(data, settings).map(d => d.status)).toEqual(['review', 'review', 'hidden', 'hidden']);
    const override: Settings = { ...settings, rules: { ...settings.rules, tracks: ['band\0review'], artists: [], restored: ['video\0fl studio vst tutorial'] } };
    expect(clean(data, override).map(d => d.status)).toEqual(['review', 'manual', 'included', 'hidden']);
  });
  it('fills one known artist MBID but never folds conflicting MBIDs together', () => {
    const data = clean([row(0, 'A', 'One', { artistMbid: 'id-a' }), row(180, 'a', 'One'), row(380, 'B', 'X', { artistMbid: 'id-b' }),
      row(580, 'B', 'X', { artistMbid: 'id-c' })], settings);
    expect(aggregate(data, all).artists.map(a => a.value)).toEqual([2, 1, 1]);
  });
});

describe('author and aggregate', () => {
  it('recognizes artist credits and remixes, but avoids nick substrings', () => {
    const owns = ownMatcher('OmiFort, AnythingBecomeMoe, ABM');
    expect(owns(row(0, 'OmiFort – Topic', 'Demo'))).toBe(true);
    expect(owns(row(0, 'Elsewhere feat.ABM', 'Demo'))).toBe(true);
    expect(owns(row(0, 'Elsewhere', 'Demo (ABM Remix)'))).toBe(true);
    expect(owns(row(0, 'Elsewhere', 'Demo feat. AnythingBecomeMoe'))).toBe(true);
    expect(owns(row(0, 'Elsewhere', 'Cabmaster (Cabmaster Remix)'))).toBe(false);
    expect(owns(row(0, 'Elsewhere', 'I Like ABM'))).toBe(false);
  });
  it('uses the selected timezone and excludes own work only from outside charts', () => {
    const s = { ...settings, timeZone: 'Asia/Tokyo', aliases: 'ABM' };
    const a = aggregate(clean([row(0, 'ABM', 'Home'), row(190, 'Band', 'Song'), row(400, 'Band', 'Song')], s), { kind: 'month', value: '2025-02' });
    expect(a.active).toHaveLength(3);
    expect(a.own).toHaveLength(1);
    expect(a.ownHours[8]).toBe(1);
    expect(a.artists.map(t => t.label)).toEqual(['Band']);
    expect(a.marathon?.count).toBe(2);
  });
  it('creates a 43-slide demo and infers genres offline while skipping absent author slides', () => {
    const demo = demoRows();
    const s = { ...settings, aliases: 'Studio Nova' };
    const a = aggregate(clean(demo, s), all);
    const slides = buildDeck(a, all, s, { artistTags: demoTags, tracks: {} });
    expect(slides).toHaveLength(40);
    expect(new Set(slides.map(slide => slide.kind)).size).toBe(14);
    expect(slides.at(-1)?.id).toBe('poster');
    expect(buildDeck(a, all, s)).toHaveLength(40);
    const noOwn = aggregate(clean(demo, settings), all);
    expect(buildDeck(noOwn, all, settings)).toHaveLength(37);
    expect(buildDeck(aggregate([], all), all, settings)).toEqual([]);
    const demoYear: Period = { kind: 'year', value: '2025' };
    const year = aggregate(clean(demo, s), demoYear);
    const fullDemo = buildDeck(year, demoYear, s, demoMetadata);
    expect(fullDemo).toHaveLength(43);
    expect(fullDemo.find(slide => slide.id === 'short-tracks')).toMatchObject({ title: 'Короткий метр' });
    expect(fullDemo.find(slide => slide.id === 'repeat')?.badge?.title).toBe('День сурка');
    expect(fullDemo.at(-1)?.badge?.title).toBe('Музыкальная аура');
  });
});

describe('catalog durations and short tracks', () => {
  it('uses the exact version, <60 seconds and ≥15 plays; moves only qualifying tracks out of the main ranking', () => {
    const s = { ...settings, mergeVersions: true };
    const play = (title: string, count: number, offset: number) =>
      Array.from({ length: count }, (_, i) => row(offset + i * 41, 'Band', title, { album: 'Record' }));
    const a = aggregate(clean([
      ...play('Tune (sped up)', 15, 1800), ...play('Tune', 2, 3000), ...play('Minute', 16, 5000),
      ...play('Tiny', 14, 7000), ...play('Unknown', 3, 9000), ...play('Nearly', 15, 10000),
    ], s), all);
    const data = { artistTags: {}, tracks: Object.fromEntries(a.trackLookups.flatMap(t => {
      const durationMs = { 'Tune (sped up)': 29999, Tune: 190000, Minute: 60000, Tiny: 19000, Nearly: 59999 }[t.title];
      return durationMs ? [[t.key, { durationMs }]] : [];
    })) };
    const result = listeningStats(a, s, data);
    expect(result.short.map(r => [r.track.versionLabel, r.count])).toEqual([['Nearly', 15], ['Tune (sped up)', 15]]);
    expect(result.mainTracks.map(t => [t.label, t.value])).toEqual([['Minute', 16], ['Tiny', 14], ['Unknown', 3], ['Tune', 2]]);
    expect(result.totalMs).toBe(15 * 29999 + 2 * 190000 + 16 * 60000 + 14 * 19000 + 3 * s.minutes * 60000 + 15 * 59999);
    const deck = buildDeck(a, all, s, data);
    expect(deck.find(slide => slide.id === 'short-tracks')).toMatchObject({ entries: expect.arrayContaining([
      expect.objectContaining({ label: 'Tune (sped up)', detail: '29,999 с за трек · 7 мин 29,985 с всего', value: '15×' }),
    ]) });
    const off = { ...s, separateShort: false };
    expect(listeningStats(a, off, data).mainTracks[0]).toMatchObject({ label: 'Tune', value: 17 });
    expect(listeningStats(a, off, data).totalMs).toBe(result.totalMs);
    expect(buildDeck(a, all, off, data).some(slide => slide.id === 'short-tracks')).toBe(false);
  });

  it('shows both genre cards even for a single month and uses track-level genre first', () => {
    const p: Period = { kind: 'month', value: '2025-02' };
    const a = aggregate(clean([row(180, 'Band', 'Tune')], settings), p);
    const id = a.trackLookups[0].key;
    const deck = buildDeck(a, p, settings, { artistTags: { 'name:band': ['Rock'] }, tracks: { [id]: { tags: ['Dance'] } } });
    expect(deck.find(slide => slide.id === 'genres')).toMatchObject({ title: 'Главный жанр', entries: [{ label: 'Электроника', value: '100%' }] });
    expect(deck.find(slide => slide.id === 'genre-months')).toMatchObject({ title: 'Жанр месяца' });
  });
});
