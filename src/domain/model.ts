export interface RawScrobble {
  id: string;
  uts: number;
  artist: string;
  artistMbid: string;
  album: string;
  track: string;
  trackMbid: string;
}

export interface Track extends RawScrobble {
  artistKey: string;
  trackKey: string;
  versionKey: string;
  versionLabel: string;
  artistLabel: string;
  trackLabel: string;
  ruleArtist: string;
  ruleTrack: string;
  month: string;
  day: string;
  hour: number;
  weekday: number;
  own: boolean;
}

export interface Rules {
  artists: string[];
  tracks: string[];
  restored: string[];
  short: string[];
}

export interface Settings {
  aliases: string;
  genres: boolean;
  metadata: boolean;
  separateShort: boolean;
  customArt: boolean;
  minutes: number;
  mergeVersions: boolean;
  timeZone: string;
  rules: Rules;
}

export type Period = { kind: 'all' | 'year' | 'month'; value: string };
export type Status = 'included' | 'review' | 'hidden' | 'duplicate' | 'manual';
export interface Decision {
  track: Track;
  status: Status;
  reason?: string;
  group?: string;
}
export interface TagArtist {
  key: string;
  name: string;
  mbid: string;
}
export type Tags = Record<string, string[]>;
export interface TrackLookup {
  key: string;
  artistKey: string;
  artist: string;
  title: string;
  album: string;
}
export interface TrackMetadata {
  durationMs?: number;
  tags?: string[];
  artworkUrl?: string;
  previewUrl?: string;
  previewSource?: 'itunes' | 'deezer';
  previewExpiresAt?: number;
  mediaVersion?: 'related';
  mediaTitle?: string;
  mediaArtist?: string;
  listeners?: number;
}
export interface Metadata {
  artistTags: Tags;
  artistBioTags?: Tags;
  artistProfiles?: Record<string, { artworkUrl?: string; listeners?: number }>;
  tracks: Record<string, TrackMetadata>;
}
export const emptyMetadata: Metadata = { artistTags: {}, tracks: {} };
export const defaultSettings: Settings = {
  aliases: '', genres: true, metadata: true, separateShort: true, customArt: true, minutes: 3.5, mergeVersions: false,
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  rules: { artists: [], tracks: [], restored: [], short: [] },
};

export const nf = new Intl.NumberFormat('ru-RU');
export const fmt = (n: number) => nf.format(n);
export const monthLabel = (key: string) => new Intl.DateTimeFormat('ru', {
  month: 'short', year: '2-digit', timeZone: 'UTC',
}).format(new Date(`${key}-01T12:00:00Z`)).replace(' г.', '');
export const dayLabel = (key: string) => new Intl.DateTimeFormat('ru', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
}).format(new Date(`${key}T12:00:00Z`)).replace(' г.', '');
export const periodLabel = (p: Period) => p.kind === 'all' ? 'Вся история'
  : p.kind === 'year' ? p.value : monthLabel(p.value);
