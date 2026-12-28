import { levelUnlocked, LEVELS, type CampaignProgress, type GoalProgress, type LevelResult } from '../sim/campaign';
import type { Level, Star } from '../sim/levels';
import type { ShipId } from '../sim/ships';
import { hans } from './hans';
import { hant, type Table } from './hant';

export type { Table };
/** 有哪些語言。加一種：寫一份 Table、在這裡登記、畫三個標題字（素材名稱用 logo 開頭） */
export const LANGS = {
  hant: { table: hant, tag: 'zh-Hant', fonts: '"PingFang TC", "Noto Sans TC", "Noto Sans CJK TC", "Microsoft JhengHei"', logo: ['logo-0', 'logo-1', 'logo-2'] },
  hans: { table: hans, tag: 'zh-Hans', fonts: '"PingFang SC", "Noto Sans SC", "Noto Sans CJK SC", "Microsoft YaHei"', logo: ['logo-s0', 'logo-s1', 'logo-s2'] },
} as const;
export type Lang = keyof typeof LANGS;
export const isLang = (v: unknown): v is Lang => typeof v === 'string' && Object.prototype.hasOwnProperty.call(LANGS, v);

let now: Lang = 'hant';
export const lang = (): Lang => now;
export const setLang = (l: Lang): void => {
  now = l;
};
/** 目前的語言表 */
export const t = (): Table => LANGS[now].table;

/**
 * 從系統語言猜要用哪一種。看得出是繁體或簡體就用那一種；看不出來（例如英文，或只寫「zh」）用 other。
 * 開啟畫面還沒有這個檔案可用，ci/page.mjs 的 pick 有同樣的規則，自動測試會比對兩邊。
 */
export function guess(system: string, other: Lang): Lang {
  const s = system.toLowerCase().replace(/_/g, '-');
  // 先看寫明的文字，再看地區：zh-Hans-HK 是簡體
  if (/^zh.*hant/.test(s)) return 'hant';
  if (/^zh.*hans/.test(s)) return 'hans';
  if (/^zh.*-(tw|hk|mo)/.test(s)) return 'hant';
  if (/^zh.*-(cn|sg|my)/.test(s)) return 'hans';
  return other;
}

// ---------- 規則裡的東西怎麼說 ----------
// 規則（sim/）和網頁版共用，裡面的文字只有繁體，所以畫面一律從這裡拿字

export const nameOf = (l: Pick<Level, 'no'>): string => t().level.names[l.no - 1]!;
export const hintOf = (l: Level): string => t().level.hints[l.no - 1]!;
export const titleOf = (l: Pick<Level, 'no'>): string => t().level.title(l.no, nameOf(l));
export function goalOf({ goal }: Level): string {
  const g = t().goal;
  switch (goal.kind) {
    case 'exit': return goal.need ? g.collect(goal.need) : g.exit;
    case 'survive': return g.survive(goal.seconds);
    default: return g[goal.kind];
  }
}
export function starOf(s: Star, ship: ShipId): string {
  const q = t().star;
  switch (s.kind) {
    case 'time': return q.time(s.max);
    case 'shots': return q.shots(s.max[ship]);
    case 'shards': return q.shards(s.min);
    default: return q[s.kind];
  }
}
/** 遊戲中的目標進度 */
export function progressOf(p: GoalProgress): string {
  const g = t().goal;
  const left = p.total - p.done;
  switch (p.kind) {
    case 'exit': return p.total === 1 ? g.exit : left > 0 ? g.shards(p.done, p.total) : g.open;
    case 'clear': return left > 0 ? g.left(left) : g.none;
    case 'survive': return g.hold(Math.ceil(left));
    case 'escort': return g.cargo(Math.floor((100 * p.done) / p.total));
    case 'boss': return g.boss;
  }
}
export const endOf = (r: LevelResult): string => t().end[r.reason];
/** 還沒解鎖時要先過哪一關 */
export function unlockOf(p: CampaignProgress, level: Level): string {
  if (levelUnlocked(p, level)) return '';
  const i = LEVELS.indexOf(level);
  const before = LEVELS[i - 1]!;
  const need = before.kind === 'puzzle' && LEVELS[i - 2] ? LEVELS[i - 2]! : before;
  return t().level.unlock(need.no, nameOf(need));
}
/** 場上飄起來的字：數字照原樣，其他的換成目前的語言 */
export const popupOf = (text: string): string => (text === hant.play.hot ? t().play.hot : text);
