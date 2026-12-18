import { toBlob } from 'html-to-image';

const fontCache = new Map<string, Promise<string>>();
function toDataUrl(url: string) {
  const exists = fontCache.get(url);
  if (exists) return exists;
  const task = fetch(url).then(response => {
    if (!response.ok) throw new Error('Не удалось загрузить шрифт.');
    return response.blob();
  }).then(blob => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  })).catch(error => { fontCache.delete(url); throw error; });
  fontCache.set(url, task);
  return task;
}

function fontCss(node: HTMLElement) {
  const used = [...new Set([...node.textContent!].map(c => c.codePointAt(0)!))];
  const rules: Promise<string>[] = [];
  for (const sheet of document.styleSheets) {
    let list: CSSRuleList;
    try { list = sheet.cssRules; } catch { continue; }
    for (const rule of list) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const ranges = rule.style.getPropertyValue('unicode-range');
      if (ranges && !ranges.split(',').some(range => {
        const [low, high = low] = range.trim().slice(2).split('-');
        return used.some(c => c >= parseInt(low.replace(/\?/g, '0'), 16) && c <= parseInt(high.replace(/\?/g, 'f'), 16));
      })) continue;
      const source = rule.style.getPropertyValue('src');
      const woff2 = /url\(["']?([^)"']+)["']?\)\s*format\(["']?woff2["']?\)/i.exec(source);
      if (!woff2) continue;
      rules.push(toDataUrl(new URL(woff2[1], sheet.href || document.baseURI).href).then(data =>
        `@font-face{${rule.style.cssText.replace(/src:[^;]+;/i, `src:url("${data}") format("woff2");`)}}`));
    }
  }
  return Promise.all(rules).then(styles => styles.join('\n'));
}

export async function downloadCard(node: HTMLElement, name: string, video?: HTMLVideoElement | null) {
  const still = node.querySelector<HTMLImageElement>('[data-art-frame]');
  const poster = still?.getAttribute('src');
  if (still && video && video.readyState >= 2 && video.videoWidth && video.videoHeight) {
    try {
      const frame = document.createElement('canvas');
      const scale = Math.min(1, 1080 / Math.max(video.videoWidth, video.videoHeight));
      frame.width = Math.max(1, Math.round(video.videoWidth * scale));
      frame.height = Math.max(1, Math.round(video.videoHeight * scale));
      const context = frame.getContext('2d');
      if (context) {
        context.drawImage(video, 0, 0, frame.width, frame.height);
        still.src = frame.toDataURL('image/png');
        await still.decode();
      }
    } catch { if (poster) still.src = poster; }
  }
  try { await saveCard(node, name); }
  finally { if (still && poster) still.src = poster; }
}

async function saveCard(node: HTMLElement, name: string) {
  await document.fonts.ready;
  const fontEmbedCSS = await fontCss(node);
  const blob = await toBlob(node, { width: 360, height: 640, pixelRatio: 3, fontEmbedCSS });
  if (!blob) throw new Error('Браузер не создал PNG. Попробуй Chrome или Firefox.');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = `peremotka-${name}.png`;
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
