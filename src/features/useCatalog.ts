import { useEffect, useState } from 'react';
import { clearEmptyCatalogCache, loadCatalog, type CatalogPlan, type CatalogProgress } from '../adapters/catalog';
import { emptyMetadata, fmt, type Metadata } from '../domain/model';

type CatalogState = { signature: string; apiKey: string; progress: CatalogProgress; data: Metadata; failed?: boolean };
export function useCatalog(plan: CatalogPlan | undefined, apiKey: string, enabled: boolean) {
  const [state, setState] = useState<CatalogState>();
  const [attempt, setAttempt] = useState(0);
  const signature = plan ? JSON.stringify(plan) : '';
  useEffect(() => {
    if (!enabled || !signature) return;
    const request = JSON.parse(signature) as CatalogPlan;
    const total = request.artists.length + request.tracks.length + (request.featured?.length ?? 0);
    if (!total) return;
    const controller = new AbortController();
    setState({ signature, apiKey, progress: { done: 0, total, paused: false }, data: emptyMetadata });
    loadCatalog(request, apiKey, controller.signal, (progress, data) => {
      if (!controller.signal.aborted) setState({ signature, apiKey, progress, data });
    }).catch(() => {
      if (!controller.signal.aborted) setState(s => s?.signature === signature ? { ...s, failed: true } : s);
    });
    return () => controller.abort();
  }, [enabled, signature, apiKey, attempt]);
  const current = enabled && state?.signature === signature && state.apiKey === apiKey ? state : undefined;
  const progress = current?.progress;
  const busy = !!progress && progress.done < progress.total && !current?.failed;
  const data = current?.data ?? emptyMetadata;
  const known = Object.values(data.tracks).filter(m => m.durationMs).length;
  const previews = Object.values(data.tracks).filter(m => m.previewUrl).length;
  const message = !plan ? 'Ждём результата проверки истории.'
    : !plan.artists.length && !plan.tracks.length ? 'Нет скроблов для поиска.'
    : current?.failed ? 'Не удалось закончить загрузку. Уже найденные метаданные сохранены.'
    : busy ? `${progress.provider === 'itunes' ? 'iTunes · до 20 запросов в минуту' : progress.provider === 'lastfm' ? 'Last.fm'
      : progress.provider === 'deezer' ? 'Deezer' : 'Метаданные'} · проверено ${fmt(progress.done)} из ${fmt(progress.total)}. Можно смотреть сторис сразу.`
    : progress ? `Проверено ${fmt(progress.done)} из ${fmt(progress.total)} · длительности: ${fmt(known)}, аудиопревью: ${fmt(previews)}.${progress.paused ? ' Некоторые запросы недоступны; использованы доступные результаты.' : ''}`
    : 'Подготавливаем поиск жанров и длительностей…';
  return {
    data, message, progress, busy,
    retry: () => { clearEmptyCatalogCache(); setAttempt(n => n + 1); },
  };
}
