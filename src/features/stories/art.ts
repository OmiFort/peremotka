import manifest from 'virtual:peremotka-assets';

type Sticker = { file: string; style: 'cutout' | 'paper' | 'ink' | 'tile' };
export type Artwork = { scene?: string; stickers: Sticker[] };
const png = (file: string) => `${file}.png`;
const s = (file: string, style: Sticker['style'] = 'tile'): Sticker => ({ file: png(file), style });
const scene = (file: string, ...stickers: Sticker[]): Artwork => ({ scene: png(file), stickers });
const loop = (file: string, ...stickers: Sticker[]): Artwork => ({ scene: `${file}.mp4`, stickers });
const stickers = (...items: Sticker[]): Artwork => ({ stickers: items });

// Curated preferences, not exclusive reservations. The manifest supplies the single pool.
export const artworkBySlide: Record<string, Artwork> = {
  minutes: scene('skyscraper-burger'),
  'time-scale': stickers(s('potato-spoon-calculator')),
  plays: scene('steve-music-vibe', s('dog-smile')),
  'unique-artists': scene('bunnies-playing-uno'),
  'unique-tracks': scene('winxp-juice', s('chicken-juice', 'paper')),
  artists: scene('hell-throne-kitten', s('billiard-mafia-dog')),
  'fan-club': stickers(s('blushing-blue-emoji', 'paper')),
  'track-spotlight': scene('dj-cat-turntables'),
  'one-artist': scene('blue-mask-smoking', s('vitalik-kitten', 'paper')),
  loyalty: scene('icecream-cats'),
  'short-tracks': scene('aerodynamics-bathtub', s('dat-boi', 'paper'), s('sonic-head', 'paper')),
  bookends: scene('voxel-pc-friends'),
  average: scene('fish-gills-breathe', s('chibi-cat-coffee', 'paper')),
  'monthly-favorites': stickers(s('mounted-crt-tv')),
  'genre-tower': scene('pretty-patties'),
  months: scene('frutiger-smoking-fish-converse'),
  phases: scene('gosling-water-toy'),
  calendar: scene('konata-cashier'),
  heat: scene('teto-darkness'),
  'music-quiz': stickers(s('bunny-reach-treat', 'paper')),
  'mood-pads': stickers(s('propeller-cat-idk')),
  vibe: loop('cat-pc-hot-chocolate'),
  'peak-hour': scene('smoking-kitten-casino', s('stoned-doodle-cat', 'ink')),
  'busy-day': scene('mozart-fire-piano'),
  weekday: scene('weekly-meow'),
  weekend: scene('blizzard-kitten'),
  streak: loop('foxy-hallway-dance'),
  repeat: loop('cinnamon-buns-trampoline'),
  forgotten: scene('cat-remembered', s('doodle-cat-fuck', 'ink')),
  'busiest-month': scene('chips-birthday-kitten'),
  discoveries: scene('niko-steal-look', s('yellow-cat-thumbsup', 'ink')),
  yoy: scene('miku-car-crash', s('worker-gears')),
  moods: scene('frutiger-aero-watermelon', s('bees-where-from')),
  city: loop('terraria-mushroom-vibe', s('teto-pear', 'paper')),
  archetype: scene('mascot-voxel-spider', s('rabbit-panic')),
  genres: loop('chicken-aerodynamics-house', s('pixel-cat-finger', 'ink')),
  'genre-months': stickers(s('voxel-pc-render', 'cutout')),
  'studio-time': stickers(s('mascot-sketch', 'paper'), s('mascot-voxel-creeper-shake', 'cutout')),
  'studio-tracks': scene('mascot-armchair-ad', s('mascot-head-doodle', 'paper')),
  'studio-hours': scene('mascot-voxel-drink', s('mascot-flat-sketch', 'paper')),
  poster: loop('skeletons-fire-christmas', s('retro-emoji-ogo-klass', 'paper')),
};

