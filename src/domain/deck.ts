import { achievements, musicalAura, type Badge } from './achievements';
import { genreStats, scenes } from './genres';
import { listeningStats, shortMinPlays } from './listening';
import { dayLabel, emptyMetadata, fmt, monthLabel, periodLabel, type Metadata, type Period, type Settings, type TrackLookup } from './model';
import { fanTier, makeQuestion, quizOptions, recapMedia, timeComparisons, trackLookup, trackPreview, type Preview, type QuizQuestion } from './recap';
import type { Analysis, Ranked } from './stats';

export type Theme = 'lime' | 'purple' | 'orange' | 'pink' | 'blue' | 'cream' | 'studio';
type Base = { id: string; label: string; title: string; caption?: string; theme: Theme; badge?: Badge; preview?: Preview };
export type Entry = { label: string; value: string; note?: string; detail?: string; cover?: string };
export type Favorite = { month: string; artist?: Entry; track?: Entry };
export type Pad = { label: string; theme: Theme; title?: string; artist?: string; count?: number; cover?: string; preview?: Preview; lookup?: TrackLookup };
export type Slide = Base & (
  | { kind: 'number'; value: string; unit: string; cover?: string }
  | { kind: 'ranking'; entries: Entry[] }
  | { kind: 'grid'; cells: number[]; columns: number; caption: string; headers?: string[] }
  | { kind: 'heat'; cells: number[][]; labels: string[] }
  | { kind: 'pair'; entries: [Entry, Entry] }
  | { kind: 'compare'; bars: { label: string; value: number }[]; percent?: boolean }
  | { kind: 'studio'; value: string; unit: string; wave: number[] }
  | { kind: 'poster'; entries: Entry[] }
  | { kind: 'tower'; entries: Entry[] }
  | { kind: 'fans'; entries: Entry[] }
  | { kind: 'favorites'; entries: Favorite[] }
  | { kind: 'quiz'; options: ReturnType<typeof quizOptions>; peaks: string[] }
  | { kind: 'musicQuiz'; questions: QuizQuestion[] }
  | { kind: 'pads'; pads: Pad[] }
);

const week = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const parts = ['Ночью', 'Утром', 'Днём', 'Вечером'];
const hours = (array: number[], start: number, end: number) => array.slice(start, end).reduce((a, b) => a + b, 0);
const num = (n: number) => fmt(n);
const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;
const hoursAtPeak = (h: number[]) => h.flatMap((n, i) => n > 0 && n === Math.max(...h) ? [hourLabel(i)] : []);
const percent = (n: number, total: number) => total ? Math.round(100 * n / total) : 0;
const delta = (value: number, prev: number) => {
  if (!prev) return value ? 'с нуля' : '0%';
  const p = Math.round((value - prev) * 100 / prev);
  return `${p > 0 ? '+' : ''}${fmt(p)}%`;
};
const rank = (rows: Ranked[]): Entry[] => rows.slice(0, 5).map(r => ({ label: r.label, note: r.note, value: num(r.value) }));

