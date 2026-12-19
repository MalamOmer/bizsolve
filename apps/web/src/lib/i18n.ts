import { HA } from './ha';

export type Lang = 'en' | 'ha';
export const LANGS: [Lang, string][] = [['en', 'English'], ['ha', 'Hausa']];
const KEY = 'bizsolve.lang';

function read(): Lang {
  try {
    return globalThis.localStorage?.getItem(KEY) === 'ha' ? 'ha' : 'en';
  } catch {
    return 'en';
  }
}

let lang: Lang = read();

export function getLang(): Lang {
  return lang;
}

/** Changes the language. The app reloads so every screen picks it up. */
export function setLang(next: Lang, reload = true): void {
  lang = next;
  try {
    globalThis.localStorage?.setItem(KEY, next);
  } catch {
    /* private mode: the choice lasts until the app closes */
  }
  if (reload && typeof location !== 'undefined') location.reload();
}

/** The locale for dates and times. */
export function locale(): string {
  return lang === 'ha' ? 'ha-NG' : 'en-NG';
}

/**
 * Translates an English sentence. The English text is the key, so anything not yet
 * translated shows in English. `{name}` style blanks are filled from vars.
 */
export function t(text: string, vars?: Record<string, string | number>, to: Lang = lang): string {
  const out = to === 'ha' ? HA[text] ?? text : text;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : out;
}
