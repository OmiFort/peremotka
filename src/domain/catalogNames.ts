import { tidy } from './clean';

export const apiArtist = (name: string) => tidy(name).replace(/\s*[-–—]\s*(?:topic|тема)$/iu, '').trim();
export const apiTitle = (name: string) => tidy(name).replace(/🅴\ufe0f?/g, '')
  .replace(/\s*[[(](?:official (?:music )?video|official audio|explicit)[\])]/gi, '').trim();

export const catalogKey = (name = '') => tidy(name).normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/['’‘ʼ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const credits = /\s*[\[(]\s*(?:feat(?:uring)?|ft)\.?\s+[^\])]*[\])]\s*|\s+(?:feat(?:uring)?|ft)\.?\s+.*$/giu;
export const withoutCredits = (name: string) => name.replace(credits, ' ').trim();
export function simpleArtist(name: string) {
  const clean = withoutCredits(apiArtist(name));
  // Only for the fallback: e.g. "Florence + the Machine" still gets a strict lookup first.
  return clean.split(/\s*(?:[,;&×]|\s+x\s+|\s+with\s+)\s*/iu)[0]?.trim() || clean;
}
export function simpleTitle(name: string) {
  let title = withoutCredits(apiTitle(name));
  // Strip innermost groups first so nested version labels don't leave stray brackets.
  while (/\([^()[\]]*\)|\[[^()[\]]*\]/.test(title)) title = title.replace(/\([^()[\]]*\)|\[[^()[\]]*\]/g, ' ');
  return tidy(title
    .replace(/\s+[-–—:]\s+.*$/u, '')
    .replace(/(?:\s+(?:sped[\s-]*up|slowed(?:\s*(?:&|\+)\s*reverb)?|nightcore|remix|cover|ost|remaster(?:ed)?(?:\s+\d{4})?|live)\s*)+$/iu, ''));
}
