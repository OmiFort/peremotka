import { parseCsv } from '../adapters/csv';
import { clean } from '../domain/clean';
import { aggregate } from '../domain/stats';
import type { Decision, Period, RawScrobble, Settings } from '../domain/model';

export type Work =
  | { id: number; type: 'csv'; file: File }
  | { id: number; type: 'rows'; rows: RawScrobble[] }
  | { id: number; type: 'analyze'; period: Period; settings: Settings };

let rows: RawScrobble[] = [];
let decisions: Decision[] = [];
let signature = '';
self.onmessage = async ({ data }: MessageEvent<Work>) => {
  try {
    if (data.type === 'analyze') {
      const next = JSON.stringify([data.settings.aliases, data.settings.mergeVersions, data.settings.timeZone, data.settings.rules]);
      if (next !== signature) { decisions = clean(rows, data.settings); signature = next; }
      self.postMessage({ id: data.id, analysis: aggregate(decisions, data.period) });
      return;
    }
    const parsed = data.type === 'csv' ? parseCsv(await data.file.text()) : { rows: data.rows, skipped: 0, issues: [] };
    if (!parsed.rows.length) throw new Error('В выбранном диапазоне нет скроблов.');
    rows = parsed.rows;
    signature = '';
    const bounds = rows.reduce(([min, max], row) => [Math.min(min, row.uts), Math.max(max, row.uts)], [Infinity, -Infinity]);
    self.postMessage({ id: data.id, source: { count: rows.length, bounds, skipped: parsed.skipped, issues: parsed.issues } });
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : 'Не удалось прочитать данные.' });
  }
};
