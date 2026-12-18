import { useEffect, useRef } from 'react';
import { artUrl, posterUrl, type Artwork } from './art';

export function StageArt({ artwork, still, paused }: { artwork: Artwork; still: boolean; paused: boolean }) {
  const loop = useRef<HTMLVideoElement>(null);
  const video = artwork.scene?.endsWith('.mp4');
  const poster = video && artwork.scene ? posterUrl(artwork.scene) : undefined;
  useEffect(() => {
    const element = loop.current;
    if (!element) return;
    if (paused) element.pause();
    else void element.play().catch(() => undefined);
  }, [paused, still, artwork.scene]);
  return <div className={`card-art${artwork.scene ? ' with-scene' : ''}`} aria-hidden="true">
    {video ? <>
      <img className="art-scene" data-art-frame src={poster} alt="" />
      {!still && <video ref={loop} className="art-scene art-loop" src={artUrl(artwork.scene!)} poster={poster}
        autoPlay={!paused} loop muted playsInline preload="metadata" tabIndex={-1} />}
    </> : artwork.scene && <img className="art-scene" src={artUrl(artwork.scene)} alt="" />}
    {artwork.scene && <div className="art-shade" />}
    {artwork.stickers?.map(({ file, style }, i) => <img className={`story-sticker sticker-${style} sticker-${i}`} src={artUrl(file)} alt="" key={file} />)}
  </div>;
}
