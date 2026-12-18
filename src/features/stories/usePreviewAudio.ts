import { useEffect, useRef, useState } from 'react';
import type { Preview } from '../../domain/recap';

type Channel = { audio: HTMLAudioElement; track: Preview };
export function usePreviewAudio(track: Preview | undefined) {
  const [enabled, setEnabled] = useState(false);
  const [paused, setPaused] = useState(false);
  const [volume, setVolume] = useState(.55);
  const [current, setCurrent] = useState<Preview>();
  const [error, setError] = useState('');
  const peak = useRef(.55);
  const main = useRef<Channel | undefined>(undefined);
  const leaving = useRef<Channel | undefined>(undefined);
  const frame = useRef(0);
  const serial = useRef(0);

  function discard(channel?: Channel) {
    if (!channel) return;
    channel.audio.pause();
    channel.audio.removeAttribute('src');
    channel.audio.load();
  }
  function stop(retain = false) {
    serial.current++;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    discard(leaving.current);
    leaving.current = undefined;
    if (retain) main.current?.audio.pause();
    else { discard(main.current); main.current = undefined; }
    setCurrent(undefined);
  }

  function start(next: Preview | undefined) {
    if (!next) { stop(); return; }
    if (main.current?.track.url === next.url) {
      const channel = main.current;
      if (!channel.audio.paused) { setCurrent(next); return; }
      const request = ++serial.current;
      channel.audio.volume = peak.current;
      channel.audio.play().then(() => { if (serial.current === request) setCurrent(next); })
        .catch(() => { if (serial.current === request) { setCurrent(undefined); setError('Превью недоступно. Нажми «Звук», чтобы попробовать снова.'); } });
      return;
    }

    const request = ++serial.current;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    discard(leaving.current);
    const old = main.current;
    leaving.current = old;
    const audio = new Audio(next.url);
    audio.preload = 'none';
    audio.loop = true;
    audio.volume = 0;
    const channel = { audio, track: next };
    main.current = channel;
    setError('');
    audio.addEventListener('error', () => {
      if (main.current !== channel || serial.current !== request) return;
      stop();
      setError('Превью недоступно. Нажми «Звук», чтобы попробовать снова.');
    }, { once: true });
    audio.play().then(() => {
      if (serial.current !== request) return;
      setCurrent(next);
      const started = performance.now();
      const prior = old?.audio.volume ?? 0;
      const fade = (time: number) => {
        if (serial.current !== request) return;
        const progress = Math.max(0, Math.min(1, (time - started) / 420));
        audio.volume = peak.current * progress;
        if (old) old.audio.volume = prior * (1 - progress);
        if (progress < 1) frame.current = requestAnimationFrame(fade);
        else { frame.current = 0; discard(old); leaving.current = undefined; }
      };
      frame.current = requestAnimationFrame(fade);
    }).catch(() => {
      if (serial.current !== request) return;
      stop();
      setError('Превью недоступно. Нажми «Звук», чтобы попробовать снова.');
    });
  }

  useEffect(() => {
    if (!enabled || paused) return;
    if (main.current?.track.url !== track?.url || !main.current) start(track);
  }, [enabled, paused, track?.url]);
  useEffect(() => () => {
    serial.current++;
    cancelAnimationFrame(frame.current);
    discard(main.current);
    discard(leaving.current);
  }, []);

  return {
    enabled, paused, current, volume, error,
    toggle() {
      if (enabled && !error) {
        setEnabled(false); setError(''); stop(true);
      } else {
        setEnabled(true); setError('');
        if (!paused) start(track);
      }
    },
    playSelection(next?: Preview) {
      if (!next) { stop(); return; }
      setEnabled(true); setPaused(false); setError(''); start(next);
    },
    togglePause() {
      setPaused(!paused);
      if (!paused) stop(true);
      else if (enabled) { setError(''); start(track); }
    },
    setVolume(value: number) {
      setVolume(value); peak.current = value;
      if (main.current && !frame.current) main.current.audio.volume = value;
    },
  };
}
