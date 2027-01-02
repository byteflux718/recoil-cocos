// 金幣和升級收起來的時候：每一頁都看不到金幣、價格、升級；買過的升級不生效；帳照記、買過的照留；重新打開就恢復。
// 用法：node scripts/cocos-hidden.ts <網頁版或小遊戲包> <chromium|webkit> <尺寸> [hant|hans]
import { mkdirSync } from 'node:fs';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
const [, , dir, engine, view, lang = 'hant'] = process.argv as unknown as [string, string, string, string, string, string?];
const OUT = 'artifacts/cocos';
mkdirSync(OUT, { recursive: true });
const name = `${apiOf(dir) ?? 'web'}-${engine}-${view}-${lang}`;
const { check, end } = judge(`收起金幣 ${name}`);
const bought = ['comet-1', 'comet-2', 'comet-3', 'hammer-1'];
/** 賺過很多、買過升級、帶著升級打出最高分的舊存檔 */
const rich = levelsDone(9, { version: 4, ship: 'comet', wave: 12, bosses: 0, games: 50, earned: { a: 98765 }, bought, tops: { '5-comet-0': 4321, '5-comet-3': 54320 }, best: { 5: 54320 }, kept: ['puck', 'flare', 'hammer'] });
const g = await rig({ dir, engine, view, lang, store: { progress: rich } });
const { page, run, frames, press, until, words, saved, problems, site } = g;
const T = <R>(fn: (t: W) => R) => run(`(${fn.toString()})(window.__trial)` as never) as Promise<R>;
const seen: string[] = [];
/** 這一頁有沒有任何金幣、價格、升級的痕跡 */
const clean = async (where: string, tag = ''): Promise<void> => {
  const bad = (await inspect(page)) as string[];
  const text = await words();
  const money = text.filter((w) => /金[幣币]|升[級级]|[购購][买買]|[确確]定[买買]|9[78],?\d{3}|^(250|400|600)$/.test(w));
  const keys = await T((t) => t.boxes().filter((b: W) => b.name === 'button' && /^(buy|perk|flip)-/.test(b.text)).map((b: W) => b.text));
  const coin = await T((t) => t.shows('coin'));
  seen.push(where);
  check(`${where}：看不到金幣和升級，排版`, !money.length && !keys.length && !coin && !bad.length, [...money, ...keys, ...(coin ? ['金幣圖'] : []), ...bad.slice(0, 5)]);
  if (tag) await page.screenshot({ path: `${OUT}/hidden-${name}-${tag}.png` });
};
const kept = async () => JSON.parse((await saved('progress'))!) as W;
const cheat = async (id: string, what: 'win' | 'fail', wait = 0) => {
  await run((l) => (window as W).__trial.startLevel(l), id);
  await until('playing', 5);
  if (wait) {
    await run(() => ((window as W).__trial.world.player.invuln = 1e9));
    await frames(wait);
  }
  await run((w) => (window as W).__trial.cheat(w), what);
  await until('verdict', 160);
};
try {
  await frames(60, true);
  await clean('首頁', 'home');
  const had = await T((t) => t.kept);
  check('首頁的船按鈕沒有買得起的紅點', !(await T((t) => t.shows('news', 'button:ship'))));
  check('最高分只有一個：以前帶升級打的也算，取最大的', (await words()).some((w) => w.includes('54,320')) && !(await words()).some((w) => /(^|\D)4,321/.test(w)), await words());
  await press('ship');
  await until('ships', 50);
  for (const id of ['comet', 'puck', 'flare', 'hammer']) {
    if (await g.find(`ship-${id}`)) await press(`ship-${id}`);
    else await press(`locked-${id}`);
    await frames(id === 'comet' ? 40 : 150, true);
    await clean(`換船 ${id}`, `ships-${id}`);
  }
  await press('ship-comet');
  await press('back');
  await until('title', 60);
  await press('codex');
  await until('codex', 50);
  for (const k of ['foe', 'card', 'pair', 'ship']) if (await g.find(`tab-${k}`)) {
    await press(`tab-${k}`);
    await frames(20, true);
    await clean(`圖鑑 ${k}`);
  }
  await clean('圖鑑', 'codex');
  await press('back');
  await until('title', 60);
  await press('settings', 40);
  await clean('設定');
  await press('set-more', 40);
  await clean('設定，管理員打開', 'admin');
  check('管理員模式的說明不提升級', !(await words()).some((w) => /升[級级]/.test(w)));
  await press('back');
  await until('title', 60);
  await press('ship');
  await until('ships', 50);
  await clean('管理員的換船頁', 'admin-ships');
  await press('back');
  await until('title', 60);
  await press('settings', 40);
  await press('set-more', 40);
  await press('back');
  await until('title', 60);

  await run(() => (window as W).__trial.startLevel('w1-2'));
  await until('playing', 10);
  check('買過的升級不生效', (await T((t) => t.world.tune ?? null)) === null);
  await clean('遊戲中');
  await cheat('w1-2', 'win');
  await clean('重玩過關', 'win');
  await cheat('w1-10', 'win');
  await clean('第一次打倒頭目');
  await cheat('w1-2', 'fail', 1100);
  await clean('沒過關', 'fail');
  const mid = await T((t) => t.kept);
  check('帳照記：看不到，但金幣有增加', mid > had, [had, mid]);

  await run(() => (window as W).__trial.startEndless());
  await until('playing', 30);
  check('挑戰模式也沒有升級', (await T((t) => t.world.tune ?? null)) === null);
  await clean('挑戰模式遊戲中');
  await run(() => { const w = (window as W).__trial.world; w.score = 5000; w.offer = null; (window as W).__trial.cheat('fail'); });
  await until('results', 100);
  await clean('挑戰結算', 'results');
  check('超過沒升級的最高分，就是新紀錄', (await kept()).tops['5-comet-0'] >= 5000 && (await kept()).tops['5-comet-3'] === 54320, (await kept()).tops);
  const p = await kept();
  check('買過的升級還在存檔裡，金幣紀錄只多不少', p.bought.join() === bought.join() && p.earned.a === 98765 && (await T((t) => t.kept)) >= mid, p.earned);
  await g.reload();
  await frames(60, true);
  await clean('重開後的首頁');
  check('沒有記下「說過補發了」，以後打開時還會說', (await saved('gift')) === null);
  check('沒有錯誤、警告、對外請求、找不到的檔案', !problems.length && !site.missing.length, [...problems.slice(0, 4), ...site.missing]);
  console.log(`看過 ${seen.length} 個畫面：${seen.join('、')}`);
} catch (e) {
  check('跑完', false, String(e).slice(0, 500));
  await page.screenshot({ path: `${OUT}/hidden-${name}-error.png` }).catch(() => {});
} finally {
  await g.close();
}
// 開關打開：同一份存檔的升級馬上恢復
const on = await rig({ dir, engine, view, lang, store: { progress: rich, gift: '1' }, shop: true });
try {
  await on.frames(30);
  await on.run(() => (window as W).__trial.startLevel('w1-2'));
  await on.until('playing', 5);
  check('打開開關：買過的升級馬上生效，金幣也看得到', (await on.run(() => (window as W).__trial.world.tune?.level)) === 3 && (await on.run(() => (window as W).__trial.coins)) > 90000);
} catch (e) {
  check('打開開關', false, String(e).slice(0, 300));
} finally {
  await on.close();
}
end();
