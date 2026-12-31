// 自動玩家和重播用的規則，放在網頁的 window.__lab。測試版的包自己帶著（mode/lab.ts）；
// 0.11.0 以前的包沒有，要用環境變數 BOT 指定 scripts/cocos-bot.ts 編好的檔案，只有執行機有。
import { existsSync, readFileSync } from 'node:fs';
import type { Page } from 'playwright';

export const labScript = (): string => (process.env.BOT && existsSync(process.env.BOT) ? readFileSync(process.env.BOT, 'utf8') : '');
export async function useLab(page: Page): Promise<void> {
  const ok = await page.evaluate(() => Boolean(((window as any).__lab = (window as any).__trial.lab ?? (window as any).__outside)));
  if (!ok) throw new Error('這個包沒有自動玩家：用 0.12.0 以後的測試版，或在執行機用 BOT 指定');
}
/** 照紀錄用同一套規則重播，回傳成績和用到幾次升級的效果 */
export const replayIn = (page: Page, what: { level?: string; endless?: { seed: number; w: number; h: number }; ship: string; tune: number; log: number[][] }) => page.evaluate((o) => {
  const L = (window as any).__lab;
  const T = (window as any).__trial;
  const w = o.level ? L.createLevelWorld(T.worlds.flatMap((q: any) => q.levels).find((l: any) => l.id === o.level), o.ship, undefined, o.tune, true) : L.createEndlessWorld(o.endless!.seed, o.endless!.w, o.endless!.h, o.ship, o.tune, true);
  const seen: Record<string, number> = {};
  for (const [n, aim, keys] of o.log as [number, number, number][]) {
    if (n === -1) L.choose(w, aim);
    else for (let i = 0; i < n; i++) {
      L.step(w, { aim, fire: (keys & 1) > 0, heavy: (keys & 2) > 0, cancel: (keys & 4) > 0, tall: (keys & 8) > 0 }, L.STEP);
      for (const e of w.events) if (e.type === 'tune') seen[e.what] = (seen[e.what] ?? 0) + 1;
    }
  }
  return { result: w.course?.result ?? null, score: w.score as number, wave: w.wave as number, t: w.t as number, seen };
}, what);
