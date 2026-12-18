import { ArrowLeft, ArrowRight, ListFilter, RotateCcw, Search, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { CatalogProgress } from '../adapters/catalog';
import { key } from '../domain/clean';
import { fmt, type Decision, type Period, type Rules, type Settings } from '../domain/model';
import type { Analysis } from '../domain/stats';
import { PeriodInput } from './Import';

export interface Source { count: number; bounds: [number, number]; skipped: number; issues: string[]; title: string; demo: boolean; apiPeriod?: Period }
type Filter = 'visible' | 'review' | 'hidden' | 'rules';
const tabs: [Filter, string][] = [['review', 'На проверку'], ['hidden', 'Скрыто'], ['visible', 'В истории'], ['rules', 'Чёрный список']];

function FilterDialog({ decisions, rules, update, close }: { decisions: Decision[]; rules: Rules; update: (rules: Rules) => void; close: () => void }) {
  const [tab, setTab] = useState<Filter>('review');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(60);
  const normalized = key(query);
  const grouped = useMemo(() => {
    const map = new Map<string, { anchor: Decision; members: Decision[] }>();
    for (const d of decisions) {
      if (tab === 'rules') break;
      if (tab === 'visible' && !['included', 'review'].includes(d.status)) continue;
      if (tab === 'review' && d.status !== 'review') continue;
      if (tab === 'hidden' && !['hidden', 'duplicate', 'manual'].includes(d.status)) continue;
      const id = tab === 'review' && d.group ? `group:${d.group}` : `${d.track.ruleTrack}:${d.status}`;
      const item = map.get(id);
      if (item) item.members.push(d);
      else map.set(id, { anchor: d, members: [d] });
    }
    return [...map.values()].filter(item => item.members.some(d => key(`${d.track.artist} ${d.track.track}`).includes(normalized))).reverse();
  }, [decisions, normalized, tab]);
  function add(which: keyof Rules, values: string[]) {
    update({ ...rules, [which]: [...new Set([...rules[which], ...values])] });
  }
  function remove(which: keyof Rules, value: string) {
    update({ ...rules, [which]: rules[which].filter(r => r !== value) });
  }
  const ruleGroups: [keyof Rules, string][] = [['artists', 'Артисты'], ['tracks', 'Треки'], ['restored', 'Восстановленные треки'], ['short', 'Помеченные короткие треки']];
  return <>
    <div className="dialog-head"><div><h2>Ручной фильтр</h2><p>Неоднозначные записи входят в итоги, пока ты их не исключишь.</p></div><button className="icon-btn" aria-label="Закрыть" onClick={close}><X size={20} /></button></div>
    <div className="segmented filter-tabs">
      {tabs.map(([id, label]) => <button key={id} aria-pressed={id === tab} onClick={() => { setTab(id); setLimit(60); }}>{label}</button>)}
    </div>
    <label className="filter-search"><Search size={17} /><input placeholder="Поиск по артисту или треку" aria-label="Поиск по артисту или треку" value={query} onChange={e => { setQuery(e.target.value); setLimit(60); }} /></label>
    <div className="filter-list">
      {tab === 'rules' ? ruleGroups.map(([group, label]) => <section key={group}><h3>{label}</h3>
        {rules[group].filter(value => value.replace('\u0000', ' — ').includes(normalized)).map(value => <div className="filter-row" key={value}>
          <strong>{value.replace('\u0000', ' — ') || 'Пустое название'}</strong><button className="button ghost" onClick={() => remove(group, value)}><RotateCcw size={15} /> Снять правило</button>
        </div>)}
        {!rules[group].length && <p>Пока нет правил.</p>}
      </section>) : grouped.slice(0, limit).map(({ anchor, members }) => {
        const t = anchor.track;
        const group = tab === 'review' && !!anchor.group;
        const tracks = [...new Set(members.map(d => d.track.ruleTrack))];
        return <div className="filter-row" key={anchor.track.id}><div>
          <strong>{t.artist || '(без артиста)'} — {group ? 'серия записей' : t.track || '(без названия)'}</strong>
          {group && <small>{[...new Set(members.map(d => d.track.track))].join(' · ')}</small>}
          <small>{fmt(members.length)} скробл(ов){anchor.reason ? ` · ${anchor.reason}` : ''}</small>
        </div><div className="filter-actions">
          {anchor.status !== 'duplicate' && anchor.status !== 'manual' && <>
            <button className="button ghost" onClick={() => add('tracks', tracks)}>{group ? 'Исключить серию' : 'Исключить трек'}</button>
            <button className="button ghost" onClick={() => add('artists', [t.ruleArtist])}>Исключить артиста</button>
          </>}
          {(anchor.status === 'hidden' || anchor.status === 'review') && <button className="button ghost" onClick={() => add('restored', tracks)}>Оставить</button>}
          {!group && anchor.status !== 'duplicate' && <label className="check-label short-toggle">
            <input type="checkbox" checked={rules.short.includes(t.ruleTrack)}
              onChange={e => e.target.checked ? add('short', [t.ruleTrack]) : remove('short', t.ruleTrack)} /> Короткий трек (&lt; 1 мин)
          </label>}
          {anchor.status === 'manual' && <button className="button ghost" onClick={() => update({
            ...rules, tracks: rules.tracks.filter(r => r !== t.ruleTrack), artists: rules.artists.filter(r => r !== t.ruleArtist),
          })}>Восстановить</button>}
        </div></div>;
      })}
      {tab !== 'rules' && !grouped.length && <p>Здесь ничего не найдено.</p>}
      {tab !== 'rules' && grouped.length > limit && <button className="button ghost" onClick={() => setLimit(limit + 60)}>Показать ещё · {fmt(grouped.length - limit)}</button>}
    </div>
  </>;
}

export function Review({ source, settings, setSettings, period, setPeriod, analysis, working, catalog, catalogMessage, retryCatalog, apiKey, setApiKey, start, back, deckSize, hasAliases }: {
  source: Source; settings: Settings; setSettings: (s: Settings) => void; period: Period; setPeriod: (p: Period) => void;
  analysis?: Analysis; working: boolean; catalog?: CatalogProgress; catalogMessage: string; retryCatalog?: () => void;
  apiKey: string; setApiKey: (value: string) => void;
  start: () => void; back: () => void; deckSize: number; hasAliases: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [minutesDraft, setMinutesDraft] = useState(String(settings.minutes));
  const [keyDraft, setKeyDraft] = useState(apiKey);
  const applyKey = () => { if (keyDraft.trim() !== apiKey.trim()) setApiKey(keyDraft.trim()); };
  const label = (uts: number) => new Intl.DateTimeFormat('ru', { timeZone: settings.timeZone, dateStyle: 'medium' }).format(uts * 1000);
  const options = useMemo(() => {
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: settings.timeZone, year: 'numeric', month: '2-digit' });
    const monthKey = (uts: number) => {
      const parts = formatter.formatToParts(uts * 1000);
      return `${parts.find(p => p.type === 'year')!.value}-${parts.find(p => p.type === 'month')!.value}`;
    };
    const first = monthKey(source.bounds[0]);
    const last = monthKey(source.bounds[1]);
    const dt = new Date(`${first}-01T12:00:00Z`);
    const months = [];
    while (dt.toISOString().slice(0, 7) <= last) { months.push(dt.toISOString().slice(0, 7)); dt.setUTCMonth(dt.getUTCMonth() + 1); }
    return { months, years: [...new Set(months.map(m => m.slice(0, 4)))] };
  }, [source.bounds, settings.timeZone]);
  const tz = [...new Set([settings.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone, 'UTC',
    ...((Intl as typeof Intl & { supportedValuesOf?: (option: string) => string[] }).supportedValuesOf?.('timeZone') ?? [])])].filter(Boolean);
  const c = analysis?.rules;
  return <main className="layout review-page">
    <button className="button ghost" onClick={back}><ArrowLeft size={17} /> К загрузке</button>
    <div className="review-title"><div className="eyebrow"><span className="live-dot" /> ШАГ 02 / ПРОВЕРКА</div><h1>Настрой перемотку<span>.</span></h1>
      <p>{source.title} · {fmt(source.count)} считано · {label(source.bounds[0])} — {label(source.bounds[1])}</p></div>
    <div className="review-grid">
      <section className="panel review-panel"><h2>Что попадёт в итоги</h2>
        <div className="review-totals" aria-busy={working}>
          <div><strong>{c ? fmt(c.included + c.review) : '—'}</strong><span>В итогах</span></div>
          <div><strong>{c ? fmt(c.review) : '—'}</strong><span>На проверку</span></div>
          <div><strong>{c ? fmt(c.hidden + c.manual) : '—'}</strong><span>Скрыто</span></div>
          <div><strong>{c ? fmt(c.duplicate) : '—'}</strong><span>Дубликаты</span></div>
        </div>
        <button className="button ghost" disabled={!analysis} onClick={() => dialog.current?.showModal()}><ListFilter size={17} /> Ручной фильтр / Чёрный список</button>
        {source.skipped > 0 && <details className="notice"><summary>Строки CSV с ошибками: {fmt(source.skipped)}</summary><ul>{source.issues.map(i => <li key={i}>{i}</li>)}</ul></details>}
        {hasAliases && analysis && <p className="notice">{analysis.own.length ? `Режим автора: ${fmt(analysis.own.length)} своих скроблов` : 'По этим псевдонимам свои треки не найдены.'}</p>}
        <label className="check-label"><input type="checkbox" checked={settings.metadata} onChange={e => setSettings({ ...settings, metadata: e.target.checked })} /> Найти жанры, длительности и обложки</label>
        {settings.metadata && <div className="catalog-progress">
          {catalog && catalog.total > 0 && <progress aria-label="Загрузка метаданных" value={catalog.done} max={catalog.total} />}
          <p className="field-help">{catalogMessage}</p>
          {retryCatalog && <form className="catalog-key" onSubmit={e => { e.preventDefault(); applyKey(); retryCatalog(); }}>
            <label>API-ключ Last.fm<input type="password" autoComplete="off" placeholder="Без ключа — iTunes и Deezer"
              value={keyDraft} onChange={e => setKeyDraft(e.target.value)} onBlur={applyKey} /></label>
            <button type="submit" className="button ghost"><RotateCcw size={14} /> Повторить запросы</button>
            <small className="field-help">Ключ сохраняется в этом браузере.</small>
          </form>}
        </div>}
      </section>
      <section className="panel review-panel"><h2>Параметры</h2>
        <div className="field-title">Период анализа{!source.apiPeriod || source.apiPeriod.kind === 'all'
          ? <PeriodInput period={period} set={setPeriod}
            years={[...new Set([...options.years, ...(period.kind === 'year' ? [period.value] : [])])].sort()}
            months={[...new Set([...options.months, ...(period.kind === 'month' ? [period.value] : [])])].sort()} />
          : <p className="field-help">Ограничен импортом из Last.fm: {source.apiPeriod.value}. Для другого диапазона загрузи историю заново.</p>}</div>
        <label>Часовой пояс<select value={settings.timeZone} onChange={e => setSettings({ ...settings, timeZone: e.target.value })}>{tz.map(name => <option key={name}>{name}</option>)}</select></label>
        <label>Минут на скробл без известной длительности <input type="number" step=".1" min=".1" max="120" value={minutesDraft}
          onChange={e => { const v = e.target.value; setMinutesDraft(v); if (+v >= .1 && +v <= 120) setSettings({ ...settings, minutes: +v }); }}
          onBlur={() => setMinutesDraft(String(settings.minutes))} /></label>
        <label className="check-label"><input type="checkbox" checked={settings.mergeVersions} onChange={e => setSettings({ ...settings, mergeVersions: e.target.checked })} /> Объединять версии треков</label>
        <label className="check-label"><input type="checkbox" checked={settings.separateShort} onChange={e => setSettings({ ...settings, separateShort: e.target.checked })} /> Выносить треки &lt; 1 мин в отдельную категорию</label>
        <p className="field-help">От 15 скроблов за период. Реальная длина учитывается в минутах в любом случае, если найдена.</p>
        <label className="check-label"><input type="checkbox" checked={settings.genres} onChange={e => setSettings({ ...settings, genres: e.target.checked })} /> Показывать жанровые карточки</label>
        <label className="check-label"><input type="checkbox" checked={settings.customArt} onChange={e => setSettings({ ...settings, customArt: e.target.checked })} /> Кастомный стикер-пак и видео</label>
      </section>
    </div>
    <div className="review-bottom"><button className="button primary" disabled={working || !deckSize} onClick={start}>Смотреть сторис {deckSize > 0 && `· ${deckSize}`} <ArrowRight size={18} /></button>
      {working && <span role="status">Пересчитываем историю…</span>}
      {!working && !deckSize && <span>В этом периоде не осталось музыкальных скроблов.</span>}</div>
    <dialog className="dialog filter-dialog" ref={dialog}>
      <FilterDialog decisions={analysis?.filtered ?? []} rules={settings.rules} update={rules => setSettings({ ...settings, rules })} close={() => dialog.current?.close()} />
    </dialog>
  </main>;
}
