import { useEffect, useRef, useState } from 'react';
import { mediaCatalog } from '../../adapters/mediaCatalog';
import { StoreError } from '../../adapters/storeCatalog';
import type { TrackLookup } from '../../domain/model';
import { freshPreview, resolvedPreview, type Preview } from '../../domain/recap';

type Candidate = { lookup?: TrackLookup; preview?: Preview; cover?: string };
export type InteractiveMedia = { preview?: Preview; cover?: string; status?: string };

export function useOnDemandMedia(scene: string | undefined, enabled: boolean) {
  const [chosen, setChosen] = useState<{ scene?: string; media: InteractiveMedia }>();
  const pending = useRef<{ controller: AbortController; autoplay: boolean } | undefined>(undefined);
  useEffect(() => {
    setChosen(current => current?.scene === scene && enabled ? current : undefined);
    return () => { pending.current?.controller.abort(); pending.current = undefined; };
  }, [scene, enabled]);

  function choose(candidate: Candidate | undefined, play: (preview?: Preview) => void) {
    pending.current?.controller.abort();
    pending.current = undefined;
    const preview = freshPreview(candidate?.preview);
    const cover = candidate?.cover ?? preview?.cover;
    const lookup = candidate?.lookup;
    play(preview);
    if (!enabled || !lookup || (preview && cover)) {
      setChosen({ scene, media: { preview, cover } });
      return;
    }

    const request = { controller: new AbortController(), autoplay: true };
    pending.current = request;
    setChosen({ scene, media: { preview, cover, status: 'Ищем обложку и превью в iTunes и Deezer…' } });
    void mediaCatalog.track(lookup, request.controller.signal, { urgent: true, genres: false }).then(meta => {
      if (request.controller.signal.aborted) return;
      const updated = preview ?? resolvedPreview(lookup, meta);
      setChosen({ scene, media: { preview: updated, cover: cover ?? meta.artworkUrl,
        status: updated ? undefined : 'Этой версии нет в доступных превью iTunes и Deezer.' } });
      if (!preview && updated && request.autoplay) play(updated);
    }).catch((error: unknown) => {
      if (request.controller.signal.aborted) return;
      setChosen({ scene, media: { preview, cover, status: error instanceof StoreError && error.status === 429
        ? 'iTunes временно ограничил запросы. Попробуй позже.'
        : 'Не удалось связаться с каталогом. Можно повторить запрос.' } });
    });
  }
  return {
    choose, media: chosen?.scene === scene ? chosen?.media : undefined,
    silence() { if (pending.current) pending.current.autoplay = false; },
    clear() {
      pending.current?.controller.abort();
      pending.current = undefined;
      setChosen(undefined);
    },
  };
}