const optionalSubstitutes: Record<string, string[]> = {
  'short-tracks': ['unique-tracks', 'average', 'plays'],
  discoveries: ['unique-artists', 'bookends'],
  yoy: ['phases', 'months'],
  'studio-time': ['archetype', 'minutes'],
  'studio-tracks': ['tracks'],
  'studio-hours': ['heat', 'peak-hour'],
  genres: ['genre-tower', 'moods', 'archetype'],
  'genre-months': ['months', 'bookends'],
  'genre-tower': ['time-scale', 'music-quiz'],
  'fan-club': ['music-quiz', 'unique-artists'],
  'track-spotlight': ['tracks', 'repeat', 'first'],
  vibe: ['peak-hour', 'studio-hours', 'heat'],
  city: ['genre-months', 'genre-tower', 'genres', 'moods'],
  repeat: ['streak', 'mood-pads', 'busy-day'],
  streak: ['weekday', 'mood-pads'],
  poster: ['busy-day', 'minutes'],
};

export function selectArtwork(slideIds: readonly string[]) {
  const ids = [...new Set(slideIds)];
  const result: Record<string, Artwork> = Object.fromEntries(ids.map(id => [id, { stickers: [] }]));
  const pool = new Map(manifest.map(item => [item.file, item.description]));
  const positions = Object.entries(artworkBySlide);
  const targets = (id: string) => [id, ...(optionalSubstitutes[id] ?? []), ...ids];
  const available = (id: string) => Object.hasOwn(result, id);
  const assignScene = (id: string, file?: string) => {
    if (!file || !pool.has(file) || !available(id) || result[id].scene) return false;
    result[id].scene = file;
    pool.delete(file);
    return true;
  };
  const assignSticker = (id: string, item: Sticker) => {
    if (!available(id) || !pool.has(item.file)) return false;
    result[id].stickers.push(item);
    pool.delete(item.file);
    return true;
  };

  // Reserve movie slots first, even when their preferred chapter is hidden.
  for (const [id, art] of positions) if (art.scene?.endsWith('.mp4')) assignScene(id, art.scene);
  for (const [id, art] of positions) if (art.scene?.endsWith('.mp4')) targets(id).some(target => assignScene(target, art.scene));
  for (const [file] of pool) if (file.endsWith('.mp4')) ids.some(id => assignScene(id, file));

  for (const [id, art] of positions) if (art.scene?.endsWith('.png')) assignScene(id, art.scene);
  for (const [id, art] of positions) for (const sticker of art.stickers) assignSticker(id, sticker);
  for (const [id, art] of positions) if (art.scene?.endsWith('.png')) targets(id).some(target => assignScene(target, art.scene));

  const styles = new Map(positions.flatMap(([, art]) => art.stickers.map(item => [item.file, item.style] as const)));
  const bestCorner = (options: string[]) => options.filter(available).sort((a, b) => result[a].stickers.length - result[b].stickers.length)[0];
  for (const [id, art] of positions) {
    for (const item of art.stickers) {
      if (!pool.has(item.file)) continue;
      const near = targets(id).find(target => available(target) && result[target].stickers.length === 0);
      const target = near ?? bestCorner(ids);
      if (target) assignSticker(target, item);
    }
  }
  for (const [file, description] of pool) {
    if (!file.endsWith('.png')) continue;
    const target = bestCorner(ids);
    if (target) assignSticker(target, { file, style: styles.get(file) ?? (/без фона/i.test(description) ? 'cutout' : 'tile') });
  }
  return Object.fromEntries(Object.entries(result).filter(([, art]) => art.scene || art.stickers.length));
}

export const artUrl = (file: string) => `${import.meta.env.BASE_URL}assets-pack/${file}`;
export const posterUrl = (video: string) => `${import.meta.env.BASE_URL}assets-pack-previews/${video.replace(/\.mp4$/i, '.jpg')}`;
