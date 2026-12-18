import { ArrowRight, Check, X } from 'lucide-react';
import { previewCatalog, quizVerdict, type QuizQuestion, type QuizRound } from '../../domain/recap';
import type { InteractiveMedia } from './useOnDemandMedia';

export function MusicQuiz({ questions, round, answer, advance, finish, media }: {
  questions: readonly QuizQuestion[];
  round?: QuizRound;
  answer?: (id: string) => void;
  advance?: () => void;
  finish?: () => void;
  media?: InteractiveMedia;
}) {
  const steps = round?.questions ?? questions;
  const step = round?.step ?? 0;
  const question = steps[step];
  if (!question) return null;
  const pick = round?.answers[step];
  const revealed = pick !== undefined;
  const correct = question.options.find(o => o.id === question.correct);
  const verdict = round?.done ? quizVerdict(round) : undefined;
  return <section className="card-interactive quiz-board music-quiz">
    <div className="quiz-step" aria-label={`Вопрос ${step + 1} из ${steps.length}`}>
      <span>{step + 1}/{steps.length}</span>
      {steps.map((q, i) => <i key={q.id} className={i <= step ? 'quiz-step-on' : ''} />)}
    </div>
    {verdict ? <div className="quiz-final recap-reveal" aria-live="polite">
      <span>РЕЗУЛЬТАТ</span><strong>{verdict.correct}/{verdict.max}</strong><p>{verdict.line}</p>
      {!!finish && <button className="quiz-next" onClick={finish}>Дальше к топам <ArrowRight size={16} /></button>}
    </div> : <>
      <h3>{question.title}</h3>
      {question.options.length ? <div className="quiz-tickets">
        {question.options.map((option, i) => <button key={option.id} type="button" disabled={revealed}
          aria-pressed={pick === option.id} tabIndex={answer ? 0 : -1}
          data-result={revealed ? option.id === question.correct ? 'correct' : pick === option.id ? 'wrong' : '' : ''}
          onClick={answer ? () => answer(option.id) : undefined}>
          <span>{String(i + 1).padStart(2, '0')}</span><strong>{option.label}</strong>
          {revealed && (option.id === question.correct ? <Check /> : pick === option.id ? <X /> : null)}
        </button>)}
      </div> : <p className="quiz-no-data">В этой истории не хватает данных для вопроса.</p>}
      <div aria-live="polite">{revealed && correct && <div className="music-quiz-answer recap-reveal" key={question.id}>
        {media?.cover && <img className="quiz-answer-cover" src={media.cover} alt="" />}
        <div><strong>{pick === correct.id ? 'В точку!' : `Правильный ответ: ${correct.label}`}</strong>
          <span>{correct.detail ?? correct.label}</span>
          {(media?.status || media?.preview?.related) && <small>{media.status || `Превью другой версии из ${previewCatalog(media.preview)}`}</small>}</div>
      </div>}</div>
      {!!advance && (revealed || !question.options.length) && <button className="quiz-next" onClick={advance}>
        {step + 1 === steps.length ? 'Показать результат' : revealed ? 'Следующий вопрос' : 'Пропустить вопрос'} <ArrowRight size={15} />
      </button>}
    </>}
  </section>;
}
