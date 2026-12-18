import { fmt, type Metadata, type Track, type TrackLookup, type TrackMetadata } from './model';

export interface Preview {
  id: string;
  title: string;
  artist: string;
  url: string;
  cover?: string;
  related?: boolean;
  source?: 'deezer';
  expiresAt?: number;
}
export const previewCatalog = (preview?: Preview) => preview?.source === 'deezer' ? 'Deezer' : 'iTunes';
export const freshPreview = (preview?: Preview) => preview?.expiresAt && preview.expiresAt <= Date.now() + 10000 ? undefined : preview;

export interface QuizOption { id: string; label: string; detail?: string; preview?: Preview; lookup?: TrackLookup; cover?: string }
export interface QuizQuestion { id: string; title: string; options: QuizOption[]; correct?: string }
export interface QuizRound {
  questions: readonly QuizQuestion[];
  answers: (string | null)[];
  step: number;
  done: boolean;
}

export function makeQuestion(id: string, title: string, ranked: readonly QuizOption[], seed: number): QuizQuestion {
  const [winner, ...others] = ranked;
  if (!winner) return { id, title, options: [] };
  let state = (seed ^ [...id].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 31), 0)) >>> 0;
  const shuffle = (items: QuizOption[]) => {
    for (let i = items.length - 1; i > 0; i--) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const j = state % (i + 1);
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  };
  const unique = [...new Map(others.filter(x => x.id !== winner.id).map(x => [x.id, x])).values()];
  return { id, title, correct: winner.id, options: shuffle([winner, ...shuffle(unique).slice(0, 2)]) };
}

export function quizVerdict(round: QuizRound) {
  const max = round.questions.filter(q => q.correct !== undefined).length;
  const correct = round.questions.filter((q, i) => q.correct !== undefined && q.correct === round.answers[i]).length;
  return {
    correct, max,
    line: max === 0 ? 'Пока нечего угадывать.' : correct === max ? 'Знаешь свой вкус наизусть.'
      : correct >= 2 ? 'Почти угадал!' : 'Полный склероз — сейчас всё напомним!',
  };
}

export function timeComparisons(minutes: number) {
  const m = Number.isFinite(minutes) ? Math.max(0, minutes) : 0;
  const measurement = (unit: number) => m === 0 ? '0' : m < unit ? `< 1` : fmt(Math.round(m / unit));
  const days = m / 1440;
  const daysLabel = m > 0 && days < .05 ? '< 0,1' : new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: 1, maximumFractionDigits: 1,
  }).format(days);
  return [
    { label: 'Перелёты через океан', value: measurement(480),
      note: m < 480 ? 'Ещё не долетели, а саундтрек уже готов.' : m >= 15000 ? 'У авиакомпании закончились бонусные мили.' : 'По 8 часов. Окно у тебя, пульт тоже.' },
    { label: 'Поездки через весь город', value: measurement(45),
      note: m < 90 ? '45 минут на маршрут — не пропусти свою станцию.' : m >= 9000 ? 'Тебя уже узнают по шагам на эскалаторе.' : 'По 45 минут. Пересадки считаем частью тура.' },
    { label: 'Порции пельменей', value: measurement(7),
      note: m < 7 ? 'Вода только закипает.' : m >= 3500 ? 'Это уже общепит. Осталось придумать вывеску.' : '7 минут у плиты. Плейлист вместо таймера.' },
    { label: 'Сутки непрерывной музыки', value: daysLabel,
      note: days < 1 ? 'На сон ещё осталось время.' : days >= 14 ? 'Календарь подозревает, что у тебя тур.' : 'Без сна и пауз. На практике лучше с перерывами.' },
  ];
}

export function trackLookup(t: Track): TrackLookup {
  return { key: t.versionKey, artistKey: t.artistKey, artist: t.artistLabel, title: t.versionLabel, album: t.album };
}
export function resolvedPreview(track: TrackLookup, meta?: TrackMetadata): Preview | undefined {
  if (!meta?.previewUrl) return;
  return freshPreview({ id: track.key, title: meta.mediaTitle ?? track.title, artist: meta.mediaArtist ?? track.artist,
    url: meta.previewUrl, cover: meta.artworkUrl, ...(meta.mediaVersion === 'related' ? { related: true } : {}),
    ...(meta.previewSource === 'deezer' ? { source: 'deezer' } : {}),
    ...(meta.previewExpiresAt ? { expiresAt: meta.previewExpiresAt } : {}) });
}
export function trackPreview(t: Track, metadata: Metadata): Preview | undefined {
  return resolvedPreview(trackLookup(t), metadata.tracks[t.versionKey]);
}

export function recapMedia(plays: Track[], data: Metadata) {
  const versions = new Map<string, { track: Track; count: number }>();
  for (const t of plays) {
    if (!data.tracks[t.versionKey]?.artworkUrl && !data.tracks[t.versionKey]?.previewUrl) continue;
    const entry = versions.get(t.versionKey) ?? { track: t, count: 0 };
    entry.count++;
    versions.set(t.versionKey, entry);
  }
  const ranked = [...versions.values()].sort((a, b) => b.count - a.count || a.track.versionKey.localeCompare(b.track.versionKey));
  const covers = new Map<string, string>();
  const previews = new Map<string, Preview>();
  for (const { track } of ranked) {
    const cover = data.tracks[track.versionKey]?.artworkUrl;
    if (cover && !covers.has(track.trackKey)) covers.set(track.trackKey, cover);
    const preview = trackPreview(track, data);
    if (preview && !previews.has(track.trackKey)) previews.set(track.trackKey, preview);
  }
  return { covers, previews };
}

export function fanTier(plays: number) {
  if (plays >= 300) return 'Топ 0,5%';
  if (plays >= 100) return 'Топ 2%';
  if (plays >= 50) return 'Топ 5%';
  if (plays >= 25) return 'Топ 10%';
  if (plays >= 10) return 'Топ 25%';
  return 'На радаре';
}

export function quizOptions(vibe: { label: string; value: number }[], seed: number) {
  const sorted = [...vibe].sort((a, b) => b.value - a.value);
  const chosen = sorted.slice(0, 3);
  if (sorted[2].value === sorted[0].value && sorted[3].value !== sorted[0].value) chosen[2] = sorted[3];
  const offset = seed % chosen.length;
  return [...chosen.slice(offset), ...chosen.slice(0, offset)].map(({ label, value }) =>
    ({ label, correct: value === sorted[0].value, result: `${fmt(value)} скроблов` }));
}
