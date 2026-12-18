import { ArrowDown, ArrowRight, AudioLines, CircleHelp, FileSpreadsheet, Globe2, Play, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { appKey } from '../adapters/lastfm';
import type { Period } from '../domain/model';
import { Disc } from './stories/Card';

export function PeriodInput({ period, set, years, months }: { period: Period; set: (p: Period) => void; years?: string[]; months?: string[] }) {
  const prefix = useId();
  const year = String(new Date().getFullYear());
  const initialYear = years?.at(-1) || year;
  const initialMonth = months?.at(-1) || new Date().toISOString().slice(0, 7);
  return <div className="period-input">
    <label className="sr-only" htmlFor={`${prefix}-kind`}>Тип периода</label>
    <select id={`${prefix}-kind`} value={period.kind} onChange={e => {
      const kind = e.target.value as Period['kind'];
      set({ kind, value: kind === 'year' ? initialYear : kind === 'month' ? initialMonth : '' });
    }}><option value="all">Вся история</option><option value="year">По году</option><option value="month">По месяцу</option></select>
    {period.kind === 'year' && (years ? <select aria-label="Год" value={period.value} onChange={e => set({ ...period, value: e.target.value })}>
      {years.map(y => <option key={y}>{y}</option>)}
    </select> : <input aria-label="Год" type="number" min="2002" max={year} value={period.value} onChange={e => set({ ...period, value: e.target.value })} />)}
    {period.kind === 'month' && (months ? <select aria-label="Месяц" value={period.value} onChange={e => set({ ...period, value: e.target.value })}>
      {months.map(m => <option key={m}>{m}</option>)}
    </select> : <input aria-label="Месяц" type="month" min="2002-01" max={initialMonth} value={period.value} onChange={e => set({ ...period, value: e.target.value })} />)}
  </div>;
}

interface Props {
  aliases: string; setAliases: (v: string) => void; apiKey: string; setKey: (v: string) => void;
  metadata: boolean; setMetadata: (v: boolean) => void; busy: string; error: string;
  onCsv: (file: File) => void; onApi: (user: string, period: Period) => void; onDemo: () => void; cancel: () => void;
}
export function Import({ aliases, setAliases, apiKey, setKey, metadata, setMetadata, busy, error, onCsv, onApi, onDemo, cancel }: Props) {
  const [mode, setMode] = useState<'csv' | 'api'>('csv');
  const [user, setUser] = useState('');
  const [period, setPeriod] = useState<Period>({ kind: 'all', value: '' });
  const [drag, setDrag] = useState(false);
  const [selected, setSelected] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const validPeriod = period.kind === 'all' || (period.kind === 'year'
    ? /^\d{4}$/.test(period.value) && +period.value >= 2002 && +period.value <= new Date().getFullYear()
    : /^\d{4}-(0[1-9]|1[0-2])$/.test(period.value) && period.value >= '2002-01' && period.value <= new Date().toISOString().slice(0, 7));
  return <main className="layout landing">
    <section className="hero">
      <div className="hero-copy">
        <div className="eyebrow"><span className="live-dot" /> LAST.FM → МУЗЫКАЛЬНЫЕ СТОРИС</div>
        <h1>У музыки есть<br /><em>память.</em></h1>
        <p>Преврати историю прослушиваний в серию персональных постеров. От первого скробла до трека, который ты включал на повторе.</p>
        <a className="hero-link" href="#import"><ArrowDown size={16} /> К загрузке истории</a>
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="hero-sheet rear"><div className="rear-lines" /></div>
        <div className="hero-sheet front">
          <div className="art-top"><span>◉ ПЕРЕМОТКА</span><span>VOL. 01</span></div>
          <div className="art-word">На<br />репите<span>.</span></div>
          <Disc className="art-disc" />
          <div className="art-bottom"><span>YOUR LISTENING HISTORY</span><AudioLines size={22} /></div>
        </div>
        <div className="art-sticker"><Sparkles size={24} strokeWidth={1.6} /></div>
      </div>
    </section>
    <section className="import-section" id="import">
      <form className="panel import-panel" onSubmit={e => {
        e.preventDefault();
        if (busy) return;
        if (mode === 'csv' && selected) onCsv(selected);
        else if (mode === 'api' && user.trim() && (apiKey.trim() || appKey) && validPeriod) onApi(user.trim(), period);
      }}>
        <div className="panel-title"><span className="step-chip">01</span><div><h2>Загрузи свою историю</h2><p>Выбери удобный источник скроблов.</p></div></div>
        <div className="segmented" aria-label="Источник данных">
          <button type="button" aria-pressed={mode === 'csv'} onClick={() => setMode('csv')}><FileSpreadsheet size={16} /> CSV-файл</button>
          <button type="button" aria-pressed={mode === 'api'} onClick={() => setMode('api')}><Globe2 size={16} /> Ник Last.fm</button>
        </div>
        {mode === 'csv' ? <>
          <input ref={fileRef} id="csv-file" type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1}
            onChange={e => { if (e.target.files?.[0]) setSelected(e.target.files[0]); }} />
          <button className={`drop-zone${drag ? ' dragging' : ''}`} type="button" disabled={!!busy}
            onClick={() => fileRef.current?.click()} onDragOver={e => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files[0]) setSelected(e.dataTransfer.files[0]); }}>
            <span className="upload-icon"><Upload size={19} /></span>
            <strong>{selected ? selected.name : 'Выбрать CSV-файл'}</strong>
            <span>{selected ? 'Нажми, чтобы заменить файл' : 'или перетащи его сюда'}</span>
          </button>
        </> : <div className="api-fields">
          <label>Ник аккаунта Last.fm<input placeholder="Например, Omifort" value={user} onChange={e => setUser(e.target.value)} required /></label>
          <label>API-ключ Last.fm {appKey && <small>необязательно</small>}<input type="password" autoComplete="off" placeholder={appKey ? 'Доступен ключ приложения' : 'Вставь свой API-ключ'} value={apiKey} onChange={e => setKey(e.target.value)} required={!appKey} /></label>
          <div className="field-title">Период загрузки<PeriodInput period={period} set={setPeriod} /></div>
          {period.kind === 'year' && <span className="field-help">Загрузим историю до конца года, включая прошлые годы для сравнения и открытий.</span>}
          <a className="small-link" href="https://www.last.fm/api/account/create" target="_blank" rel="noreferrer">Где взять API-ключ ↗</a>
        </div>}
        <label className="aliases-label">Псевдонимы музыканта <small>необязательно</small>
          <input placeholder="Например: OmiFort, ABM" value={aliases} onChange={e => setAliases(e.target.value)} />
          <span>Через запятую. Узнаем свой материал в фитах и ремиксах.</span>
        </label>
        <label className="check-label"><input type="checkbox" checked={metadata} onChange={e => setMetadata(e.target.checked)} />
          Найти жанры, длительности и обложки <span title="Каталоги получают только имена артистов и названия треков, а не файл"><CircleHelp size={15} /></span>
        </label>
        {mode === 'csv' && metadata && !appKey && <details className="notice">
          <summary>Использовать ключ Last.fm (необязательно)</summary>
          <label>API-ключ Last.fm<input type="password" autoComplete="off" placeholder="Без ключа — iTunes и Deezer" value={apiKey} onChange={e => setKey(e.target.value)} /></label>
        </details>}
        <div className="import-actions">
          <button className="button primary" disabled={!!busy || (mode === 'csv' ? !selected : !user.trim() || (!apiKey.trim() && !appKey) || !validPeriod)}>Проверить историю <ArrowRight size={17} /></button>
          {busy ? <button className="button ghost" type="button" onClick={cancel}>Отменить</button>
            : <button className="button ghost" type="button" onClick={onDemo}><Play size={15} /> Попробовать демо</button>}
        </div>
        {busy && <p className="notice" role="status">{busy}</p>}
        {error && <p className="notice error" role="alert">{error}</p>}
      </form>
      <aside className="import-aside">
        <div className="aside-row"><span><ShieldCheck size={21} /></span><div><h3>История остаётся у тебя</h3><p>CSV и скроблы хранятся в памяти вкладки. Для поиска метаданных каталоги получают названия треков и имена артистов, а не CSV. Это можно отключить.</p></div></div>
        <div className="aside-row"><span><AudioLines size={21} /></span><div><h3>Для тех, кто пишет музыку</h3><p>Свои записи не занимают места в чужом топе. Для них — отдельные студийные сторис.</p></div></div>
        <div className="aside-row"><span><Sparkles size={21} /></span><div><h3>Каждый слайд — постер</h3><p>От тепловой карты до репит-рекорда. Скачивай любой слайд в PNG 1080 × 1920.</p></div></div>
      </aside>
    </section>
  </main>;
}
