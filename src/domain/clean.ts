import type { Decision, Period, RawScrobble, Settings, Track } from './model';

const invisible = /[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
export const tidy = (s: string) => s.normalize('NFKC').replace(invisible, '').replace(/\s+/g, ' ').trim();
export const key = (s: string) => tidy(s).toLowerCase().replace(/[‐‑‒–—−]/g, '-').replace(/\s*-\s*/g, '-');
const artistName = (s: string) => tidy(s).replace(/\s*[-–—]\s*(?:topic|тема)$/iu, '').trim();
function trackName(s: string) {
  return tidy(s).replace(/🅴\ufe0f?/g, '').replace(/\s*[[(](?:official (?:music )?video|official audio|explicit)[\])]/gi, '').trim();
}
function baseName(s: string) {
  return s.replace(/(?:\s*[[(][^[\]()]*\b(?:remix|sped[\s-]*up|slowed|nightcore|speed up)\b[^[\]()]*[\])]|\s+[-–—]\s+(?:[^–—-]*?\b)?(?:remix|sped[\s-]*up|slowed(?:\s*(?:\+|&)\s*reverb)?|nightcore)|\s+(?:sped[\s-]*up|slowed(?:\s*(?:\+|&)\s*reverb)?|nightcore|remix))+\s*$/gi, '').trim() || s;
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function ownMatcher(value: string) {
  const aliases = [...new Set(value.split(',').map(key).filter(Boolean))];
  const matchers = aliases.map(a => ({
    a,
    credit: new RegExp(`(?<![\\p{L}\\p{N}])${escape(a)}(?![\\p{L}\\p{N}])`, 'u'),
  }));
  return (r: RawScrobble) => {
    const credits = key(artistName(r.artist));
    const artists = credits.split(/\s*(?:[,;&/+×]|(?<![\p{L}\p{N}])(?:feat|ft|with|vs|x)(?![\p{L}\p{N}])\.?)\s*/u);
    const title = key(r.track);
    const sections = [
      ...Array.from(title.matchAll(/[\[(]([^)\]]+)[)\]]/g), m => m[1]),
      ...Array.from(title.matchAll(/\b(?:feat\.?|ft\.?|prod\.?(?:\s+by)?|remix\s+by)\s+([^)\]]+)/g), m => m[1]),
      ...Array.from(title.matchAll(/-([^-]*\bremix\b[^-]*)$/g), m => m[1]),
    ];
    return matchers.some(({ a, credit }) => credits === a || artists.includes(a)
      || (/\b(?:remix|feat|ft|prod)\b/.test(credits) && credit.test(credits))
      || sections.some(s => /\b(?:remix|feat|ft|prod|with)\b/.test(s) && credit.test(s))
      || Array.from(title.matchAll(/\b(?:feat\.?|ft\.?|prod\.?(?:\s+by)?|remix\s+by)\s+([^)\]]+)/g)).some(m => credit.test(m[1])));
  };
}

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const matchesPeriod = (t: Track, p: Period) => p.kind === 'all' || t.month.startsWith(p.value);

function uniqueIds(rows: RawScrobble[], name: (r: RawScrobble) => string, id: (r: RawScrobble) => string) {
  const map = new Map<string, Set<string>>();
  for (const r of rows) {
    const mbid = id(r);
    if (!mbid) continue;
    const k = name(r);
    if (!map.has(k)) map.set(k, new Set());
    map.get(k)!.add(mbid);
  }
  return (k: string, mbid: string) => {
    const ids = map.get(k);
    return mbid || (ids?.size === 1 ? [...ids][0] : '');
  };
}

