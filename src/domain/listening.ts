import type { Metadata, Settings, Track } from './model';
import { ranking, type Analysis } from './stats';

export const shortMaxMs = 60000;
export const shortMinPlays = 15;
export interface ShortTrack {
  track: Track;
  count: number;
  durationMs?: number;
  manual: boolean;
}

export function listeningStats(a: Analysis, s: Settings, metadata: Metadata) {
  let totalMs = 0;
  let ownMs = 0;
  let knownPlays = 0;
  let ownKnownPlays = 0;
  let shortPlays = 0;
  const shortVersions = new Map<string, ShortTrack>();
  const manual = new Set(s.rules.short);
  const artistTimes = new Map<string, number>();
  const fallback = s.minutes * 60000;
  for (const track of a.active) {
    const known = metadata.tracks[track.versionKey]?.durationMs;
    const exact = typeof known === 'number' && Number.isFinite(known) && known > 0;
    const ms = exact ? known : fallback;
    totalMs += ms;
    if (exact) knownPlays++;
    if (track.own) {
      ownMs += ms;
      if (exact) ownKnownPlays++;
    } else artistTimes.set(track.artistKey, (artistTimes.get(track.artistKey) ?? 0) + ms);
    const marked = manual.has(track.ruleTrack);
    if (marked || (exact && ms < shortMaxMs)) {
      shortPlays++;
      const rec = shortVersions.get(track.versionKey) ?? { track, count: 0, durationMs: exact && ms < shortMaxMs ? ms : undefined, manual: marked };
      rec.count++;
      shortVersions.set(track.versionKey, rec);
    }
  }
  const short = [...shortVersions.values()].filter(r => r.manual || r.count >= shortMinPlays)
    .sort((a, b) => b.count - a.count || a.track.versionLabel.localeCompare(b.track.versionLabel, 'ru'));
  const separated = s.separateShort ? new Set(short.map(r => r.track.versionKey)) : new Set<string>();
  const mainTracks = a.music.some(t => separated.has(t.versionKey))
    ? ranking(a.music.filter(t => !separated.has(t.versionKey)), 'tracks') : a.tracks;
  const topFiveMs = a.artists.slice(0, 5).reduce((sum, r) => sum + (artistTimes.get(r.key) ?? 0), 0);
  return { totalMs, ownMs, knownPlays, ownKnownPlays, topFiveMs, mainTracks, short, shortPlays, shortVersionCount: shortVersions.size };
}
export type Listening = ReturnType<typeof listeningStats>;
