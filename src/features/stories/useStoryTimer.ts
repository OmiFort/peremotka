import { useEffect, useRef, useState } from 'react';
import type { Slide } from '../../domain/deck';

export function storyDuration(slide: Slide | undefined, pages: number, last: boolean) {
  if (!slide || last || pages > 1 || ['musicQuiz', 'quiz', 'pads'].includes(slide.kind)) return 0;
  return ['favorites', 'ranking', 'compare', 'fans', 'tower', 'heat', 'grid'].includes(slide.kind) ? 19000 : 13000;
}

export function useStoryTimer(id: string | undefined, duration: number, running: boolean, advance: () => void) {
  const fill = useRef<HTMLSpanElement>(null);
  const animation = useRef<Animation | undefined>(undefined);
  const onAdvance = useRef(advance);
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState !== 'hidden');
  useEffect(() => { onAdvance.current = advance; }, [advance]);
  useEffect(() => {
    const change = () => setPageVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  useEffect(() => {
    if (!duration || !fill.current?.animate) return;
    const track = fill.current.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
      duration, fill: 'both',
    });
    track.pause();
    animation.current = track;
    track.onfinish = () => {
      // Other app dialogs (e.g. help) also take precedence over a timer tick.
      if (document.querySelector('dialog[open]')) { track.currentTime = 0; track.play(); return; }
      onAdvance.current();
    };
    return () => {
      track.onfinish = null;
      track.cancel();
      animation.current = undefined;
    };
  }, [id, duration]);
  useEffect(() => {
    if (running && pageVisible) animation.current?.play();
    else animation.current?.pause();
  }, [running, pageVisible, id, duration]);
  return fill;
}
