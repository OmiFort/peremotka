import { AudioLines, CircleHelp } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { appKey, recentTracks } from '../adapters/lastfm';
import { clearEmptyCatalogCache } from '../adapters/catalog';
import { readApiKey, readSettings, saveApiKey, saveSettings } from '../adapters/preferences';
import { buildDeck } from '../domain/deck';
import { emptyMetadata, fmt, type Period } from '../domain/model';
import type { Analysis } from '../domain/stats';
import { demoMetadata, demoRows } from '../features/demo';
import { Import } from '../features/Import';
import { Review, type Source } from '../features/Review';
import { useCatalog } from '../features/useCatalog';
import type { Work } from '../workers/analysis.worker';

type Reply = { id: number; source?: Omit<Source, 'title' | 'demo'>; analysis?: Analysis; error?: string };
const all: Period = { kind: 'all', value: '' };
type Message = Work extends infer W ? W extends Work ? Omit<W, 'id'> : never : never;
const Player = lazy(() => import('../features/stories/Player').then(m => ({ default: m.Player })));

export function App() {
  const [settings, setSettings] = useState(readSettings);
  const { metadata } = settings;
  const setMetadata = (value: boolean) => setSettings(current => ({ ...current, metadata: value }));
  const [apiKey, changeKey] = useState(readApiKey);
  const setKey = (value: string) => {
    if (value.trim() !== apiKey.trim()) clearEmptyCatalogCache();
    changeKey(value);
    saveApiKey(value.trim());
  };
  const [period, setPeriod] = useState<Period>(all);
  const [view, setView] = useState<'import' | 'review' | 'stories'>('import');
  const [source, setSource] = useState<Source>();
  const [analysis, setAnalysis] = useState<Analysis>();
  const [working, setWorking] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [auraSeed, setAuraSeed] = useState(0);
  const [slide, setSlide] = useState(0);
  const worker = useRef<Worker | null>(null);
  const changes = useRef(new Map<number, { resolve: (r: Reply) => void; reject: (e: Error) => void }>());
  const serial = useRef(0);
  const importer = useRef<AbortController | null>(null);
  const help = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const w = new Worker(new URL('../workers/analysis.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = ({ data }: MessageEvent<Reply>) => {
      const request = changes.current.get(data.id);
      if (!request) return;
      changes.current.delete(data.id);
      if (data.error) request.reject(new Error(data.error));
      else request.resolve(data);
    };
    w.onerror = () => {
      for (const { reject } of changes.current.values()) reject(new Error('Не удалось запустить обработку в браузере.'));
      changes.current.clear();
    };
    return () => { importer.current?.abort(); w.terminate(); worker.current = null; changes.current.clear(); };
  }, []);
  function work(message: Message) {
    return new Promise<Reply>((resolve, reject) => {
      if (!worker.current) { reject(new Error('Обработчик ещё не запущен.')); return; }
      const id = ++serial.current;
      changes.current.set(id, { resolve, reject });
      worker.current.postMessage({ ...message, id } satisfies Work);
    });
  }
  useEffect(() => { saveSettings(settings); }, [settings]);
  function navigate(target: typeof view) {
    setView(target);
    window.scrollTo(0, 0);
  }
  async function importData(title: string, demo: boolean, get: (signal: AbortSignal) => Promise<Message>, apiPeriod?: Period) {
    if (importer.current) return;
    const controller = new AbortController();
    importer.current = controller;
    setBusy('Читаем историю…');
    setError('');
    try {
      const payload = await get(controller.signal);
      controller.signal.throwIfAborted();
      const result = await work(payload);
      controller.signal.throwIfAborted();
      if (result.source) {
        setAnalysis(undefined);
        setWorking(true);
        setSource({ ...result.source, title, demo, apiPeriod });
        setAuraSeed(crypto.getRandomValues(new Uint32Array(1))[0]);
        setPeriod(apiPeriod ?? (demo ? { kind: 'year', value: '2025' } : all));
        setSlide(0);
        navigate('review');
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof TypeError ? 'Не удалось подключиться к сервису. Проверь интернет или попробуй CSV.' : e instanceof Error ? e.message : 'Не удалось загрузить историю.');
    } finally { importer.current = null; setBusy(''); }
  }
  const effective = useMemo(() => source?.demo ? { ...settings, aliases: [settings.aliases, 'Studio Nova'].filter(Boolean).join(', ') } : settings, [source?.demo, settings]);
  useEffect(() => {
    if (!source || view === 'import') return;
    let active = true;
    setWorking(true);
    work({ type: 'analyze', period, settings: effective }).then(({ analysis: result }) => {
      if (active) setAnalysis(result);
    }).catch(e => { if (active) { setError(e.message); navigate('import'); } })
      .finally(() => { if (active) setWorking(false); });
    return () => { active = false; };
  }, [source, view === 'import', period, effective.aliases, effective.mergeVersions, effective.timeZone, effective.rules]);
  const demo = source?.demo;
  const plan = useMemo(() => analysis ? { artists: analysis.artistTags, tracks: analysis.trackLookups, featured: analysis.featuredLookups } : undefined, [analysis]);
  const catalog = useCatalog(plan, apiKey.trim() || appKey, metadata && !!source && view !== 'import' && !demo);
  const availableMetadata = !metadata ? emptyMetadata : demo ? demoMetadata : catalog.data;
  const deck = useMemo(() => analysis ? buildDeck(analysis, period, settings, availableMetadata, auraSeed) : [], [analysis, period, settings, availableMetadata, auraSeed]);
  // Keep the open story by ID when optional genre slides arrive ahead of it.
  const currentStory = useRef('');
  const preserved = deck.findIndex(s => s.id === currentStory.current);
  const playerIndex = preserved === -1 ? slide : preserved;
  const setPlayerSlide = (i: number) => { currentStory.current = deck[i]?.id || ''; setSlide(i); };
  return <>
    <header className="site-header"><div className="layout header-inner">
      <button className="brand" onClick={() => navigate('import')} aria-label="Перемотка — на главную"><span><AudioLines size={21} /></span> перемотка<b>.</b></button>
      <div className="header-end"><span className="header-tag">ИНТЕРПРЕТАЦИЯ ТВОЕГО LAST.FM</span><button className="icon-btn" onClick={() => help.current?.showModal()} aria-label="О приложении"><CircleHelp size={20} /></button></div>
    </div></header>
    {view === 'import' && <Import aliases={settings.aliases} setAliases={aliases => setSettings({ ...settings, aliases })}
      apiKey={apiKey} setKey={setKey} busy={busy} error={error} metadata={metadata} setMetadata={setMetadata}
      cancel={() => { importer.current?.abort(); setBusy('Отменяем импорт…'); }}
      onCsv={file => void importData(file.name, false, async () => ({ type: 'csv', file }))}
      onDemo={() => void importData('Демо-история · Studio Nova', true, async () => ({ type: 'rows', rows: demoRows() }))}
      onApi={(user, selected) => void importData(`Last.fm · ${user}`, false, async signal => ({
        type: 'rows', rows: await recentTracks(user, apiKey.trim() || appKey, selected, signal,
          (read, page, total) => setBusy(`Загрузили ${fmt(read)} скроблов · страница ${fmt(page)} из ${fmt(total)}`)),
      }), selected)} />}
    {view === 'review' && source && <Review source={source} settings={settings} setSettings={setSettings} period={period} setPeriod={setPeriod}
      analysis={analysis} working={working} deckSize={deck.length} hasAliases={!!effective.aliases.trim()}
      catalog={catalog.progress} retryCatalog={demo ? undefined : catalog.retry} apiKey={apiKey} setApiKey={setKey}
      catalogMessage={demo ? 'В демо жанры и длительности встроены, без запросов к сервисам.' : catalog.message}
      start={() => { setPlayerSlide(0); navigate('stories'); }} back={() => navigate('import')} />}
    {view === 'stories' && <Suspense fallback={<main className="layout player" role="status">Открываем сторис…</main>}>
      <Player slides={deck} index={playerIndex} select={setPlayerSlide} back={() => navigate('review')}
        customArt={settings.customArt} allowMetadata={metadata}
        pending={catalog.busy && catalog.progress ? `Метаданные подгружаются · ${fmt(catalog.progress.done)} из ${fmt(catalog.progress.total)}` : undefined} />
    </Suspense>}
    <footer className="layout site-footer"><span>◉ ПЕРЕМОТКА</span><span>Сделано для любопытных ушей.</span></footer>
    <dialog className="dialog about-dialog" ref={help}><div className="dialog-head"><h2>О Перемотке</h2><button className="button ghost" onClick={() => help.current?.close()}>Закрыть</button></div>
      <p>Приложение превращает историю Last.fm в сторис. Файл остаётся в памяти вкладки, а настройки, чёрный список и кэш метаданных сохраняются в этом браузере.</p>
      <p>Теги ищем для топ-75 артистов; недостающие обложки и превью в квизе и на диджей-пульте можно подгрузить сразу по нажатию. Если каталожных тегов нет, жанры оцениваются по названиям.</p>
    </dialog>
  </>;
}
