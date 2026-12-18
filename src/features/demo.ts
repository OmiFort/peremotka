import type { Metadata, RawScrobble, Tags } from '../domain/model';

const music = [
  ['FKA twigs', 'EUSEXUA', 'Perfect Stranger', 'Girl Feels Good', 'electronic'],
  ['Japanese Breakfast', 'Be Sweet', 'Paprika', 'Road Head', 'indie rock'],
  ['Kendrick Lamar', 'luther', 'squabble up', 'gloria', 'hip-hop'],
  ['Björk', 'Jóga', 'Hyperballad', 'Isobel', 'experimental'],
  ['Ryuichi Sakamoto', 'Merry Christmas Mr. Lawrence', 'andata', 'solari', 'classical'],
  ['NewJeans', 'Ditto', 'Super Shy', 'ETA', 'k-pop'],
  ['Aphex Twin', 'Rhubarb', 'Xtal', 'Alberto Balsalm', 'ambient'],
  ['ZUTOMAYO', '秒針を噛む', '正しくなれない', '残機', 'j-pop'],
  ['Seoul Archive', '여름의 끝', '기억', '서울의 밤', 'ambient'],
  ['Femtanyl', 'KATAMARI', 'P3T', 'DINNER!', 'breakcore'],
  ['Космос на двоих', 'Выше домов', 'Дома после шести', 'Письма', 'electronic'],
];
export const demoTags: Tags = Object.fromEntries(music.map(a => [`name:${a[0].toLowerCase()}`, [a[4]]]));
export const demoMetadata: Metadata = {
  artistTags: { ...demoTags, 'name:cosmic radio': ['electronic'] },
  tracks: {
    'name:cosmic radio\0interlude 03': { durationMs: 41200, tags: ['electronic'] },
    'name:fka twigs\0eusexua': { durationMs: 263693, tags: ['electronic', 'experimental'],
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/a0/88/96/a088960d-68af-40a1-89d1-8e068051c55d/075679643292.jpg/600x600bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/56/45/ea/5645eadf-10ef-3719-3ab3-751ef4d582a9/mzaf_2696368160930180575.plus.aac.p.m4a' },
    'name:japanese breakfast\0be sweet': { durationMs: 195371, tags: ['indie pop'],
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/93/8b/8b/938b8b5d-1022-414f-995e-a25608fc68c3/17251.jpg/600x600bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/c0/64/67/c0646729-fcb6-0ad1-b996-fd3408b4f4f4/mzaf_679024772755085459.plus.aac.p.m4a' },
    'name:japanese breakfast\0paprika': { durationMs: 220316, tags: ['indie pop'],
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/93/8b/8b/938b8b5d-1022-414f-995e-a25608fc68c3/17251.jpg/600x600bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/a0/88/55/a0885521-05c7-753b-6795-065cc17610c8/mzaf_15161039961873459798.plus.aac.p.m4a' },
    'name:japanese breakfast\0road head': { durationMs: 195107, tags: ['indie rock'],
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/20/47/60/20476017-7ede-d198-3ddb-1c7ae8b48105/656605143361.jpg/600x600bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/a7/b4/df/a7b4df86-06db-0daa-4940-d5529433497e/mzaf_9663453243250878740.plus.aac.p.m4a' },
    'name:kendrick lamar\0luther': { durationMs: 177599, tags: ['hip-hop'],
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/50/c2/cc/50c2cc95-3658-9417-0d4b-831abde44ba1/24UM1IM28978.rgb.jpg/600x600bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/e0/1d/98/e01d9881-0953-f0ed-b03d-3a4bd6f3c769/mzaf_8283505998481315852.plus.aac.p.m4a' },
    'name:aphex twin\0xtal': { durationMs: 293752, tags: ['ambient'],
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/5f/b3/e0/5fb3e08d-c2cd-3da4-6ad7-c5dc61803683/cover.jpg/600x600bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/a1/a9/59/a1a9593a-f705-ca02-495f-2d83f83e4e49/mzaf_282027520707936830.plus.aac.p.m4a' },
    'name:björk\0jóga': { durationMs: 304427, tags: ['art pop', 'melancholy', 'nostalgia'],
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/7f/bd/d0/7fbdd0e0-c588-ef4b-a6dd-4dca21f8b41f/081227607364.jpg/600x600bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/9f/66/27/9f662755-0dc2-678d-2986-2f62f18e8ccb/mzaf_3045265892977245319.plus.aac.p.m4a' },
  },
};
export function demoRows(): RawScrobble[] {
  const rows: RawScrobble[] = [];
  let state = 8906;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const push = (uts: number, artist: string, track: string, album = 'Demo') => rows.push({
    id: `demo:${rows.length}`, uts, artist, track, album, artistMbid: '', trackMbid: '',
  });
  for (let i = 0; i < 144; i++) {
    const a = i % 4 ? music[1] : music[5];
    push(Date.UTC(2024, 8 + (i % 3), 1 + (i % 27), 10, i % 60) / 1000, a[0], a[1]);
    if (i % 6 === 0) push(Date.UTC(2024, 10, 4, 10, i % 60, i * 5 % 60) / 1000, 'Studio Nova', 'Old Signal');
  }
  for (let m = 0; m < 12; m++) {
    for (let d = 1; d <= 28; d++) {
      if (random() < .23) continue;
      const start = Date.UTC(2025, m, d, random() > .33 ? 18 + Math.floor(random() * 5) : 9) / 1000;
      const count = 4 + Math.floor(random() * (9 + m));
      for (let i = 0; i < count; i++) {
        const idx = random() > .55 ? Math.floor(random() * (m < 4 ? 8 : music.length)) : (m + Math.floor(random() * 3)) % music.length;
        const selection = music[idx];
        push(start + i * 206, selection[0], selection[1 + Math.floor(random() * 3)]);
      }
      if (d % 5 === 0) push(start + 7200, 'Studio Nova', d % 2 ? 'Signal (demo)' : 'Signal (sped up)');
    }
  }
  for (let i = 0; i < 13; i++) push(Date.UTC(2025, 6, 12, 8) / 1000 + i * 240, 'FKA twigs – Topic', 'EUSEXUA 🅴');
  for (let i = 0; i < 34; i++) push(Date.UTC(2025, 6, 13, 2) / 1000 + i * 43, 'Cosmic Radio', 'Interlude 03');
  push(Date.UTC(2025, 6, 12, 8) / 1000 + 5, 'FKA twigs', 'EUSEXUA');
  push(Date.UTC(2025, 6, 12, 11) / 1000, 'Video Channel', 'FL Studio VST Tutorial', '');
  push(Date.UTC(2025, 6, 12, 12) / 1000, 'Video Channel', 'Review', '');
  return rows;
}
