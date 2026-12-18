import { matchesPeriod } from './clean';
import type { Decision, Period, Track, TrackLookup } from './model';

export interface Ranked { key: string; label: string; note: string; value: number; mbid: string }
type Axis = 'artists' | 'tracks' | 'versions';
export function ranking(tracks: Track[], axis: Axis) {
  const counts = new Map<string, Ranked>();
  const spellings = new Map<string, Map<string, number>>();
  for (const t of tracks) {
    const artist = axis === 'artists';
    const id = artist ? t.artistKey : axis === 'versions' ? t.versionKey : t.trackKey;
    const label = artist ? t.artistLabel : axis === 'versions' ? t.versionLabel : t.trackLabel;
    const note = artist ? '' : t.artistLabel;
    const row = counts.get(id) ?? { key: id, label, note, mbid: artist ? t.artistMbid : t.trackMbid, value: 0 };
    row.value++;
    const token = `${label}\u0000${note}`;
    const votes = spellings.get(id) ?? new Map<string, number>();
    votes.set(token, (votes.get(token) ?? 0) + 1);
    if (votes.get(token)! > (votes.get(`${row.label}\u0000${row.note}`) ?? 0)) { row.label = label; row.note = note; }
    if (!row.mbid && artist) row.mbid = t.artistMbid;
    spellings.set(id, votes);
    counts.set(id, row);
  }
  return [...counts.values()].sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'ru') || a.key.localeCompare(b.key));
}

function nextDay(day: string, delta = 1) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}
export function monthAxis(first: string | undefined, last: string | undefined, period: Period) {
  const start = period.kind === 'year' ? `${period.value}-01` : period.kind === 'month' ? period.value : first;
  const end = period.kind === 'year' ? `${period.value}-12` : period.kind === 'month' ? period.value : last;
  if (!start || !end) return [];
  const labels: string[] = [];
  const date = new Date(`${start}-01T12:00:00Z`);
  while (date.toISOString().slice(0, 7) <= end) {
    labels.push(date.toISOString().slice(0, 7));
    date.setUTCMonth(date.getUTCMonth() + 1);
  }
  return labels;
}

function yearComparison(decisions: Decision[], current: Track[], period: Period) {
  if (period.kind !== 'year') return;
  const year = period.value;
  const priorYear = String(+year - 1);
  const priorHistory = decisions.filter(d => d.track.month.slice(0, 4) < year && ['included', 'review'].includes(d.status)).map(d => d.track);
  const previous = priorHistory.filter(t => t.month.startsWith(priorYear));
  const comparison = previous.length >= 50 ? {
    year: priorYear, count: previous.length, uniqueArtists: new Set(previous.map(t => t.artistKey)).size,
    topArtist: ranking(previous.filter(t => !t.own), 'artists')[0],
    versions: versionTotals(previous), own: previous.filter(t => t.own).length,
  } : undefined;
  const cut = `${year}-07`;
  const source = priorHistory.length ? priorHistory : current.filter(t => t.month < cut);
  const candidates = current.filter(t => !t.own && (priorHistory.length || t.month >= cut));
  const oldArtists = new Set(source.map(t => t.artistKey));
  const oldTracks = new Set(source.map(t => t.trackKey));
  return {
    previous: comparison,
    discoveries: {
      earlierHistory: priorHistory.length > 0,
      artists: ranking(candidates, 'artists').filter(t => !oldArtists.has(t.key)).slice(0, 5),
      track: ranking(candidates, 'tracks').find(t => !oldTracks.has(t.key)),
    },
  };
}

function versionTotals(tracks: Track[]) {
  const counts = new Map<string, number>();
  for (const t of tracks) counts.set(t.versionKey, (counts.get(t.versionKey) ?? 0) + 1);
  return [...counts];
}