export function buildDeck(a: Analysis, p: Period, s: Settings, metadata: Metadata = emptyMetadata, auraSeed = 0): Slide[] {
  if (!a.active.length) return [];
  const full = a.active.length;
  const music = a.music.length;
  const chosen = music ? a.music : a.active;
  const g = genreStats(chosen, metadata);
  const own = a.own.length;
  const range = periodLabel(p);
  const time = listeningStats(a, s, metadata);
  const media = recapMedia(a.active, metadata);
  const mainHit = time.mainTracks[0];
  const artistHit = a.tracks.find(t => t.key.startsWith(`${a.artists[0]?.key}\0`));
  const versionCounts = new Map<string, { count: number; lookup: TrackLookup }>();
  const groups = new Map<string, { count: number; lookup: TrackLookup }>();
  for (const t of chosen) {
    const row = versionCounts.get(t.versionKey) ?? { count: 0, lookup: trackLookup(t) };
    if (!row.lookup.album && t.album) row.lookup.album = t.album;
    row.count++;
    versionCounts.set(t.versionKey, row);
    if (row.count > (groups.get(t.trackKey)?.count ?? 0)) groups.set(t.trackKey, row);
  }
  const optionMedia = (key?: string) => {
    const preview = key ? media.previews.get(key) : undefined;
    const lookup = (preview ? versionCounts.get(preview.id)?.lookup : undefined) ?? (key ? groups.get(key)?.lookup : undefined);
    return { preview, lookup, cover: key ? media.covers.get(key) : undefined };
  };
  const questions = [
    makeQuestion('artist', 'Кто занял 1-е место среди артистов?', a.artists.slice(0, 10).map(r => ({
      id: r.key, label: r.label, detail: `${num(r.value)} скроблов`,
      ...optionMedia(a.tracks.find(t => t.key.startsWith(`${r.key}\0`))?.key),
    })), auraSeed),
    makeQuestion('genre', s.genres ? 'Какой конкретный жанр победил в твоей башне?' : 'Какой конкретный жанр стал главным?',
      g.trackGenres.map(([label, count]) => ({
        id: label, label, detail: `${num(count)} уникальных треков`,
        ...optionMedia((music ? a.tracks : a.ownTracks).find(t => g.genreKeys.get(label)?.has(t.key))?.key),
      })), auraSeed),
    makeQuestion('track', 'Какой трек ты гонял чаще всего?', time.mainTracks.slice(0, 10).map(r => ({
      id: r.key, label: r.label, detail: `${r.note} · ${num(r.value)}×`, ...optionMedia(r.key),
    })), auraSeed),
  ];
  const coverFor = (id: string) => metadata.tracks[id]?.artworkUrl;
  const badges = achievements(a, time);
  const minutes = (ms: number) => `≈ ${num(Math.round(ms / 60000))}`;
  const asHours = (ms: number) => {
    const min = Math.round(ms / 60000);
    return min >= 60 ? `≈ ${fmt(Math.floor(min / 60))} ч ${min % 60} мин` : `${minutes(ms)} мин`;
  };
  const seconds = (ms: number) => `${fmt(ms / 1000)} с`;
  const shortTime = (ms: number) => ms >= 60000 ? `${fmt(Math.floor(ms / 60000))} мин ${seconds(ms % 60000)}` : seconds(ms);
  const peak = a.dayPairs[0];
  const peakCount = peak[1];
  const dayTies = a.dayPairs.filter(([, count]) => count === peakCount);
  const peakMonths = [...a.monthly].sort((a, b) => b.count - a.count);
  const first = a.active[0];
  const last = a.active.at(-1)!;
  const vibe = parts.map((label, i) => ({ label, value: hours(a.hours, i * 6, i * 6 + 6) }));
  const maximum = Math.max(...vibe.map(d => d.value));
  const peakHours = hoursAtPeak(a.hours);
  const calendarMonth = peak[0].slice(0, 7);
  const favorites = a.monthly.map((m): Favorite => ({
    month: monthLabel(m.month),
    artist: m.artist ? { label: m.artist.label, value: `${num(m.artist.value)}×` } : undefined,
    track: m.leader ? { label: m.leader.label, note: m.leader.note, value: `${num(m.leader.value)}×`,
      cover: m.versionKeys.map(coverFor).find(Boolean) } : undefined,
  }));
  const rankedTracks = rank(time.mainTracks).map((entry, i) => ({ ...entry, cover: media.covers.get(time.mainTracks[i].key) }));
  const slides: Slide[] = [
    { id: 'minutes', kind: 'number', label: '01 / НАЧАЛО', title: 'Твой период в музыке', value: minutes(time.totalMs), unit: 'минут в наушниках', theme: 'lime',
      caption: `${range} · ${time.knownPlays ? `каталожная длина для ${num(time.knownPlays)} из ${num(full)} скроблов` : 'только оценка'}${time.knownPlays < full ? ` · прочие по ${fmt(s.minutes)} мин` : ''}` },
    { id: 'time-scale', kind: 'ranking', label: 'ИЗ НАУШНИКОВ В МИР', title: 'Минуты в масштабе', entries: timeComparisons(time.totalMs / 60000),
      theme: 'orange', caption: 'Шуточные эквиваленты по оценке времени прослушивания' },
    { id: 'plays', kind: 'number', label: 'В БЕСКОНЕЧНОМ ПЛЕЙЛИСТЕ', title: 'Нажал на play', value: num(full), unit: 'прослушиваний', theme: 'purple', caption: 'По очищенной истории Last.fm' },
    { id: 'unique-artists', kind: 'number', label: 'КРУГОЗОР', title: 'Голоса в наушниках', value: num(a.allArtists), unit: 'уникальных артистов', theme: 'orange', caption: 'С учётом собственной музыки' },
    { id: 'unique-tracks', kind: 'number', label: 'КРУГОЗОР', title: 'Не всё на повторе', value: num(a.allTracks), unit: 'уникальных треков', theme: 'blue',
      caption: s.mergeVersions ? 'Версии объединены' : 'Разные версии считаются отдельно' },
    { id: 'music-quiz', kind: 'musicQuiz', label: 'ТРИ ВОПРОСА ПЕРЕД ТОПАМИ', title: 'Музыкальный квиз', questions, theme: 'purple',
      caption: 'Ответы раскрываются сразу. Если найдено превью, можно услышать трек.' },
    ...(music ? [
      { id: 'artists', kind: 'ranking', label: 'ГЛАВНЫЕ ИМЕНА', title: 'Топ артистов', entries: rank(a.artists), theme: 'pink', caption: 'По числу прослушиваний · без своих релизов' },
      { id: 'fan-club', kind: 'fans', label: 'ИМЕННОЙ ФАН-КЛУБ', title: 'Твой статус в топе артистов', theme: 'purple',
        entries: a.artists.slice(0, 5).map(r => {
          const profile = metadata.artistProfiles?.[r.key];
          return {
            label: r.label, value: fanTier(r.value), cover: profile?.artworkUrl,
            note: `${num(r.value)} твоих скроблов`,
            detail: profile?.listeners ? `${num(profile.listeners)} слушателей на Last.fm` : undefined,
          };
        }), caption: 'Проценты — условные уровни по твоим скроблам, не реальный мировой рейтинг' },
      ...(mainHit ? [
        { id: 'tracks', kind: 'ranking', label: 'НА ПОВТОРЕ', title: 'Топ-5 треков', entries: rankedTracks, theme: 'lime',
          caption: time.mainTracks !== a.tracks ? 'Без своих релизов и участников «Короткого метра»' : 'По числу прослушиваний · без своих релизов' },
        { id: 'track-spotlight', kind: 'number', label: 'ГЛАВНЫЙ ХИТ', title: 'Трек № 1', value: `${num(mainHit.value)}×`, unit: mainHit.label, theme: 'orange',
          cover: media.covers.get(mainHit.key), preview: media.previews.get(mainHit.key), caption: mainHit.note },
      ] satisfies Slide[] : []),
      { id: 'one-artist', kind: 'number', label: 'НАКРУЧЕНО ЛЮБОВЬЮ', title: 'Твой артист № 1', value: `${percent(a.artists[0].value, music)}%`, unit: a.artists[0].label, theme: 'purple',
        cover: metadata.artistProfiles?.[a.artists[0].key]?.artworkUrl ?? (artistHit ? media.covers.get(artistHit.key) : undefined),
        preview: artistHit ? media.previews.get(artistHit.key) : undefined, caption: 'Доля всех прослушиваний чужой музыки' },
      { id: 'loyalty', kind: 'number', label: 'КЭФ ОДНОЛЮБА', title: 'Свои пять любимых', value: `${percent(time.topFiveMs, time.totalMs)}%`, unit: 'времени — топу артистов', theme: 'orange',
        caption: 'Оценка: топ-5 чужих артистов / всё музыкальное время, включая своё' },
    ] satisfies Slide[] : []),
    ...(s.separateShort && time.short.length ? [{
      id: 'short-tracks', kind: 'ranking', label: 'СПРИНТЕРЫ ПЕРИОДА', title: 'Короткий метр', theme: 'orange',
      entries: time.short.slice(0, 5).map(r => ({
        label: r.track.versionLabel, value: `${num(r.count)}×`, note: r.track.artistLabel,
        detail: r.durationMs ? `${seconds(r.durationMs)} за трек · ${shortTime(r.count * r.durationMs)} всего`
          : 'Ручная отметка · точная длина < 1 мин не подтверждена',
      })),
      caption: `Меньше минуты · от ${shortMinPlays} скроблов или ручная отметка`, badge: badges.short,
    }] satisfies Slide[] : []),
    { id: 'bookends', kind: 'pair', label: 'ОТ И ДО', title: 'Первая и последняя нота', theme: 'cream', entries: [
      { label: 'С чего всё началось', value: first.versionLabel, note: `${first.artistLabel} · ${dayLabel(first.day)}`, cover: coverFor(first.versionKey) },
      { label: 'На чём остановились', value: last.versionLabel, note: `${last.artistLabel} · ${dayLabel(last.day)}`, cover: coverFor(last.versionKey) },
    ] },
    { id: 'average', kind: 'number', label: 'ПРИВЫЧКА', title: 'Твой обычный день', value: num(Math.round(full / a.dayPairs.length * 10) / 10),
      unit: 'скроблов в день с музыкой', theme: 'pink', caption: 'Дни без прослушиваний не входят в среднее' },
    { id: 'monthly-favorites', kind: 'favorites', label: 'ХИТ-ПАРАД ПО МЕСЯЦАМ', title: 'Любимчики месяцев', theme: 'blue',
      entries: favorites, caption: 'Самые частые артист и трек каждого месяца · без своих релизов' },
    { id: 'months', kind: 'compare', label: 'ДИНАМИКА', title: a.monthly.length === 1 ? 'По дням месяца' : 'По месяцам', theme: 'lime',
      bars: a.monthly.length === 1 ? a.calendar[calendarMonth].filter(n => n >= 0).map((value, i) => ({ label: `${i + 1}`, value }))
        : a.monthly.map(m => ({ label: monthLabel(m.month), value: m.count })),
      caption: 'Количество прослушиваний' },
    { id: 'phases', kind: 'pair', label: 'СРАВНЕНИЕ ПЕРИОДОВ', title: a.phases.length ? 'Начало vs финал' : 'Треки vs повторы', theme: 'purple',
      entries: a.phases.length ? [{ label: 'Первая половина', value: num(a.phases[0]), note: 'прослушиваний' }, { label: 'Вторая половина', value: num(a.phases[1]), note: 'прослушиваний' }]
        : [{ label: 'Уникальные треки', value: num(a.allTracks) }, { label: 'Повторные прослушивания', value: num(full - a.allTracks) }], caption: a.phases.length ? 'Половины календарного диапазона, доступного в истории' : undefined },
    { id: 'calendar', kind: 'grid', label: 'КАЛЕНДАРЬ', title: 'Месяц в квадратиках', theme: 'orange', cells: a.calendar[calendarMonth], columns: 7, headers: week,
      caption: `${monthLabel(calendarMonth)} · месяц с самым активным днём` },
    { id: 'heat', kind: 'heat', label: '7 ДНЕЙ × 24 ЧАСА', title: 'Тепловая карта', cells: a.heat, labels: week, theme: 'blue', caption: `Ярче = больше скроблов · ${s.timeZone}` },
    { id: 'rhythm-quiz', kind: 'quiz', label: 'МУЗЫКАЛЬНАЯ ВИКТОРИНА', title: 'Угадай свой ритм', theme: 'cream',
      options: quizOptions(vibe, auraSeed), peaks: vibe.filter(d => d.value === maximum).map(d => d.label.toLowerCase()),
      caption: 'Где у тебя было больше всего скроблов?' },
    { id: 'vibe', kind: 'compare', label: 'ЧЕТЫРЕ ВРЕМЕНИ СУТОК', title: 'Твой ритм дня', bars: vibe, theme: 'pink',
      caption: `Больше всего ${vibe.filter(d => d.value === maximum).map(d => d.label.toLowerCase()).join(' и ')}`, badge: badges.night },
    { id: 'peak-hour', kind: 'number', label: 'ЗОЛОТОЙ ЧАС', title: 'Громче всего', value: peakHours[0], unit: 'самый активный час', theme: 'purple',
      caption: peakHours.length > 1 ? `${peakHours.slice(0, 5).join(', ')}${peakHours.length > 5 ? ` и ещё ${peakHours.length - 5}` : ''} — одинаковый пик` : `${fmt(Math.max(...a.hours))} скроблов · начало часа` },
    { id: 'busy-day', kind: 'number', label: 'ДЕНЬ-РЕКОРДСМЕН', title: 'Целый день с музыкой', value: num(peakCount), unit: 'прослушиваний за день', theme: 'lime',
      caption: dayTies.length > 1 ? `${dayLabel(peak[0])} и ещё ${fmt(dayTies.length - 1)} с тем же результатом` : dayLabel(peak[0]) },
    { id: 'weekday', kind: 'compare', label: 'РИТМ НЕДЕЛИ', title: 'Как звучит неделя', bars: week.map((label, i) => ({ label, value: a.weekday[i] })), theme: 'blue',
      caption: 'Сумма скроблов по дням недели' },
    { id: 'weekend', kind: 'pair', label: 'ПОНЕДЕЛЬНИК VS СУББОТА', title: 'Будни и выходные', theme: 'orange', entries: [
      { label: 'Будни', value: `${percent(hours(a.weekday, 0, 5), full)}%`, note: 'всех скроблов' },
      { label: 'Выходные', value: `${percent(hours(a.weekday, 5, 7), full)}%`, note: 'всех скроблов' },
    ], caption: 'Без поправки на число дней в каждой группе' },
    { id: 'streak', kind: 'number', label: 'БЕЗ ПРОПУСКОВ', title: 'Музыкальный стрик', value: num(a.streak.count), unit: 'дней подряд', theme: 'cream',
      caption: a.streak.start === a.streak.end ? dayLabel(a.streak.start) : `${dayLabel(a.streak.start)} — ${dayLabel(a.streak.end)}` },
    { id: 'repeat', kind: 'number', label: 'РЕПИТ-РЕКОРД', title: 'Заело пластинку', value: num(a.marathon!.count), unit: 'скроблов одного трека подряд', theme: 'pink',
      caption: `${a.marathon!.track.artistLabel} — ${a.marathon!.track.trackLabel} · без другого трека между ними`, badge: badges.repeat },
    { id: 'forgotten', kind: 'ranking', label: 'НА ПОЛКЕ', title: 'Забытые хиты', theme: 'cream',
      entries: a.forgotten.length ? rank(a.forgotten) : [{ label: 'Не нашлось', value: '—', note: 'Нет треков, которые подходят под правило' }],
      caption: 'От 2 скроблов в первой трети периода и ни одного в последней · без своих релизов' },
    { id: 'busiest-month', kind: 'number', label: 'МАКСИМУМ', title: 'Самый громкий месяц', value: num(peakMonths[0].count), unit: 'прослушиваний за месяц', theme: 'orange',
      caption: monthLabel(peakMonths[0].month) },
  ];
  if (badges.short && !(s.separateShort && time.short.length)) {
    const slide = slides.find(s => s.id === 'unique-tracks');
    if (slide) slide.badge = badges.short;
  }
  const discovery = a.calendarYear?.discoveries;
  if (discovery) {
    const entries: Entry[] = rank(discovery.artists).map(r => ({ ...r, note: 'Новый артист · скроблы' }));
    if (discovery.track) entries.push({ label: discovery.track.label, value: num(discovery.track.value), note: `Главный новый трек · ${discovery.track.note}` });
    slides.push({
      id: 'discoveries', kind: 'ranking', label: 'ВПЕРВЫЕ В ЭТОМ ГОДУ', title: 'Новые открытия', theme: 'pink',
      entries: entries.length ? entries : [{ label: 'В этот раз — знакомые имена', value: '—', note: 'В доступной истории нет подходящих новых записей' }],
      caption: discovery.earlierHistory ? 'Ноль скроблов во всей загруженной истории до 1 января' : 'В июле–декабре, но ни разу в январе–июне загруженного года',
    });
  }
  const prior = a.calendarYear?.previous;
  if (prior) {
    const priorMs = prior.versions.reduce((n, [id, count]) => n + (metadata.tracks[id]?.durationMs || s.minutes * 60000) * count, 0);
    const currentMin = Math.round(time.totalMs / 60000);
    const priorMin = Math.round(priorMs / 60000);
    const leader = a.artists[0];
    const held = !!leader && leader.key === prior.topArtist?.key;
    slides.push({ id: 'yoy', kind: 'ranking', label: `${p.value} VS ${prior.year}`, title: 'Год к году', theme: 'orange', entries: [
      { label: 'Минут в музыке ≈', value: delta(time.totalMs, priorMs), note: `${num(priorMin)} → ${num(currentMin)} мин` },
      { label: 'Уникальные артисты', value: delta(a.allArtists, prior.uniqueArtists), note: `${num(prior.uniqueArtists)} → ${num(a.allArtists)}` },
      { label: held ? 'Артист № 1 удержал трон' : 'Артист № 1', value: held ? '=' : '→', note: held ? leader.label : `${prior.topArtist?.label ?? '—'} → ${leader?.label ?? '—'}` },
      ...(s.aliases.trim() ? [{ label: 'Свои треки в студии', value: delta(own, prior.own), note: `${num(prior.own)} → ${num(own)} скроблов` }] : []),
    ], caption: `${prior.year} → ${p.value} · по загруженной истории; неизвестные длины оцениваются одинаково` });
  }
  const [city, cityNote] = g.city;
  const leading = g.top[0]?.[0];
  const traits = g.moods.map(m => ({ label: m.label, value: percent(m.value, g.weightedMood) }));
  const vibeLeader = [...g.moods].sort((a, b) => b.value - a.value)[0];
  slides.push(
    { id: 'moods', kind: 'compare', label: 'МАТРИЦА НАСТРОЕНИЙ', title: 'Вайб периода', theme: 'pink', percent: true, bars: traits,
      caption: g.weightedMood ? `Теги, био и слова в названиях · классифицировано ${percent(g.weightedMood, chosen.length)}% скроблов`
        : 'В тегах и названиях не хватило признаков, чтобы определить настроение' },
    { id: 'mood-pads', kind: 'pads', label: 'ДИДЖЕЙ-ПУЛЬТ НАСТРОЕНИЯ', title: 'Собери свой вайб', theme: 'studio',
      pads: g.moods.map((m, i): Pad => {
        const track = m.lead?.track;
        return {
          label: ['Энергия', 'Ночной чилл', 'Меланхолия', 'Хаос'][i],
          theme: (['orange', 'blue', 'purple', 'lime'] as const)[i],
          ...(track ? { title: track.versionLabel, artist: track.artistLabel, count: m.lead.count,
            cover: coverFor(track.versionKey), preview: trackPreview(track, metadata), lookup: trackLookup(track) } : {}),
        };
      }), caption: 'Нажми на пэд: карточка сменит цвет и покажет лидера этого настроения' },
    { id: 'city', kind: 'pair', label: 'ИНДЕКС АНДЕГРАУНДА', title: 'Твой звуковой город', theme: 'blue', entries: [
      { label: 'Треков из нишевых сцен', value: `${percent(g.niche, g.unique)}%`, note: 'Оценка по жанрам и названиям, не по популярности' },
      { label: 'Музыкальная ассоциация', value: city, note: cityNote },
    ], caption: 'Город — ассоциация со звучанием, не геолокация' },
  );
  const character = s.aliases.trim() && (own >= 100 || (own >= 15 && own / full >= .2)) ? ['Студийный перфекционист', `${num(own)} собственных скроблов. Даже на отдыхе — проверка микса.`]
    : s.separateShort && time.short.length ? ['Спринтер-репитер', `${num(time.short[0].count)} повторов твоего самого частого короткого трека.`]
    : badges.night && leading === scenes.games ? ['Ночной архивариус саундтреков', 'Плейлист — как сохранение игры, к которому возвращаются после полуночи.']
    : badges.night ? ['Диджей ночной смены', 'От полуночи до шести наушники были особенно заняты.']
    : leading === scenes.games ? ['Архивариус саундтреков', 'Каждая прогулка — отдельный уровень, каждый уровень — со своей музыкой.']
    : g.niche / Math.max(1, g.unique) >= .5 ? ['Куратор подпольного радио', 'Редкие сцены и независимые находки занимают больше половины коллекции.']
    : ['Редактор своего эфира', `У каждого настроения своя полка. Артистов в этом периоде: ${num(a.allArtists)}.`];
  slides.push({ id: 'archetype', kind: 'pair', label: 'ПЕРСОНАЛЬНЫЙ ТИТУЛ', title: 'Музыкальный архетип', theme: 'purple', entries: [
    { label: 'Твой титул', value: character[0], note: character[1] },
    { label: 'По каким следам', value: g.weightedMood ? vibeLeader.label : `${num(a.allTracks)} треков`, note: leading },
  ] });
  if (s.genres && g.top.length) slides.push(
    { id: 'genres', kind: 'ranking', label: 'ЗВУКОВАЯ ПАЛИТРА', title: 'Главный жанр', theme: 'purple',
      entries: g.top.slice(0, 5).map(([label, count]) => ({ label, value: `${percent(count, chosen.length)}%` })),
      caption: `Каталожные теги и био для ${percent(g.covered, chosen.length)}% скроблов · остальные по названиям` },
    { id: 'genre-months', kind: 'ranking', label: 'ЖАНРЫ ПО МЕСЯЦАМ', title: 'Жанр месяца', theme: 'blue',
      entries: g.months.map(m => ({ label: m.name, value: monthLabel(m.month), note: `${percent(m.count, m.total)}% скроблов · ${percent(m.covered, m.total)}% каталожных совпадений` })),
      caption: 'Общий «Андеграунд и инди» пропускаем, если в месяце есть конкретный жанр' },
    ...(g.trackGenres.length ? [{ id: 'genre-tower', kind: 'tower', theme: 'cream', label: 'ТОП ИНТЕРЕСОВ', title: 'Башня жанров',
      entries: g.trackGenres.slice(0, 5).map(([label, total]) => ({
        label, value: `${percent(total, g.unique)}%`, note: `${num(total)} трек.` }),
      ), caption: 'Доли уникальных треков · в башне только конкретные жанры' } satisfies Slide] : []),
  );
  if (own) {
    const peaks = hoursAtPeak(a.ownHours);
    slides.push(
      { id: 'studio-time', kind: 'studio', label: 'STUDIO / 01', title: 'Режим автора', value: asHours(time.ownMs), unit: `${num(own)} своих прослушиваний`,
        wave: a.ownHours, theme: 'studio', caption: `Включая фиты и ремиксы · известна длина ${num(time.ownKnownPlays)} из ${num(own)} скроблов`, badge: badges.studio },
      { id: 'studio-tracks', kind: 'ranking', label: 'STUDIO / 02', title: 'Демки на репите', entries: rank(a.ownTracks), theme: 'studio', caption: 'Топ собственных треков и коллабораций' },
      { id: 'studio-hours', kind: 'studio', label: 'STUDIO / 03', title: 'Когда тестил демки', value: peaks[0], unit: 'пиковый час по скроблам', wave: a.ownHours, theme: 'studio',
        caption: peaks.length > 1 ? `${peaks.slice(0, 5).join(', ')}${peaks.length > 5 ? ` и ещё ${peaks.length - 5}` : ''} · одинаковый пик` : s.timeZone },
    );
  }
  slides.push({ id: 'poster', kind: 'poster', label: 'ИТОГОВЫЙ ПОСТЕР', title: 'Моя перемотка', theme: 'lime', caption: range,
    badge: musicalAura(a, range, auraSeed), entries: [
    { label: 'Минут в музыке', value: minutes(time.totalMs) },
    { label: 'Скроблов', value: num(full) },
    ...(music ? [{ label: 'Артист № 1', value: a.artists[0].label }] : []),
    ...(time.mainTracks.length ? [{ label: 'Трек № 1', value: time.mainTracks[0].label }] : []),
    ...(own ? [{ label: 'В студии', value: asHours(time.ownMs) }] : []),
    { label: 'Пиковый час', value: peakHours[0] },
  ] });
  const pool = (music ? time.mainTracks : a.ownTracks).slice(0, 15).flatMap(r => {
    const preview = media.previews.get(r.key);
    return preview ? [preview] : [];
  });
  const hash = (id: string) => [...id].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0, auraSeed ^ 2166136261);
  pool.sort((x, y) => hash(x.id) - hash(y.id));
  return slides.map((slide, i) => ['one-artist', 'track-spotlight', 'mood-pads', 'music-quiz'].includes(slide.id)
    ? slide : { ...slide, preview: pool.length ? pool[i % pool.length] : undefined });
}
