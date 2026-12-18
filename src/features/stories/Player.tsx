import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowDownToLine, ArrowLeft, ChevronLeft, ChevronRight, List, Maximize, Minimize, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Pad, Slide } from '../../domain/deck';
import { freshPreview, previewCatalog, type QuizRound } from '../../domain/recap';
import { Card } from './Card';
import { downloadCard } from './export';
import { selectArtwork } from './art';
import { usePreviewAudio } from './usePreviewAudio';
import { storyDuration, useStoryTimer } from './useStoryTimer';
import { useOnDemandMedia } from './useOnDemandMedia';

export function Player({ slides, index, select, back, pending, customArt, allowMetadata }: {
  slides: Slide[]; index: number; select: (i: number) => void; back: () => void; pending?: string; customArt: boolean; allowMetadata: boolean;
}) {
  const active = Math.min(index, slides.length - 1);
  const slide = slides[active];
  const [pagination, setPagination] = useState({ id: '', page: 0 });
  const pageSize = slide?.kind === 'favorites' ? 6 : 12;
  const paginatedBars = slide?.kind === 'compare' && slide.id === 'months' && slide.bars[0]?.label.length >= 3;
  const pages = Math.max(1, Math.ceil((slide?.kind === 'ranking' || slide?.kind === 'favorites' ? slide.entries.length : paginatedBars ? slide.bars.length : 1) / pageSize));
  const page = pagination.id === slide?.id ? Math.min(pagination.page, pages - 1) : 0;
  const offset = page * pageSize;
  const visible = pages <= 1 || !slide ? slide : slide.kind === 'ranking'
    ? { ...slide, entries: slide.entries.slice(offset, offset + pageSize) }
    : slide.kind === 'favorites'
    ? { ...slide, entries: slide.entries.slice(offset, offset + pageSize) }
    : slide.kind === 'compare' ? { ...slide, bars: slide.bars.slice(offset, offset + pageSize) } : slide;
  const scaleMax = paginatedBars ? Math.max(1, ...slide.bars.map(bar => bar.value)) : undefined;
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState('');
  const [direction, setDirection] = useState(1);
  const [full, setFull] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [motionOptIn, setMotionOptIn] = useState(false);
  const [manualVideo, setManualVideo] = useState(false);
  const [choices, setChoices] = useState<Record<string, number>>({});
  const [round, setRound] = useState<QuizRound>();
  const [pickedPad, setPickedPad] = useState<Pad>();
  const [listOpen, setListOpen] = useState(false);
  const choice = slide ? choices[slide.id] : undefined;
  const interactive = useOnDemandMedia(slide?.id, allowMetadata);
  const preview = freshPreview(slide?.kind === 'pads' || slide?.kind === 'musicQuiz' ? interactive.media?.preview : slide?.preview);
  const sound = usePreviewAudio(preview);
  const playerRef = useRef<HTMLElement>(null);
  const fallbackTimer = useRef<number | undefined>(undefined);
  const reduced = useReducedMotion();
  const autoAdvance = !reduced || motionOptIn;
  const still = !autoAdvance && !manualVideo;
  // Metadata updates the copy and audio more often than it changes the actual slide IDs.
  const deckKey = slides.map(s => s.id).join(',');
  const art = useMemo(() => customArt ? selectArtwork(deckKey ? deckKey.split(',') : []) : {}, [deckKey, customArt]);
  const exportRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDialogElement>(null);
  const goTo = (i: number, manual = true) => {
    if (exporting || i === active) return;
    if (manual) setManualVideo(true);
    setDirection(i > active ? 1 : -1);
    setPagination({ id: '', page: 0 });
    select(i);
  };
  const prev = () => goTo(Math.max(0, active - 1));
  const next = () => goTo(Math.min(slides.length - 1, active + 1));
  const duration = storyDuration(slide, pages, active === slides.length - 1);
  const progressBar = useStoryTimer(slide?.id, duration, !sound.paused && !exporting && !listOpen && autoAdvance,
    () => goTo(Math.min(slides.length - 1, active + 1), false));
  const playbackPaused = sound.paused || still;
  const togglePlayback = () => {
    interactive.silence();
    if (playbackPaused) setMotionOptIn(true);
    if (!still || sound.paused) sound.togglePause();
  };
  useEffect(() => {
    const root = playerRef.current;
    const sync = () => {
      const active = document.fullscreenElement === root;
      setFull(active);
      if (active) { clearTimeout(fallbackTimer.current); setImmersive(false); }
    };
    document.addEventListener('fullscreenchange', sync);
    return () => { document.removeEventListener('fullscreenchange', sync); clearTimeout(fallbackTimer.current); };
  }, []);
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (listRef.current?.open || e.altKey || e.ctrlKey || e.metaKey || (e.target instanceof HTMLElement && e.target.matches('input, textarea, select'))) return;
      if (e.key === 'Escape' && immersive) setImmersive(false);
      if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
      if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [active, slides.length, select, exporting, immersive]);
  if (!slide || !visible) return null;
  const expanded = full || immersive;
  const choose = (i: number) => {
    if (exporting) return;
    setChoices(current => ({ ...current, [slide.id]: i }));
    if (slide.kind === 'pads') {
      const pad = slide.pads[i];
      setPickedPad(pad);
      interactive.choose(pad, sound.playSelection);
    }
  };
  const freshRound = (): QuizRound | undefined => slide.kind === 'musicQuiz'
    ? { questions: slide.questions, answers: [], step: 0, done: false } : undefined;
  const answerQuestion = (id: string) => {
    if (slide.kind !== 'musicQuiz' || exporting) return;
    const state = round ?? freshRound();
    const current = state?.questions[state.step];
    if (!current || !state || state.done || state.answers[state.step] !== undefined) return;
    const picked = current.options.find(o => o.id === id);
    if (!picked) return;
    const live = slide.questions[state.step];
    const correct = current.options.find(o => o.id === current.correct);
    // Keep the question and its correct answer stable while catalog previews load.
    const fresh = live?.options.find(o => o.id === picked.id);
    const option = { ...picked, ...fresh, lookup: fresh?.lookup ?? picked.lookup };
    const candidate = option.preview || option.lookup ? option : live?.options.find(o => o.id === current.correct) ?? correct;
    const answers = [...state.answers];
    answers[state.step] = id;
    setRound({ ...state, answers });
    interactive.choose(candidate, sound.playSelection);
  };
  const advanceQuiz = () => {
    if (exporting) return;
    const state = round ?? freshRound();
    const current = state?.questions[state.step];
    if (!state || !current || state.done || (current.options.length > 0 && state.answers[state.step] === undefined)) return;
    const answers = [...state.answers];
    answers[state.step] ??= null;
    const done = state.step === state.questions.length - 1;
    setRound({ ...state, answers, step: done ? state.step : state.step + 1, done });
    if (!done) interactive.clear();
  };
  async function toggleFullscreen() {
    if (immersive) { setImmersive(false); return; }
    if (document.fullscreenElement === playerRef.current) {
      await document.exitFullscreen().catch(() => undefined);
      return;
    }
    try {
      const root = playerRef.current;
      if (!root?.requestFullscreen) throw new Error();
      clearTimeout(fallbackTimer.current);
      fallbackTimer.current = window.setTimeout(() => {
        if (document.fullscreenElement !== root) setImmersive(true);
      }, 700);
      await root.requestFullscreen();
      clearTimeout(fallbackTimer.current);
      if (document.fullscreenElement !== root) setImmersive(true);
    } catch { clearTimeout(fallbackTimer.current); setImmersive(true); }
  }
  async function save() {
    const card = exportRef.current?.firstElementChild as HTMLElement | undefined;
    if (!card || !slide) return;
    setExporting(true);
    setMessage('');
    const video = playerRef.current?.querySelector<HTMLVideoElement>(`[data-story="${slide.id}"] video`);
    try { await downloadCard(card, `${slide.id}${pages > 1 ? `-${page + 1}` : ''}`, video); setMessage('PNG готов'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Не удалось скачать PNG'); }
    finally { setExporting(false); }
  }
  return <main ref={playerRef} className={`player layout${expanded ? ' expanded' : ''}${immersive ? ' immersive' : ''}`}>
    <div className="player-top"><button className="button ghost player-back" disabled={exporting} onClick={back}><ArrowLeft size={17} /> К проверке</button>
      <div className="player-top-actions">
        <button className="button ghost player-list" disabled={exporting} onClick={() => {
          listRef.current?.showModal(); setListOpen(true);
        }}><List size={17} /> Все слайды</button>
        <button className="button ghost fullscreen-button" aria-pressed={expanded} onClick={() => void toggleFullscreen()}>
          {expanded ? <Minimize size={17} /> : <Maximize size={17} />}{expanded ? 'Выйти' : 'На весь экран'}</button>
      </div>
    </div>
    <div className="player-stage">
      <button aria-label="Предыдущий слайд" className="icon-btn player-arrow" disabled={active === 0} onClick={prev}><ChevronLeft /></button>
      <div className="story-frame" onClick={e => {
        if (slide.kind === 'musicQuiz' && !round?.done) return;
        if (e.target instanceof Element && e.target.closest('.card-interactive,button,a,input')) return;
        const bounds = e.currentTarget.getBoundingClientRect();
        if (e.clientX < bounds.left + bounds.width / 2) prev();
        else next();
      }}>
        <div className="story-progress" aria-label={`Слайд ${active + 1} из ${slides.length}`}>
          {slides.map(({ id }, i) => <i key={id} className={i < active || (i === active && !duration) ? 'passed' : ''}>
            {i === active && duration > 0 ? <span ref={progressBar} className="story-progress-fill" /> : null}
          </i>)}
        </div>
        <AnimatePresence initial={false} mode="popLayout" custom={direction}>
          <motion.div key={slide.id} custom={direction}
            variants={{ enter: (d: number) => ({ opacity: 0, x: reduced ? 0 : d * 45 }), idle: { opacity: 1, x: 0 },
              exit: (d: number) => ({ opacity: 0, x: reduced ? 0 : -d * 45 }) }}
            initial="enter" animate="idle" exit="exit" transition={{ duration: reduced ? 0 : .24 }} className="story-move" data-story={slide.id}>
            <Card slide={visible} index={active} length={slides.length} offset={offset} scaleMax={scaleMax} artwork={art[slide.id]}
              still={still} paused={sound.paused} choice={choice} onChoose={choose} round={round}
               onQuizAnswer={answerQuestion} onQuizNext={advanceQuiz} onQuizFinish={next} pickedPad={pickedPad} interactiveMedia={interactive.media} />
          </motion.div>
        </AnimatePresence>
      </div>
      <button aria-label="Следующий слайд" className="icon-btn player-arrow" disabled={active === slides.length - 1} onClick={next}><ChevronRight /></button>
    </div>
    {pages > 1 && <div className="player-controls story-pages">
      <button className="button ghost" disabled={exporting || page === 0} onClick={() => setPagination({ id: slide.id, page: page - 1 })}>Пред. месяцы</button>
      <span>{page + 1} / {pages}</span>
      <button className="button ghost" disabled={exporting || page + 1 === pages} onClick={() => setPagination({ id: slide.id, page: page + 1 })}>След. месяцы</button>
    </div>}
    <div className="player-controls playback-dock">
      <button type="button" className="icon-btn pause-media" onClick={togglePlayback} aria-label={playbackPaused ? 'Продолжить сторис' : 'Пауза сторис'}
        aria-pressed={playbackPaused} title={playbackPaused ? 'Продолжить' : 'Пауза'}>{playbackPaused ? <Play size={16}/> : <Pause size={16}/>}</button>
      <div className="sound-controls">
        <button type="button" className="icon-btn" aria-pressed={sound.enabled} aria-label={sound.enabled ? 'Выключить звук' : 'Включить звук'}
          title={sound.enabled ? 'Выключить звук' : 'Включить звук'} onClick={() => { interactive.silence(); sound.toggle(); }}>
          {sound.enabled && sound.volume > 0 ? <Volume2 size={17} /> : <VolumeX size={17} />}
        </button>
        <input type="range" min="0" max="1" step=".05" aria-label="Громкость" value={sound.volume}
          onChange={e => sound.setVolume(Number(e.target.value))} />
      </div>
      <button className="button primary download-png" aria-label={exporting ? 'Готовим PNG' : 'Скачать PNG'} disabled={exporting} onClick={save}>
        <ArrowDownToLine size={17} /> {exporting ? 'Готовим PNG…' : <><span className="png-long">Скачать</span> PNG</>}</button>
    </div>
    <div className="now-playing" role="status">{sound.current ? <><span>Сейчас играет:</span> {sound.current.artist} — {sound.current.title}{sound.current.related ? ' · другая версия' : ''}</>
      : sound.error || interactive.media?.status || (sound.paused ? 'Воспроизведение на паузе'
        : sound.enabled ? !preview ? 'У этой карточки нет аудиопревью' : `Загружаем превью ${previewCatalog(preview)}…`
          : 'Аудиопревью iTunes и Deezer · звук можно включить')}</div>
    <p className="player-help" role="status">{message || pending || (slide.kind === 'musicQuiz' && !round?.done
      ? 'Автолистание остановлено, пока ты отвечаешь' : '1080 × 1920 · листай тапом или стрелками')}</p>
    <div ref={exportRef} className="export-frame" aria-hidden="true"><Card slide={visible} index={active} length={slides.length}
      offset={offset} scaleMax={scaleMax} artwork={art[slide.id]} choice={choice} round={round} pickedPad={pickedPad} interactiveMedia={interactive.media} still /></div>
    <dialog ref={listRef} className="dialog slides-dialog" onClose={() => setListOpen(false)}><div className="dialog-head"><h2>Все слайды</h2><button className="button ghost" onClick={() => listRef.current?.close()}>Закрыть</button></div>
      <ol>{slides.map((item, i) => <li key={item.id}><button className={i === active ? 'current-slide' : ''} onClick={() => {
        goTo(i); listRef.current?.close();
      }}><span>{String(i + 1).padStart(2, '0')}</span>{item.title}</button></li>)}</ol>
    </dialog>
  </main>;
}
