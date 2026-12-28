import { guess, isLang, type Lang } from './lang/index';
import { about, mini } from './sound/platform';
import { attempt } from './sound/report';

/** 玩家選的語言和聲音，存在手機上，下次開啟沿用。遊戲進度不存 */
export interface Prefs { lang: Lang; music: boolean; sfx: boolean }
/** 開啟畫面（ci/page.mjs 的 pick）也會讀這一份 */
const KEY = 'recoil.prefs';

const web = typeof navigator === 'undefined' ? null : navigator;
/** 沒選過時照系統語言；看不出來時，小遊戲用簡體、網頁用繁體 */
const system = (): Lang => (mini ? guess(about().language ?? '', 'hans') : guess(web?.languages?.find((l) => /^zh/i.test(l)) ?? web?.language ?? '', 'hant'));

export function loadPrefs(): Prefs {
  const raw = attempt('prefs.load', () => (mini ? mini.getStorageSync?.(KEY) : globalThis.localStorage?.getItem(KEY)));
  let old: Partial<Prefs> = {};
  try {
    old = (typeof raw === 'string' && raw ? JSON.parse(raw) : {}) as Partial<Prefs>;
  } catch {
    // 內容壞了就當作沒存過
  }
  return { lang: isLang(old?.lang) ? old.lang : system(), music: old?.music !== false, sfx: old?.sfx !== false };
}
export function savePrefs(p: Prefs): void {
  const text = JSON.stringify(p);
  attempt('prefs.save', () => (mini ? mini.setStorageSync?.(KEY, text) : globalThis.localStorage?.setItem(KEY, text)));
}
