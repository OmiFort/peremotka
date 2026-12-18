import { defaultSettings, type Settings } from '../domain/model';

const storageKey = 'peremotka:settings:v1';
const apiKeyStorage = 'peremotka:lastfm-key:v1';
export function readApiKey() {
  try { return localStorage.getItem(apiKeyStorage) ?? ''; } catch { return ''; }
}
export function saveApiKey(value: string) {
  try {
    if (value) localStorage.setItem(apiKeyStorage, value);
    else localStorage.removeItem(apiKeyStorage);
  } catch { /* optional storage */ }
}
export function readSettings(): Settings {
  try {
    const saved: Partial<Settings> = JSON.parse(localStorage.getItem(storageKey) || '{}');
    const timeZone = saved.timeZone || defaultSettings.timeZone;
    new Intl.DateTimeFormat('ru', { timeZone });
    return { ...defaultSettings, ...saved, timeZone, rules: { ...defaultSettings.rules, ...saved.rules } };
  } catch { return defaultSettings; }
}
export function saveSettings(settings: Settings) {
  try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* optional storage */ }
}
