import { dayLabel, fmt } from './model';
import type { Analysis } from './stats';
import type { Listening } from './listening';

export type Badge = { title: string; note: string };
export function achievements(a: Analysis, stats: Listening) {
  const total = a.active.length;
  const night = a.hours.slice(0, 6).reduce((a, b) => a + b, 0);
  const nightPeak = night > 0 && night > Math.max(...[6, 12, 18].map(start => a.hours.slice(start, start + 6).reduce((a, b) => a + b, 0)));
  const repeat = a.dailyMarathon && a.dailyMarathon.count > 10 ? {
    title: 'День сурка', note: `${fmt(a.dailyMarathon.count)} раз подряд за день · ${dayLabel(a.dailyMarathon.track.day)}.`,
  } : undefined;
  const nightBadge = nightPeak ? {
    title: 'Ночной дозор у наушников', note: `${Math.round(night * 100 / total)}% скроблов между полуночью и шестью утра.`,
  } : undefined;
  const studio = a.own.length >= 50 || (a.own.length >= 15 && a.own.length / total >= .2)
    ? { title: 'Сам себе главный фанат', note: `И звукорежиссёр: ${fmt(a.own.length)} студийных скроблов.` } : undefined;
  const short = stats.shortVersionCount >= 3 || (stats.shortPlays >= 30 && stats.shortPlays / total >= .1)
    ? { title: 'ТикТок-концентрация', note: 'Зачем слушать три минуты, если всё понятно за сорок секунд?' } : undefined;
  return { repeat, night: nightBadge, studio, short };
}

function hash(value: string) {
  let result = 2166136261;
  for (const char of value) result = Math.imul(result ^ char.codePointAt(0)!, 16777619);
  return result >>> 0;
}

export function musicalAura(a: Analysis, range: string, seed: number): Badge {
  const total = a.active.length;
  const repeats = 1 - a.allTracks / total;
  const diversity = a.allArtists / Math.max(1, a.allTracks);
  const night = a.hours.slice(0, 6).reduce((a, b) => a + b, 0) / total;
  const pool = total < 10 ? [
    'Пилотный выпуск. Саундтрек уже найден, сюжет ещё впереди.',
    'Небольшой тираж. Зато ни одного лишнего скробла.',
  ] : night >= .35 ? (repeats >= .55 ? [
    'Полуночный репит. Пока город спал, припев отработал вторую смену.',
    'Ночной эфир. Один и тот же хит передавал приветы до рассвета.',
  ] : [
    'Радио после полуночи. Диджей меняет пластинки, пока город спит.',
    'Полуночный диск-жокей. После нуля эфир только разгоняется.',
  ]) : repeats >= .65 ? [
    'Культ припева. Кнопка «повторить» давно уже не кнопка, а принцип.',
    'Винил с любимой бороздкой. Менять дорожку пока не планируется.',
  ] : diversity >= .32 ? [
    'Коллекционер открытий. Плейлист больше похож на фестивальную афишу.',
    'Свободный вход. В твоих наушниках сегодня целый фестиваль.',
  ] : [
    'Редактор своего радио: новые имена в эфире, любимые — в ротации.',
    'Плейлист без дресс-кода. И новые, и старые знакомые проходят без очереди.',
  ];
  return { title: 'Музыкальная аура', note: pool[hash(`${seed}:${range}:${a.allArtists}:${a.allTracks}:${total}`) % pool.length] };
}
