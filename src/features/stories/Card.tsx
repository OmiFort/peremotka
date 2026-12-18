import type { CSSProperties } from 'react';
import { Disc3, Radio, Sparkles } from 'lucide-react';
import type { Pad, Slide } from '../../domain/deck';
import { fmt } from '../../domain/model';
import { StageArt } from './StageArt';
import type { Artwork } from './art';
import { previewCatalog, type QuizRound } from '../../domain/recap';
import { MusicQuiz } from './MusicQuiz';
import type { InteractiveMedia } from './useOnDemandMedia';

export function Disc({ className = '' }: { className?: string }) {
  return <svg className={className} viewBox="0 0 300 300" fill="none" aria-hidden="true">
    <circle cx="150" cy="150" r="141" stroke="currentColor" strokeWidth="2" />
    {Array.from({ length: 12 }, (_, i) => <circle key={i} cx="150" cy="150" r={132 - i * 7.7} stroke="currentColor" opacity={i % 3 === 0 ? '.72' : '.38'} />)}
    <circle cx="150" cy="150" r="42" fill="currentColor" />
    <path d="M150 127v46m-23-23h46m-39-16 32 32m-32 0 32-32" stroke="var(--disc-hole,#d5fc51)" strokeWidth="2" />
    <circle cx="150" cy="150" r="4" fill="var(--disc-hole,#d5fc51)" />
  </svg>;
}

