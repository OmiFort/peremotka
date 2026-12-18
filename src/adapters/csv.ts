import Papa from 'papaparse';
import type { RawScrobble } from '../domain/model';

const fields = ['uts', 'utc_time', 'artist', 'artist_mbid', 'album', 'album_mbid', 'track', 'track_mbid'];
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function timestamp(uts: string, utc: string) {
  if (/^\d{1,12}$/.test(uts?.trim()) && +uts >= 0 && +uts < 4102444800) return +uts;
  const m = utc?.trim().match(/^(\d{1,2}) ([A-Za-z]{3}) (\d{4}), (\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return NaN;
  const month = months.indexOf(m[2]);
  const date = new Date(Date.UTC(+m[3], month, +m[1], +m[4], +m[5], +(m[6] ?? 0)));
  if (+m[3] < 1970 || +m[3] >= 2100 || date.getUTCDate() !== +m[1] || month < 0 || +m[4] > 23 || +m[5] > 59 || +(m[6] ?? 0) > 59) return NaN;
  return date.getTime() / 1000;
}

export function parseCsv(text: string) {
  const csv = Papa.parse<Record<string, string>>(text.replace(/^\ufeff/, ''), {
    header: true, skipEmptyLines: 'greedy', transformHeader: s => s.trim().toLowerCase(),
  });
  const missing = fields.filter(f => !csv.meta.fields?.includes(f));
  if (missing.length) throw new Error(`В CSV не найдены колонки: ${missing.join(', ')}.`);
  const malformed = new Set(csv.errors.map(e => e.row).filter(row => row !== undefined));
  const rows: RawScrobble[] = [];
  const issues: string[] = [];
  let skipped = 0;
  csv.data.forEach((r, i) => {
    const uts = timestamp(r.uts, r.utc_time);
    if (malformed.has(i) || !Number.isFinite(uts)) {
      skipped++;
      if (issues.length < 20) issues.push(`Запись ${i + 1}: ${malformed.has(i) ? 'нарушена структура CSV' : 'не удалось прочитать время'}`);
      return;
    }
    rows.push({ id: `csv:${i}`, uts, artist: r.artist, artistMbid: r.artist_mbid.trim().toLowerCase(),
      album: r.album, track: r.track, trackMbid: r.track_mbid.trim().toLowerCase() });
  });
  if (!rows.length) throw new Error('В файле нет записей с корректной датой.');
  return { rows, skipped, issues };
}