export function aggregate(decisions: Decision[], period: Period) {
  const filtered = decisions.filter(d => matchesPeriod(d.track, period));
  const active = filtered.filter(d => d.status === 'included' || d.status === 'review').map(d => d.track);
  const music = active.filter(t => !t.own);
  const own = active.filter(t => t.own);
  const artists = ranking(music, 'artists');
  const rankedArtists = own.length ? ranking(active, 'artists') : artists;
  const foreignArtistKeys = new Set(artists.map(a => a.key));
  const tracks = ranking(music, 'tracks');
  const ownTracks = ranking(own, 'tracks');
  const allArtists = rankedArtists.length;
  const allTracks = ranking(active, 'tracks').length;
  const hours = Array<number>(24).fill(0);
  const ownHours = Array<number>(24).fill(0);
  const weekday = Array<number>(7).fill(0);
  const heat = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  const days: Record<string, number> = {};
  const byMonth = new Map<string, Track[]>();
  const byMonthMusic = new Map<string, Track[]>();
  let run: { track: Track; count: number } | undefined;
  let marathon: typeof run = undefined;
  let dailyRun: typeof run = undefined;
  let dailyMarathon: typeof run = undefined;
  const representative = new Map<string, Track>();
  for (const t of active) {
    const known = representative.get(t.versionKey);
    if (!known || (!known.album && t.album)) representative.set(t.versionKey, t);
    hours[t.hour]++;
    if (t.own) ownHours[t.hour]++;
    if (t.weekday >= 0) {
      weekday[t.weekday]++;
      heat[t.weekday][t.hour]++;
    }
    days[t.day] = (days[t.day] ?? 0) + 1;
    if (!byMonth.has(t.month)) byMonth.set(t.month, []);
    byMonth.get(t.month)!.push(t);
    if (!t.own) {
      if (!byMonthMusic.has(t.month)) byMonthMusic.set(t.month, []);
      byMonthMusic.get(t.month)!.push(t);
    }
    if (run?.track.trackKey === t.trackKey) run.count++;
    else run = { track: t, count: 1 };
    if (!marathon || run.count > marathon.count) marathon = { ...run };
    if (dailyRun?.track.trackKey === t.trackKey && dailyRun.track.day === t.day) dailyRun.count++;
    else dailyRun = { track: t, count: 1 };
    if (!dailyMarathon || dailyRun.count > dailyMarathon.count) dailyMarathon = { ...dailyRun };
  }
  let currentStreak = 0;
  let streak = { count: 0, start: '', end: '' };
  let start = '';
  let before = '';
  for (const day of Object.keys(days)) {
    if (before && nextDay(before) === day) currentStreak++;
    else { currentStreak = 1; start = day; }
    if (currentStreak > streak.count) streak = { start, end: day, count: currentStreak };
    before = day;
  }
  const labels = monthAxis(active[0]?.month, active.at(-1)?.month ?? '', period);
  const monthly = labels.map(month => {
    const plays = byMonthMusic.get(month) ?? [];
    const leader = ranking(plays, 'tracks')[0];
    return {
      month, count: byMonth.get(month)?.length ?? 0, leader,
      artist: ranking(plays, 'artists')[0],
      versionKeys: leader ? ranking(plays.filter(t => t.trackKey === leader.key), 'versions').map(v => v.key) : [],
    };
  });
  const lookup = (t: Track): TrackLookup => ({
    key: t.versionKey, artistKey: t.artistKey, artist: t.artistLabel, title: t.versionLabel, album: t.album,
  });
  const topLookups = ranking(active, 'versions').slice(0, 40).map(r => lookup(representative.get(r.key)!));
  const featured = new Set([active[0]?.versionKey, active.at(-1)?.versionKey,
    ...monthly.filter(m => m.versionKeys.length).slice(-12).map(m => m.versionKeys[0])]);
  const topKeys = new Set(topLookups.map(t => t.key));
  const calendar = Object.fromEntries(labels.map(month => {
    const [y, m] = month.split('-').map(Number);
    const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const offset = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
    return [month, [...Array<number>(offset).fill(-1), ...Array.from({ length }, (_, i) => days[`${month}-${String(i + 1).padStart(2, '0')}`] ?? 0)]];
  }));
  const dayPairs = Object.entries(days).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const firstDay = active[0]?.day;
  const lastDay = active.at(-1)?.day;
  const rangeStart = period.kind === 'all' ? firstDay : `${labels[0]}-01`;
  const requestedEnd = period.kind === 'all' ? lastDay : (() => {
    const date = new Date(`${labels.at(-1)}-01T12:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + 1);
    return nextDay(date.toISOString().slice(0, 10), -1);
  })();
  // Compare only through the last day present in the imported history, not future calendar days.
  const sourceLastDay = decisions.at(-1)?.track.day;
  const observedEnd = requestedEnd && sourceLastDay && sourceLastDay < requestedEnd ? sourceLastDay : requestedEnd;
  const span = rangeStart && observedEnd ? Math.round((Date.parse(observedEnd) - Date.parse(rangeStart)) / 86400000) + 1 : 0;
  const halfDay = span >= 2 && rangeStart ? nextDay(rangeStart, Math.floor(span / 2)) : '';
  const firstHalf = halfDay ? active.filter(t => t.day < halfDay).length : 0;
  const phases = halfDay ? [firstHalf, active.length - firstHalf] : [];
  const earlyBoundary = span >= 3 && rangeStart ? nextDay(rangeStart, Math.ceil(span / 3)) : '';
  const lateBoundary = span >= 3 && rangeStart ? nextDay(rangeStart, Math.ceil(span * 2 / 3)) : '';
  const late = new Set(music.filter(t => lateBoundary && t.day >= lateBoundary).map(t => t.trackKey));
  const forgotten = ranking(music.filter(t => earlyBoundary && t.day < earlyBoundary), 'tracks')
    .filter(r => r.value >= 2 && !late.has(r.key)).slice(0, 5);
  const rules = { included: 0, review: 0, hidden: 0, duplicate: 0, manual: 0 };
  for (const d of filtered) rules[d.status]++;
  return {
    filtered, active, music, own, artists, tracks, ownTracks, allArtists, allTracks, hours, ownHours, weekday,
    heat, days, dayPairs, streak, monthly, calendar, phases, marathon, dailyMarathon, forgotten, rules,
    calendarYear: yearComparison(decisions, active, period),
    artistTags: [...artists, ...rankedArtists.filter(r => !foreignArtistKeys.has(r.key))].slice(0, 75)
      .map(a => ({ key: a.key, name: a.label, mbid: a.mbid })),
    trackLookups: topLookups,
    featuredLookups: [...featured].flatMap(id => id && !topKeys.has(id) && representative.has(id) ? [lookup(representative.get(id)!)] : []),
  };
}
export type Analysis = ReturnType<typeof aggregate>;
