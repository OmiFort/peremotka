// JSONP executes remote JavaScript. Keep it in an opaque-origin frame, not in the app.
export function deezerJsonp(url: URL, signal: AbortSignal): Promise<unknown> {
  signal.throwIfAborted();
  if (typeof document === 'undefined' || url.origin !== 'https://api.deezer.com') {
    return Promise.reject(new Error('Deezer JSONP is unavailable.'));
  }
  const callback = 'peremotkaDeezer';
  const query = new URL(url);
  query.searchParams.set('output', 'jsonp');
  query.searchParams.set('callback', callback);
  const token = [...crypto.getRandomValues(new Uint32Array(4))].map(x => x.toString(16)).join('-');
  const safe = (value: string) => JSON.stringify(value).replaceAll('<', '\\u003c');
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('title', 'Deezer catalog');
    frame.referrerPolicy = 'no-referrer';
    const finish = (error?: unknown, data?: unknown) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      window.removeEventListener('message', message);
      frame.remove();
      if (error !== undefined) reject(error);
      else resolve(data);
    };
    const abort = () => finish(signal.reason);
    const message = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.origin !== 'null' || event.data?.token !== token) return;
      if (event.data.ok === true) finish(undefined, event.data.payload);
      else finish(new Error('Deezer JSONP не ответил.'));
    };
    const timer = setTimeout(() => finish(new Error('Deezer JSONP: истекло время ожидания.')), 7000);
    signal.addEventListener('abort', abort, { once: true });
    window.addEventListener('message', message);
    frame.srcdoc = `<!doctype html><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://api.deezer.com; base-uri 'none'">
<script>
  const send = (ok, payload) => parent.postMessage({token: ${safe(token)}, ok, payload}, '*');
  window.${callback} = payload => send(true, payload);
  const script = document.createElement('script');
  script.referrerPolicy = 'no-referrer';
  script.onerror = () => send(false);
  script.src = ${safe(query.href)};
  document.head.append(script);
</script>`;
    document.body.append(frame);
  });
}