function Wave({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return <svg className="card-wave" viewBox="0 0 360 112" role="img" aria-label="Амплитуда по часам суток">
    <path d="M0 56h360M0 28h360M0 84h360" stroke="currentColor" opacity=".22" strokeDasharray="4 4" />
    {values.map((n, i) => {
      const x = i * 15 + 7;
      const half = 3 + n / max * 48;
      return <path key={i} d={`M${x} ${56 - half}v${2 * half}`} stroke="currentColor" strokeWidth="6" strokeLinecap="round" opacity={n ? .95 : .35} />;
    })}
  </svg>;
}

const compactValue = (s: string) => s.length > 10 ? ' compact' : '';
function Sleeve({ url, large = false }: { url?: string; large?: boolean }) {
  return <div className={`record-sleeve${large ? ' sleeve-large' : ''}`} aria-hidden="true">
    <Disc3 className="sleeve-logo" strokeWidth={1.3} />
    {url && <img src={url} alt="" draggable={false} onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />}
  </div>;
}
export function Card({ slide, index, length, offset = 0, scaleMax, artwork, still = false, paused = false, choice, onChoose, round, onQuizAnswer, onQuizNext, onQuizFinish, pickedPad, interactiveMedia }: {
  slide: Slide; index: number; length: number; offset?: number; scaleMax?: number; artwork?: Artwork; still?: boolean; paused?: boolean;
  choice?: number; onChoose?: (i: number) => void;
  round?: QuizRound; onQuizAnswer?: (id: string) => void; onQuizNext?: () => void; onQuizFinish?: () => void;
  pickedPad?: Pad; interactiveMedia?: InteractiveMedia;
}) {
  const pad = slide.kind === 'pads' && choice !== undefined ? pickedPad ?? slide.pads[choice] : undefined;
  const padPreview = interactiveMedia?.preview ?? pad?.preview;
  const answer = slide.kind === 'quiz' && choice !== undefined ? slide.options[choice] : undefined;
  return <article data-card={slide.id} className={`story-card theme-${pad?.theme ?? slide.theme} kind-${slide.kind}${slide.id === 'short-tracks' ? ' short-card' : ''}${artwork ? ' illustrated' : ''}`}>
    {artwork && <StageArt artwork={artwork} still={still} paused={paused} />}
    <div className="card-meta"><span>◉ ПЕРЕМОТКА</span><span>{String(index + 1).padStart(2, '0')} / {length}</span></div>
    <div className="card-head"><div className="card-label">{slide.label}</div><h2>{slide.title}</h2></div>
    <div className="card-content">
      {slide.kind === 'number' && <>
        <div className={`card-number${compactValue(slide.value)}`}>{slide.value}</div><div className="card-unit">{slide.unit}</div>
        {slide.cover ? <Sleeve url={slide.cover} large /> : <Disc className="card-disc" />}
      </>}
      {slide.kind === 'ranking' && <ol className={`card-rank${slide.entries.length > 6 ? ' dense' : ''}`}>
        {slide.entries.map((entry, i) => <li key={i}><span className="rank-index">{String(offset + i + 1).padStart(2, '0')}</span>
          <div className={`rank-track${entry.cover ? ' with-cover' : ''}`}>
            {entry.cover && <Sleeve url={entry.cover} />}
            <div className="rank-name"><strong>{entry.label}</strong>{entry.note && <small>{entry.note}</small>}{entry.detail && <small className="rank-detail">{entry.detail}</small>}</div>
          </div>
          <b className="rank-value">{entry.value}</b></li>)}
      </ol>}
      {slide.kind === 'pair' && <div className="card-pair">{slide.entries.map((entry, i) => <div key={i} className={entry.cover ? 'pair-with-cover' : ''}>
        {entry.cover && <Sleeve url={entry.cover} />}<div><span>{entry.label}</span><strong>{entry.value}</strong>{entry.note && <small>{entry.note}</small>}</div>
      </div>)}</div>}
      {slide.kind === 'compare' && <div className={`card-bars${slide.bars.length > 12 ? ' dense-bars' : ''}`}>
        {slide.bars.map((bar, i) => <div key={i} aria-label={`${bar.label}: ${fmt(bar.value)}`}>
          <span>{slide.bars.length <= 12 || i % 5 === 0 ? bar.label : ''}</span><i style={{ '--bar': `${bar.value / (scaleMax ?? (slide.percent ? 100 : Math.max(1, ...slide.bars.map(b => b.value)))) * 100}%` } as CSSProperties} />
          {slide.bars.length <= 12 && <b>{fmt(bar.value)}{slide.percent ? '%' : ''}</b>}
        </div>)}
      </div>}
      {slide.kind === 'grid' && <div className="card-grid" style={{ '--cols': slide.columns } as CSSProperties}>
        {slide.headers?.map(h => <span key={h}>{h}</span>)}
        {slide.cells.map((n, i) => <i key={i} title={n >= 0 ? `${fmt(n)} скроблов` : undefined}
          aria-label={n >= 0 ? `${fmt(n)} скроблов` : undefined}
          style={{ '--alpha': n < 0 ? 0 : .12 + .88 * Math.sqrt(n / Math.max(1, ...slide.cells)) } as CSSProperties}>
          {n >= 0 ? i - slide.cells.findIndex(v => v >= 0) + 1 : ''}
        </i>)}
      </div>}
      {slide.kind === 'heat' && <div className="card-heat">
        <div className="heat-scale"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
        {slide.cells.map((row, i) => <div className="heat-row" key={i}>
          <span>{slide.labels[i]}</span>{row.map((n, j) => <i key={j} title={`${slide.labels[i]} · ${j}:00 · ${n}`} aria-label={`${slide.labels[i]}, ${j}:00, ${n}`}
            style={{ opacity: .14 + .86 * Math.sqrt(n / Math.max(1, ...slide.cells.flat())) }} />)}
        </div>)}
      </div>}
      {slide.kind === 'studio' && <>
        <div className={`card-number${compactValue(slide.value)}`}>{slide.value}</div><div className="card-unit">{slide.unit}</div>
        <Wave values={slide.wave} />
      </>}
      {slide.kind === 'poster' && <div className="card-poster">{slide.entries.map((entry, i) => <div key={i}>
        <span>{entry.label}</span><strong>{entry.value}</strong>
      </div>)}</div>}
      {slide.kind === 'tower' && <ol className="genre-tower">
        {slide.entries.map((entry, i) => <li key={entry.label} style={{ '--tier': i } as CSSProperties}>
          <b className="tower-index">{String(i + 1).padStart(2, '0')}</b>
          <div><strong>{entry.label}</strong><small>{entry.note}</small></div><b>{entry.value}</b>
        </li>)}
      </ol>}
      {slide.kind === 'fans' && <ol className="fan-stack">
        {slide.entries.map((entry, i) => <li key={`${i}:${entry.label}`}>
          <div className="fan-details">{entry.cover && <Sleeve url={entry.cover} />}
            <div><strong>{entry.label}</strong><small>{entry.note}</small>{entry.detail && <small>{entry.detail}</small>}</div>
          </div><span className="fan-metal">{entry.value}</span>
        </li>)}
      </ol>}
      {slide.kind === 'favorites' && <div className="month-favorites">
        {slide.entries.map(entry => <section key={entry.month}>
          <h3>{entry.month}</h3>
          {entry.artist || entry.track ? <>
            {entry.artist && <div className="month-artist"><strong>{entry.artist.label}</strong><b>{entry.artist.value}</b></div>}
            {entry.track && <div className="month-track">
              <Sleeve url={entry.track.cover} /><div><strong>{entry.track.label}</strong><small>{entry.track.note}</small></div><b>{entry.track.value}</b>
            </div>}
          </> : <small>Нет чужих скроблов</small>}
        </section>)}
      </div>}
      {slide.kind === 'quiz' && <div className="card-interactive quiz-board">
        <p>В какое время суток ты чаще включал музыку?</p>
        <div className="quiz-tickets">{slide.options.map((option, i) => <button type="button" key={option.label} tabIndex={onChoose ? 0 : -1}
          aria-pressed={choice === i} data-result={answer ? option.correct ? 'correct' : choice === i ? 'wrong' : '' : ''}
          onClick={onChoose ? () => onChoose(i) : undefined}>
          <span>{String(i + 1).padStart(2, '0')}</span><strong>{option.label}</strong>{answer && <small>{option.result}</small>}
        </button>)}</div>
        <div aria-live="polite">{answer && <div key={choice} className="recap-reveal"><strong>{answer.correct ? 'В точку!' : 'Мимо!'}</strong>
          <span>Больше всего скроблов {slide.peaks.join(' и ')}.</span></div>}</div>
      </div>}
      {slide.kind === 'musicQuiz' && <MusicQuiz questions={slide.questions} round={round} answer={onQuizAnswer}
        advance={onQuizNext} finish={onQuizFinish} media={interactiveMedia} />}
      {slide.kind === 'pads' && <div className="card-interactive dj-board">
        <div className="dj-pads">{slide.pads.map((item, i) => <button type="button" key={item.label} tabIndex={onChoose ? 0 : -1}
          className={`dj-pad pad-${item.theme}`} aria-pressed={choice === i} onClick={onChoose ? () => onChoose(i) : undefined}>
          <span>PAD {String(i + 1).padStart(2, '0')}</span><strong>{item.label}</strong>
        </button>)}</div>
        <div aria-live="polite" className="dj-readout">
          {!pad ? <><Radio size={20} /><span>Выбери пэд</span></> : pad.title ? <div className="dj-selection recap-reveal" key={choice}>
            <Sleeve url={interactiveMedia?.cover ?? pad.cover} /><div><strong>{pad.title}</strong><span>{pad.artist} · {fmt(pad.count ?? 0)}×</span>
              <small>{interactiveMedia?.status ?? (padPreview?.related ? `Превью другой версии из ${previewCatalog(padPreview)}`
                : padPreview ? `Аудиопревью ${previewCatalog(padPreview)}` : 'Аудиопревью не найдено')}</small></div>
          </div> : <><Sparkles size={20} /><span>Для этого настроения не нашлось треков.</span></>}
        </div>
      </div>}
    </div>
    {slide.badge && <div className="card-badge"><strong>✦ {slide.badge.title}</strong><span>{slide.badge.note}</span></div>}
    {slide.caption && <div className="card-caption">{slide.caption}</div>}
  </article>;
}