const signalPatterns: [RegExp, string][] = [
  [/fl[\s-]*studio|фл[\s-]*студи[оя]|\bvst\b|\bdaw\b|синтезатор/iu, 'софт или оборудование'],
  [/(?<!\p{L})(?:туториал|tutorial|how[\s-]+to|basic functions|user interface|урок)(?!\p{L})/iu, 'формат урока'],
  [/(?<!\p{L})(?:обзор|review|распаковыч|распаковка|выводы|unboxing)(?!\p{L})/iu, 'формат обзора'],
  [/(?<!\p{L})(?:нарезка|летсплей|let'?s play|walkthrough|gameplay)(?!\p{L})/iu, 'формат ролика'],
  [/morning alarm/iu, 'возможный будильник'],
];

export function clean(rows: RawScrobble[], settings: Settings): Decision[] {
  const artistNorm = (r: RawScrobble) => key(artistName(r.artist));
  const resolveArtist = uniqueIds(rows, artistNorm, r => r.artistMbid);
  const artistId = (r: RawScrobble) => resolveArtist(artistNorm(r), r.artistMbid);
  const artistKey = (r: RawScrobble) => artistId(r) ? `id:${artistId(r)}` : `name:${artistNorm(r)}`;
  const version = (r: RawScrobble) => `${artistKey(r)}\u0000${key(trackName(r.track))}`;
  const own = ownMatcher(settings.aliases);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: settings.timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short',
  });
  const excludedArtists = new Set(settings.rules.artists);
  const excludedTracks = new Set(settings.rules.tracks);
  const restored = new Set(settings.rules.restored);
  const last = new Map<string, number>();
  const decisions: Decision[] = [];
  const chronology: Decision[] = [];
  for (const r of [...rows].sort((a, b) => a.uts - b.uts)) {
    const artistLabel = artistName(r.artist);
    const title = trackName(r.track);
    const trackLabel = settings.mergeVersions ? baseName(title) : title;
    const ruleArtist = artistNorm(r);
    const ruleTrack = `${ruleArtist}\u0000${key(title)}`;
    const identity = version(r);
    // Providers can assign a different MBID to the same named version on a different release.
    const versionKey = identity;
    const parts = Object.fromEntries(formatter.formatToParts(r.uts * 1000).map(p => [p.type, p.value]));
    const month = `${parts.year}-${parts.month}`;
    const track: Track = {
      ...r, artistMbid: artistId(r), artistKey: artistKey(r), artistLabel, trackLabel, versionKey, versionLabel: title, ruleArtist, ruleTrack,
      trackKey: settings.mergeVersions ? `${artistKey(r)}\u0000${key(trackLabel)}` : versionKey,
      month, day: `${month}-${parts.day}`, hour: Number(parts.hour), weekday: weekdays.indexOf(parts.weekday), own: own(r),
    };
    const d: Decision = { track, status: 'included' };
    decisions.push(d);
    const latest = last.get(versionKey);
    if (latest !== undefined && r.uts - latest < 15) {
      d.status = 'duplicate'; d.reason = `Повтор через ${r.uts - latest} сек.`;
      continue;
    }
    last.set(versionKey, r.uts);
    chronology.push(d);
    if (excludedArtists.has(ruleArtist) || excludedTracks.has(ruleTrack)) {
      d.status = 'manual'; d.reason = excludedArtists.has(ruleArtist) ? 'Артист в чёрном списке' : 'Трек в чёрном списке';
      continue;
    }
    if (restored.has(ruleTrack)) continue;
    const meta = `${key(r.artist)} ${key(r.track)}`;
    if (!artistLabel || !title || /^[()[\]{}.,\s\-_:]+$/u.test(title) || /^[()[\]{}.,\s\-_:]+$/u.test(artistLabel)
       || /(?:^|\s)в этом видео(?:\s|[,:.!]|$)/iu.test(meta)) {
      d.status = 'hidden'; d.reason = 'Пустые метаданные или служебная фраза';
      continue;
    }
    const signals = signalPatterns.filter(([p]) => p.test(meta)).map(([, label]) => label);
    const music = /(?<!\p{L})(?:cover|remix|ost|soundtrack|кавер|саундтрек)(?!\p{L})/iu.test(meta) || !!r.trackMbid;
    if (signals.length) {
      d.status = signals.length >= 2 && !music ? 'hidden' : 'review';
      d.reason = `Похоже на видео: ${signals.join(', ')}`;
    }
  }
  // Distinct short chapters in a contiguous three-entry window; overlapping windows share one group.
  let priorEnd = -1;
  let group = '';
  for (let i = 2; i < chronology.length; i++) {
    const batch = chronology.slice(i - 2, i + 1);
    const [a, b, c] = batch.map(d => d.track);
    if (c.uts - a.uts > 300 || a.artistKey !== b.artistKey || a.artistKey !== c.artistKey
       || new Set(batch.map(d => d.track.ruleTrack)).size !== 3
       || !batch.every(({ track: t }) => !t.artistMbid && !tidy(t.album) && trackName(t.track).split(/\s+/).length <= 4)) continue;
    if (i - 2 > priorEnd) group = a.id;
    priorEnd = i;
    for (const d of batch) {
      if (restored.has(d.track.ruleTrack) || d.status === 'manual') continue;
      d.group = group;
      if (d.status === 'included') {
        d.status = 'review'; d.reason = 'Серия коротких названий: возможно, главы видео';
      }
    }
  }
  return decisions;
}
