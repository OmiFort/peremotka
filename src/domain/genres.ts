import type { Metadata, Track } from './model';
import { apiArtist, catalogKey, simpleArtist } from './catalogNames';

export const scenes = {
  games: 'BGM и игровые саундтреки', breakcore: 'Брейккор и DnB', chip: 'Чиптюн и ретро-синтез',
  phonk: 'Фонк', ambient: 'Эмбиент и атмосфера', remixes: 'Ремиксы и эдиты', covers: 'Каверы и аранжировки',
  demos: 'Демки и скетчи', doujin: 'Додзин / Азиатская инди-сцена', underground: 'Андеграунд и инди',
  glitch: 'Гиперпоп и глитч', indiePop: 'Инди-поп', altRock: 'Альтернативный рок',
  experimentalRap: 'Экспериментальный рэп', garage: 'UK garage и бас', techno: 'Клубная электроника',
  retroWave: 'Синтвейв и ретровейв', dream: 'Шугейз и дрим-поп', bedroom: 'Лоу-фай и чиллхоп',
  rockMetal: 'Рок и метал', instrumental: 'Инструментал и джаз',
  russianRap: 'Русскоязычный рэп', russianPop: 'Русскоязычный поп', russianIndie: 'Русскоязычное инди',
  russianElectronic: 'Русскоязычная электроника',
} as const;
const detailed: [string, RegExp][] = [
  [scenes.glitch, /\b(?:hyper[\s-]*pop|glitch(?:[\s-]*(?:pop|core|hop))?|digicore|nightcore|bubblegum bass|deconstructed club|pc music)\b|гиперпоп/iu],
  [scenes.experimentalRap, /\b(?:(?:experimental|abstract|industrial|underground|alternative|cloud|noise)[\s-]+(?:rap|hip[\s-]*hop)|plugg|pluggnb|jerk rap|rage rap)\b/iu],
  [scenes.dream, /\b(?:shoegaze|dream[\s-]*pop|nugaze|dreamcore|noise pop)\b/iu],
  [scenes.bedroom, /\b(?:bedroom[\s-]*pop|lo[\s-]*fi|chillhop|beats|study(?: music)?)\b|лоу[\s-]*фай/iu],
  [scenes.indiePop, /\b(?:indie[\s-]*pop|twee pop|jangle pop|chamber pop|indietronica)\b|инди[\s-]*поп/iu],
  [scenes.altRock, /\b(?:(?:alternative|alt|indie|post)[\s-]+rock|grunge|britpop|midwest emo|math rock)\b|^alternative\s*[,/]\s*(?:music\s*[,/]\s*)?rock\b/iu],
  [scenes.garage, /\b(?:uk[\s-]*(?:garage|bass)|2[\s-]*step|future garage|breakbeat|dubstep|grime)\b/iu],
  [scenes.retroWave, /\b(?:synth[\s-]*wave|vapor[\s-]*wave|outrun|retro[\s-]*wave|cyber(?:[\s-]*punk)?|future funk|seapunk|mallsoft|darksynth)\b|синтвейв/iu],
];
const broadSemantic: [string, RegExp][] = [
  [scenes.rockMetal, /\b(?:metal|rock|punk|grunge|core|hardcore|metalcore|post-hardcore|deathcore|djent|grindcore)\b|(?<!\p{L})(?:рок|панк|метал|металл|гранж)(?!\p{L})/iu],
  [scenes.techno, /\b(?:house|techno|trance|edm|club|bass|hardstyle|gabber)\b|(?<!\p{L})(?:хаус|техно|транс|клаб)(?!\p{L})/iu],
  [scenes.instrumental, /\b(?:jazz|bebop|swing|bossa(?: nova)?|piano|orchestral|classical|baroque|instrumental)\b|(?<!\p{L})(?:джаз|свинг|оркестр|оркестровый|фортепиано|пианино|инструментал)(?!\p{L})/iu],
  ['Хип-хоп', /\b(?:hip[\s-]*hop|rap|trap|boombap|boom bap)\b|(?<!\p{L})(?:рэп|реп|хип[\s-]*хоп|трэп)(?!\p{L})/iu],
  ['Поп', /\b(?:synth[\s-]*pop|dance[\s-]*pop|pop radio)\b|(?<!\p{L})(?:поп[\s-]*музыка|синтипоп)(?!\p{L})/iu],
];
const semantic: [string, RegExp][] = [
  ...detailed,
  [scenes.breakcore, /\b(?:breakcore|d\s*[&/]\s*b|dnb|drum\s*(?:and|&|n|['’]n['’])\s*bass|jungle|amen|mashcore)\b/iu],
  [scenes.chip, /\b(?:(?:8|16)[\s-]*bit|chiptune|midi|nes|snes|ym2612|chipmusic)\b|8ビット/iu],
  [scenes.phonk, /\b(?:phonk|drift)\b/iu],
  [scenes.games, /\b(?:bgm|ost|vgm|soundtracks?|theme|stage|boss|menu|games?|gaming|game[\s-]*score|dova[\s-]*syndrome)\b|ゲーム|サントラ/iu],
  [scenes.ambient, /\b(?:ambient|drone|sleep|rain|ethereal|new age|meditation|dark ambient|soundscape)\b|эмбиент/iu],
  [scenes.covers, /\b(?:covers?|arrangements?|piano\s+ver(?:sion)?)\b|кавер|аранжиров/iu],
  ...broadSemantic,
  [scenes.remixes, /\b(?:remix|flip|edit|speed[\s-]*up|sped[\s-]*up|slowed|bootleg)\b/iu],
  [scenes.demos, /\b(?:demo|sketch|wip|test)\b|демо/iu],
  [scenes.doujin, /\b(?:doujin|project|vocaloid|utau)\b|(?:^|[\s\p{L}\d])-p\b|[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|同人/iu],
];
const mainstream = new Set<string>([scenes.games, scenes.covers, scenes.rockMetal, scenes.techno, scenes.instrumental,
  scenes.russianPop, scenes.russianRap, scenes.russianElectronic]);
const underground = new Set<string>(Object.values(scenes).filter(s => !mainstream.has(s)));
const experimental = new Set<string>([scenes.chip, scenes.remixes, scenes.demos, scenes.doujin, scenes.glitch, scenes.experimentalRap]);
const general = new Set(['Электроника', 'Хип-хоп', 'Поп', 'Рок', 'Альтернатива', 'Экспериментальная', scenes.underground]);
const structuredTags = semantic.map(([name, p]) => [name, p] as const);
const genres: [string, RegExp][] = [
  ['Хип-хоп', /(?:hip[\s-]?hop|\brap\b|\btrap\b)/i],
  ['Метал', /(?:metal|djent|grindcore)/i],
  [scenes.games, /(?:soundtrack|video game music|game music|\bost\b|^anime$|^disney$|musicals)/i],
  ['Эмбиент', /(?:ambient|\bdrone\b|new age|meditation)/i],
  ['Электроника', /(?:electronic|techno|\bhouse\b|dubstep|\bedm\b|drum.{0,4}bass|breakcore|vaporwave|synthwave|trance|speedcore|chiptune|^dance$|^electronica$)/i],
  ['Альтернатива', /^(?:alternative(?:\/indie)?|indie(?: music)?|alternative music)$/i],
  ['Рок', /(?:rock|punk|\bemo\b|shoegaze|grunge|post-hardcore)/i],
  ['K-pop', /\bk[\s-]?pop\b/i],
  ['J-pop', /\bj[\s-]?pop\b|vocaloid/i],
  ['Поп', /(?:\bpop\b|idol)/i],
  ['Джаз', /(?:jazz|bebop|bossa nova)/i],
  ['Классика', /(?:classical|orchestral|baroque|opera)/i],
  ['R&B / соул', /(?:\br(?:&|n|\s)b\b|soul|funk)/i],
  ['Фолк / кантри', /(?:folk|country|bluegrass|americana)/i],
  ['Экспериментальная', /(?:experimental|avant.garde|noise)/i],
  ['Блюз', /blues/i],
  ['Регги / даб', /(?:reggae|\bska\b|\bdub\b)/i],
  ['Латино', /(?:\blatino?\b|reggaeton|salsa|bachata|regional mexican)/i],
  ['Инструментальная', /^instrumental$/i],
  ['Вокал', /^(?:vocal|vocal music|vocals)$/i],
  ['Госпел', /(?:gospel|christian|inspirational)/i],
  ['Лёгкая музыка', /(?:easy listening|lounge)/i],
  ['Мировая музыка', /^(?:world(?: music)?|african|afrobeats|indian|arabic|regional indian|brazilian|french pop|russian pop)$/i],
];
const allGenres = [...structuredTags, ...genres];

export function resolveGenre(tags: readonly string[] = []) {
  let first: string | undefined;
  for (const tag of tags) {
    const text = tag.trim();
    const genre = allGenres.find(([name]) => name.toLowerCase() === text.toLowerCase())
      ?? allGenres.find(([, match]) => match.test(text));
    if (genre && !general.has(genre[0])) return genre[0];
    first ??= genre?.[0];
  }
  return first;
}

const nonGenre = /^(?:seen live|live|fav(?:ou?rite)?s?|fav(?:ou?rite)?s? artists|love|loved|my collection|albums? i own|my stuff|check out|spotify|youtube|soundcloud|last\.?fm|music|male vocals?|female vocals?|all|usa|uk|united states|british|american|japan(?:ese)?|korea(?:n)?|russia(?:n)?|german(?:y)?|french|france|canada|australia(?:n)?|china|poland|sweden|finland|english|international|\d{2,4}(?:s|'s)?|\d{4}[-/]\d{2,4})$/iu;
export const cleanTags = (tags: string[]) => tags.map(t => t.trim()).filter(t => t && !nonGenre.test(t));
const bioStyles = [
  'bgm', 'video game', 'soundtrack', 'chiptune', '8-bit', 'breakcore', 'drum and bass', 'dnb', 'jungle',
  'phonk', 'ambient', 'drone', 'dreamcore', 'ethereal', 'shoegaze', 'synthwave', 'vaporwave', 'electronic',
  'dance', 'house', 'techno', 'trance', 'metal', 'hip-hop', 'pop', 'punk', 'alternative', 'indie',
  'vocaloid', 'doujin', 'experimental', 'noise', 'melancholy', 'nostalgia', 'lo-fi', 'hyperpop', 'glitchcore', 'digicore',
  'indie pop', 'indie rock', 'alternative rock', 'cloud rap', 'experimental hip-hop', 'bedroom pop', 'uk garage', 'future garage',
  'retrowave', 'outrun', 'cyberpunk', 'beats', 'chillhop', 'study', 'piano', 'bossa', 'orchestral', 'swing', 'rap', 'club',
];
export function tagsFromBio(summary: string) {
  const text = summary.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ' ').replace(/<[^>]+>/g, ' ');
  const matches = bioStyles.flatMap(tag => {
    const match = new RegExp(`\\b${tag}\\b`, 'i').exec(text);
    return match ? [{ tag, index: match.index }] : [];
  });
  return matches.sort((a, b) => a.index - b.index).map(m => m.tag);
}

export function semanticGenre(artist: string, track: string, album: string) {
  const text = `${artist} ${album} ${track}`.normalize('NFKC').replaceAll('_', ' ');
  if (/\p{Script=Cyrillic}/u.test(text)) {
    const ru = [
      [scenes.russianRap, /(?<![\p{L}\d])(?:рэп|реп|трэп|хип[\s-]*хоп|бум[\s-]*бэп|rap|hip[\s-]*hop|trap)(?![\p{L}\d])/iu],
      [scenes.russianIndie, /(?<![\p{L}\d])(?:инди|инди[\s-]*поп|indie|indie pop|постпанк|инди[\s-]*рок)(?![\p{L}\d])/iu],
      [scenes.russianPop, /(?<![\p{L}\d])(?:поп|попса|эстрада|поп[\s-]*музыка|pop)(?![\p{L}\d])/iu],
      [scenes.russianElectronic, /(?<![\p{L}\d])(?:электроника|электронная музыка|электропоп|electronic|electronica)(?![\p{L}\d])/iu],
    ] as const;
    const match = ru.find(([, pattern]) => pattern.test(text));
    if (match) return match[0];
  }
  return semantic.find(([, match]) => match.test(text))?.[0] ?? scenes.underground;
}

export const moods = [
  { label: 'Энергия / драйв', pattern: /breakcore|dnb|jungle|phonk|metal|hardcore|speed|dance|techno|drift|boss|battle|fire|rock|punk|power|rush|босс|драйв|\btrap\b/i },
  { label: 'Атмосфера / дримкор', pattern: /ambient|dream|ethereal|sleep|space|sky|forest|cloud|chill|drone|calm|lo.fi|медита|космос|небо|атмосфер/i },
  { label: 'Меланхолия / ностальгия', pattern: /sad|lost|lonely|memory|memories|nostalg|yesterday|rain|shoegaze|melanchol|vaporwave|farewell|goodbye|forgotten|дожд|груст|прощ/i },
  { label: 'Эксперимент / хаос', pattern: /experimental|noise|glitch|chiptune|weird|chaos|abstract|demo|sketch|remix|breakcore|wip|додзин|скетч|хаос/i },
];
const cityMap: Record<string, [string, string]> = {
  [scenes.games]: ['Токио', 'игровые саундтреки и музыка, которая живёт вместе с сюжетом'],
  [scenes.doujin]: ['Токио', 'додзин-сцена, вокалоиды и независимые релизы'],
  [scenes.breakcore]: ['Бристоль', 'ломаный ритм, бейс и джангл'],
  [scenes.chip]: ['Стокгольм', 'ретро-синтез и наследие демосцены'],
  [scenes.phonk]: ['Мемфис', 'корни фонка и кассетный рэп'],
  [scenes.ambient]: ['Рейкьявик', 'атмосферные звуковые ландшафты'],
  [scenes.remixes]: ['Лондон', 'клубные эдиты и культура ремиксов'],
  [scenes.underground]: ['Портленд', 'независимые релизы и DIY-сцена'],
  'Электроника': ['Берлин', 'электроника и клубные эксперименты'],
  'Хип-хоп': ['Нью-Йорк', 'битмейкинг и хип-хоп'],
  'K-pop': ['Сеул', 'поп-продакшен и корейская сцена'],
  'J-pop': ['Токио', 'японская поп-сцена'],
  'Джаз': ['Новый Орлеан', 'джаз и импровизация'],
  'Метал': ['Хельсинки', 'тяжёлая и мелодичная сцена'],
  'Рок': ['Лондон', 'гитарная независимая сцена'],
  [scenes.glitch]: ['Лондон', 'гиперпоп, цифровой глитч и клубные эксперименты'],
  [scenes.indiePop]: ['Глазго', 'инди-поп и традиция независимых лейблов'],
  [scenes.altRock]: ['Сиэтл', 'альтернативный рок и гранж'],
  [scenes.experimentalRap]: ['Нью-Йорк', 'экспериментальный битмейкинг'],
  [scenes.garage]: ['Лондон', 'гараж, бас и ломаный ритм'],
  [scenes.techno]: ['Берлин', 'техно и клубная культура'],
  [scenes.instrumental]: ['Новый Орлеан', 'джаз, свинг и инструментальные истории'],
  [scenes.rockMetal]: ['Хельсинки', 'тяжёлая и гитарная сцена'],
};

const formats = new Set<string>([scenes.covers, scenes.demos, scenes.remixes]);
const concrete = (genre?: string): genre is string => !!genre && genre !== scenes.underground;
const specific = (genre?: string): genre is string => concrete(genre) && !general.has(genre) && !formats.has(genre);
const moodByGenre = new Map<string, number>();
for (const [i, styles] of [
  [scenes.breakcore, scenes.phonk, scenes.techno, scenes.garage, scenes.rockMetal, scenes.russianRap, scenes.russianElectronic,
    'Метал', 'Рок', 'Электроника', 'Хип-хоп', 'Поп', 'K-pop', 'J-pop', scenes.russianPop, 'Латино', 'Регги / даб', 'Госпел', scenes.remixes],
  [scenes.ambient, scenes.games, scenes.bedroom, scenes.instrumental, scenes.indiePop, scenes.covers,
    'Джаз', 'Классика', 'Эмбиент', 'R&B / соул', 'Инструментальная', 'Лёгкая музыка', 'Фолк / кантри', 'Мировая музыка'],
  [scenes.dream, scenes.retroWave, scenes.russianIndie, 'Блюз', scenes.altRock],
  [...experimental, 'Альтернатива', 'Экспериментальная', 'Вокал'],
].entries()) for (const style of styles) moodByGenre.set(style, i);

export function genreStats(music: Track[], data: Metadata) {
  const bios = data.artistBioTags ?? {};
  const byArtist = new Map(Object.entries(data.artistTags).map(([k, list]) => [k, resolveGenre(list)]));
  const byTrack = new Map(Object.entries(data.tracks).map(([k, meta]) => [k, resolveGenre(meta.tags)]));
  const artistNames = new Map<string, Set<string>>();
  const artistVotes = new Map<string, Map<string, { genre: string; score: number; catalog: boolean }>>();
  const seenGenres = new Map<string, { local: string; trackGenre?: string }>();
  const named = new Set<string>();
  const vote = (id: string, genre: string, weight: number, catalog = false) => {
    if (!concrete(genre)) return;
    const options = artistVotes.get(id) ?? new Map();
    const current = options.get(genre) ?? { genre, score: 0, catalog: false };
    current.score += weight;
    current.catalog ||= catalog;
    options.set(genre, current);
    artistVotes.set(id, options);
  };
  for (const t of music) {
    if (!named.has(t.artistKey)) {
      named.add(t.artistKey);
      const id = catalogKey(apiArtist(t.artist));
      const names = artistNames.get(id) ?? new Set();
      names.add(t.artistKey); artistNames.set(id, names);
      const nameGenre = semanticGenre(t.artist, '', '');
      if (!formats.has(nameGenre)) vote(t.artistKey, nameGenre, 5);
    }
    const id = `${t.versionKey}\0${t.album}`;
    if (seenGenres.has(id)) continue;
    const local = semanticGenre(t.artist, t.track, t.album);
    const trackGenre = byTrack.get(t.versionKey);
    seenGenres.set(id, { local, trackGenre });
    // Count distinct recordings, not every spin of an unusually popular skit.
    if (concrete(trackGenre)) vote(t.artistKey, trackGenre, specific(trackGenre) ? 5 : 2, true);
    if (!formats.has(local)) vote(t.artistKey, local, specific(local) ? 2 : 1);
  }
  const profile = new Map<string, { genre: string; catalog: boolean; tags: string[] }>();
  for (const t of music) {
    if (profile.has(t.artistKey)) continue;
    const primary = catalogKey(simpleArtist(t.artist));
    const original = catalogKey(apiArtist(t.artist));
    const matches = primary !== original ? artistNames.get(primary) : undefined;
    const alias = matches?.size === 1 ? [...matches][0] : undefined;
    const catalogTags = [...(data.artistTags[t.artistKey] ?? []), ...(bios[t.artistKey] ?? []),
      ...(alias ? [...(data.artistTags[alias] ?? []), ...(bios[alias] ?? [])] : [])];
    const external = resolveGenre(catalogTags) ?? byArtist.get(t.artistKey);
    const candidates = [...(artistVotes.get(t.artistKey)?.values() ?? []), ...(alias ? artistVotes.get(alias)?.values() ?? [] : [])]
      .sort((a, b) => b.score - a.score || Number(b.catalog) - Number(a.catalog) || a.genre.localeCompare(b.genre, 'ru'));
    const strongest = candidates.find(row => specific(row.genre)) ?? candidates[0];
    const style = specific(external) || (concrete(external) && !strongest)
      ? { genre: external, catalog: true }
      : strongest ?? { genre: external ?? scenes.underground, catalog: concrete(external) };
    profile.set(t.artistKey, { ...style, tags: catalogTags });
  }
  const counts = new Map<string, number>();
  const months = new Map<string, Map<string, number>>();
  const monthKnown = new Map<string, number>();
  const unique = new Map<string, boolean>();
  const stylesByTrack = new Map<string, Map<string, number>>();
  const inferred = new Map<string, { genre: string; known: boolean; mood: number }>();
  const moodCounts = moods.map(() => 0);
  const moodTracks = moods.map(() => new Map<string, { track: Track; count: number }>());
  let weightedMood = 0;
  let covered = 0;
  for (const t of music) {
    const id = `${t.versionKey}\0${t.album}`;
    let style = inferred.get(id);
    if (!style) {
      const { local, trackGenre } = seenGenres.get(id)!;
      const artist = profile.get(t.artistKey)!;
      const own = concrete(trackGenre) && (!formats.has(trackGenre) || !concrete(artist.genre));
      const genre = own && trackGenre ? trackGenre : concrete(artist.genre) ? artist.genre : local;
      const tags = [...new Set([...(data.tracks[t.versionKey]?.tags ?? []), ...artist.tags])];
      const labels = `${t.track} ${t.album} ${t.artist} ${genre}`;
      const special = moodByGenre.get(genre);
      const score = moods.map(({ pattern }, i) => (pattern.test(labels) ? 2 : 0)
        + Math.min(3, tags.filter(tag => pattern.test(tag)).length) + (special === i ? 2 : 0));
      const max = Math.max(...score);
      style = { genre, known: own ? !!trackGenre : artist.catalog && genre === artist.genre,
        mood: max ? (special !== undefined && score[special] === max ? special : score.indexOf(max)) : -1 };
      inferred.set(id, style);
    }
    const { genre, known, mood } = style;
    if (known) {
      covered++;
      monthKnown.set(t.month, (monthKnown.get(t.month) ?? 0) + 1);
    }
    if (mood >= 0) {
      moodCounts[mood]++; weightedMood++;
      const current = moodTracks[mood].get(t.versionKey) ?? { track: t, count: 0 };
      current.count++;
      moodTracks[mood].set(t.versionKey, current);
    }
    unique.set(t.trackKey, (unique.get(t.trackKey) ?? false) || underground.has(genre));
    const byStyle = stylesByTrack.get(t.trackKey) ?? new Map<string, number>();
    byStyle.set(genre, (byStyle.get(genre) ?? 0) + 1);
    stylesByTrack.set(t.trackKey, byStyle);
    counts.set(genre, (counts.get(genre) ?? 0) + 1);
    const month = months.get(t.month) ?? new Map();
    month.set(genre, (month.get(genre) ?? 0) + 1);
    months.set(t.month, month);
  }
  const sort = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'));
  const preferred = (m: Map<string, number>) => sort(m).find(([name]) => name !== scenes.underground) ?? sort(m)[0];
  const top = sort(counts);
  const trackGenres = new Map<string, number>();
  const genreKeys = new Map<string, Set<string>>();
  for (const [id, map] of stylesByTrack) {
    const [genre] = preferred(map);
    trackGenres.set(genre, (trackGenres.get(genre) ?? 0) + 1);
    if (!genreKeys.has(genre)) genreKeys.set(genre, new Set());
    genreKeys.get(genre)!.add(id);
  }
  return {
    covered, top, trackGenres: sort(trackGenres).filter(([g]) => g !== scenes.underground), genreKeys, weightedMood,
    moods: moods.map(({ label }, i) => ({
      label, value: moodCounts[i],
      lead: [...moodTracks[i].values()].sort((a, b) => b.count - a.count || a.track.versionKey.localeCompare(b.track.versionKey))[0],
    })),
    niche: [...unique.values()].filter(Boolean).length, unique: unique.size,
    city: cityMap[top[0]?.[0]] ?? ['Берлин', 'разные сцены и тяга к жанровым пересечениям'],
    months: [...months].map(([month, values]) => {
      const [name, count] = preferred(values);
      return { month, name, count, covered: monthKnown.get(month) ?? 0, total: [...values.values()].reduce((a, b) => a + b, 0) };
    }),
  };
}
