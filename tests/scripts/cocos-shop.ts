// 金幣和飛船升級（現在收起來了，這裡用網址參數 shop 打開來測，確定之後打開還能用）：舊存檔補發、買升級、重開還在、結算不重複發、管理員隔離、每一頁的排版。
// 用法：node scripts/cocos-shop.ts <網頁版或微信、抖音包> <chromium|webkit> <尺寸> <buy|earn|admin|look> [hant|hans]
//   buy   補發的說明只出現一次；按兩下才買；重開還在；買不起和跳級買不到
//   earn  過關、重玩、失敗、挑戰模式各拿多少；轉方向、連點、結算時關掉都不會重複或漏發
//   admin 管理員可以直接開關升級，正常進度一個字都不變（只有測試版）
//   look  四艘船、三級升級、解鎖和沒解鎖、結算頁的排版和截圖
import { mkdirSync } from 'node:fs';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
const [, , dir, engine, view, part, lang = 'hant'] = process.argv as unknown as string[];
const OUT = process.env.OUT ?? 'artifacts/cocos';
mkdirSync(OUT, { recursive: true });
const name = `${apiOf(dir!) ? `${apiOf(dir!)}-` : ''}${engine}-${view}-${lang}`;
const { check, end } = judge(`${name} 升級 ${part}`);
const SHIPS = ['comet', 'puck', 'flare', 'hammer'] as const;
/** 0.5.2 存的樣子：過了十關，一共 11 顆額外的星星 */
const levels = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`w1-${i + 1}`, { stars: [true, i % 2 === 0, i % 3 === 0 || i > 7], tries: 3, bestTime: 30 }]));
const old = { version: 2, ship: 'comet', kept: [], plays: { comet: 9, puck: 0, flare: 0, hammer: 0 }, games: 9, best: { 4: 1200 }, wave: 6, bosses: 1, dailies: 0, days: {}, lastDay: null, streak: 0, levels, coins: 0, codex: [], legacy: '' };
const owed = 10 * 60 + Object.values(levels).reduce((n, l) => n + 30 * (Number(l.stars[1]) + Number(l.stars[2])), 0) + 100;
const progress = part === 'earn' ? levelsDone(1, { bosses: 0, wave: 0 }) : part === 'look' ? { ...old, levels: Object.fromEntries(Object.entries(levels).slice(0, 7)), bosses: 0 } : old;
const g = await rig({ dir: dir!, engine: engine!, view: view!, lang, store: { progress, ...(part === 'earn' || part === 'look' ? { gift: '1' } : {}) }, dpr: Number(process.env.DPR ?? 1), shop: true });
const { page, run, frames, press, until, words, saved, find, problems, site } = g;
const T = <R>(fn: (t: W) => R) => run(new Function(`return (${fn.toString()})(window.__trial)`) as W) as Promise<R>;
const shot = (tag: string) => page.screenshot({ path: `${OUT}/shop-${name}-${tag}.png` });
const look = async (where: string, tag = '') => {
  const bad = (await inspect(page)) as string[];
  check(`${where}：排版`, !bad.length, bad.slice(0, 6));
  if (tag) await shot(tag);
};
const kept = async () => JSON.parse((await saved('progress'))!) as W;
const coins = () => T((t) => t.kept) as Promise<number>;
const say = (await run((l) => { const { tune, gain } = (window as W).__trial.words[l].table; return { own: tune.own, sure: tune.sure, later: tune.later, clear: gain.clear, again: gain.again, boss: gain.boss, fail: gain.fail, coins: gain.name }; }, lang)) as Record<string, string>;
const has = async (w: string) => (await words()).some((q) => q.includes(w));
const home = async () => {
  await run(() => (window as W).__trial.home());
  await until('title', 40);
};
const cheat = async (id: string, what: 'win' | 'fail', wait = 0) => {
  await run((l) => (window as W).__trial.startLevel(l), id);
  await until('playing', 5);
  if (wait) {
    await run(() => ((window as W).__trial.world.player.invuln = 1e9));
    await frames(wait);
  }
  await run((w) => (window as W).__trial.cheat(w), what);
  await until('verdict', 100);
};
/** 這次結算寫的「+多少」 */
const plus = async () => Number(((await words()).find((w) => /^\+[\d,]+$/.test(w)) ?? '+0').replace(/[+,]/g, ''));

try {
  await frames(40, true);
  if (part === 'buy') {
    check('舊存檔補發：第一次打開用一句話說明', (await has(owed.toLocaleString('en'))) && (await coins()) === owed, { 應該有: owed, 現在: await coins() });
    await look('補發說明', 'gift');
    await g.reload();
    await frames(40, true);
    check('第二次打開不再說，也不會再發一次', !(await has(owed.toLocaleString('en'))) && (await coins()) === owed);
    await press('ship');
    await until('ships', 40);
    await look('換船頁', 'ships');
    await press('buy-1');
    await frames(10, true);
    check('按第一下只問確定，還沒買', (await has(say.sure!)) && !(await kept()).bought?.length);
    await shot('sure');
    await frames(170, true);
    check('沒按第二下就變回價格', !(await has(say.sure!)));
    await press('buy-1');
    await press('buy-1');
    await frames(40, true);
    check('按兩下買到，錢扣掉，馬上存起來', (await kept()).bought.join() === 'comet-1' && (await coins()) === owed - 250 && (await has(say.own!)), (await kept()).bought);
    await look('剛買完', 'bought');
    await g.reload();
    await frames(20);
    check('重開之後升級和餘額都還在', (await T((t) => t.using.bought.join())) === 'comet-1' && (await coins()) === owed - 250);
    await press('ship');
    await until('ships', 40);
    check('已經買過的沒有購買按鈕，第三級還不能買', !(await find('buy-1')) && !(await find('buy-3')) && (await has(say.later!)));
    // 買到買不起為止
    for (const ship of SHIPS) {
      await press(`ship-${ship}`);
      await frames(12, true);
      for (const n of [1, 2, 3]) {
        if (!(await find(`buy-${n}`)) || (await coins()) < [250, 400, 600][n - 1]!) continue;
        await press(`buy-${n}`);
        await press(`buy-${n}`);
        await frames(12, true);
      }
    }
    const [list, left] = [(await kept()).bought as string[], await coins()];
    check('餘額剛好是總收入減掉買過的', left === owed - list.reduce((n, id) => n + [250, 400, 600][Number(id.slice(-1)) - 1]!, 0) && left >= 0, { list, left });
    const n = list.filter((id) => id.startsWith('hammer')).length + 1;
    await press(`buy-${n}`);
    await press(`buy-${n}`);
    await frames(12, true);
    check('買不起：說明還差多少，沒有買到', (await kept()).bought.length === list.length && (await words()).filter((w) => /\d/.test(w) && /差/.test(w)).length >= 2);
    await look('買不起', 'poor');
    await press('back');
    await until('title', 50);
    await cheat('w1-1', 'win');
    check('進關卡時船帶著買到的升級', (await T((t) => t.world.tune?.level ?? 0)) === n - 1 && (await T((t) => t.world.ship)) === 'hammer');
  } else if (part === 'earn') {
    const start = await coins();
    check('過了一關的存檔有第一關的錢', start === 60, start);
    // 第一次過關加新星星
    await cheat('w1-2', 'win');
    await frames(60, true);
    let now = await coins();
    check('第一次過關：畫面寫的和餘額多的一樣，也寫了原因', now - start === (await plus()) && now - start >= 60 && (await has(say.clear!)), { 多了: now - start });
    await look('第一次過關', 'first');
    const text = await saved('progress');
    // 轉方向會把結算重畫一次；連點下一步；直接關掉
    if (g.touch) {
      await page.setViewportSize({ width: g.height, height: g.width });
      await frames(20, true);
      await page.setViewportSize({ width: g.width, height: g.height });
      await frames(20, true);
    }
    check('重畫結算頁不會再發一次', (await saved('progress')) === text);
    await g.reload();
    await frames(20);
    check('結算時關掉再打開：不多也不少', (await coins()) === now && (await saved('progress')) === text);
    // 重玩
    await cheat('w1-2', 'win');
    await frames(60, true);
    const more = (await coins()) - now;
    check('重玩過關給得少', more > 0 && more <= 15 && more === (await plus()) && (await has(say.again!)), more);
    await look('重玩過關', 'again');
    now += more;
    const b = (await find('main'))!;
    await g.tap(b.x, b.y);
    await g.tap(b.x, b.y);
    await frames(80);
    check('連點下一步不會多發', (await coins()) === now);
    // 失敗
    await home();
    await cheat('w1-2', 'fail');
    check('馬上倒下沒有金幣', (await coins()) === now && (await plus()) === 0);
    await cheat('w1-2', 'fail', 1100);
    await frames(40, true);
    const pity = (await coins()) - now;
    check('撐了一陣子才倒下給一點點', pity >= 1 && pity <= 5 && (await has(say.fail!)), pity);
    await look('沒過關', 'fail');
    now += pity;
    // 打到一半離開、關掉：沒有錢
    await run(() => (window as W).__trial.startLevel('w1-2'));
    await until('playing', 200);
    await g.reload();
    await frames(20);
    check('打到一半關掉：進度不變', (await coins()) === now);
    // 挑戰模式：第一次打倒頭目
    await run(() => (window as W).__trial.startEndless());
    await until('playing', 30);
    await run(() => {
      const w = (window as W).__trial.world;
      Object.assign(w, { wave: 3, waveT: 0, enemies: [] });
      w.player.invuln = 1e9;
    });
    await frames(600);
    const boss = await T((t) => Boolean(t.world.boss));
    await run(() => { const w = (window as W).__trial.world; if (w.boss) { w.boss.boss.rage = true; w.boss.hp = 0.01; w.shots.push({ x: w.boss.x, y: w.boss.y, px: w.boss.x, py: w.boss.y, vx: 1, vy: 0, r: 8, dmg: 1, heavy: false, dead: false, fresh: false, bounces: 0, bounced: false, pierce: 0, homing: false, life: 0.3, push: 0, hit: [] }); } });
    await frames(40);
    for (let i = 0; i < 4 && (await T((t) => t.phase)) === 'picking'; i++) {
      await frames(50, true);
      await press('card1');
      await frames(30);
    }
    const downed = await T((t) => t.world.bossesDown);
    const mid = await coins();
    await run(() => { const w = (window as W).__trial.world; w.offer = null; if (w.growth) w.growth.pending = 0; (window as W).__trial.cheat('fail'); });
    await until('results', 80);
    const all = (await coins()) - now;
    const wave = await T((t) => t.world.wave);
    check('挑戰模式：波數、頭目、第一次打倒頭目都有，畫面和餘額一樣', boss && downed === 1 && mid - now === 100 && all === 100 + (wave - 1) * 10 + 40 && all === (await plus()) && (await has(say.boss!)), { all, wave, downed, 畫面: await plus() });
    await look('挑戰結算', 'results');
    now += all;
    const tops = (await kept()).tops;
    check('挑戰成績記下船和升級等級', Object.keys(tops).join() === '5-comet-0', tops);
    await g.reload();
    await frames(20);
    check('重開後餘額不變', (await coins()) === now);
    const code = (await saved('device'))!;
    check('裝置代號只是亂數，重複獎勵記在它那一格', /^[a-z0-9]{12}$/.test(code) && Object.keys((await kept()).earned).join() === code);
  } else if (part === 'admin') {
    const before = await saved('progress');
    const device = await saved('device');
    await press('settings', 40);
    await press('set-more', 40);
    await press('back');
    await until('title', 60);
    await press('ship');
    await until('ships', 40);
    await look('管理員換船頁', 'admin');
    for (const ship of SHIPS) {
      await press(`ship-${ship}`);
      await frames(10, true);
      for (const n of [1, 2, 3]) {
        await press(`flip-${n}`);
        await frames(6, true);
        if ((await T((t) => t.using.bought.length)) !== SHIPS.indexOf(ship) * 3 + n) check(`${ship} 第 ${n} 級打得開`, false);
      }
    }
    check('十二級都能直接打開，不用花錢', (await T((t) => t.using.bought.length)) === 12);
    await press('flip-2');
    await frames(6, true);
    check('關掉第 2 級，第 3 級也一起關', (await T((t) => t.using.bought.filter((b: string) => b.startsWith('hammer')).join())) === 'hammer-1');
    await press('back');
    await until('title', 40);
    await cheat('w1-2', 'win');
    check('關卡裡真的有升級', (await T((t) => t.world.tune?.level)) === 1);
    await run(() => (window as W).__trial.startEndless());
    await until('playing', 700);
    await run(() => { (window as W).__trial.world.offer = null; (window as W).__trial.cheat('fail'); });
    await until('results', 60);
    check('花費、成績、金幣都沒有寫進正常進度，也沒有留下代號', (await saved('progress')) === before && (await saved('device')) === device);
    await home();
    await press('settings', 40);
    await press('set-more', 40);
    await press('back');
    await until('title', 40);
    check('關掉之後是原來的進度，升級都沒有', (await T((t) => t.using === t.saved && !t.using.bought.length)) && (await coins()) === owed);
  } else {
    await look('首頁有小提示', 'home');
    await press('ship');
    await until('ships', 40);
    for (const ship of SHIPS) {
      const open = Boolean(await find(`ship-${ship}`));
      await press(open ? `ship-${ship}` : `locked-${ship}`);
      await frames(20, true);
      if (!open) await look(`${ship} 還沒解鎖`, `${ship}-locked`);
      for (const n of [1, 2, 3]) {
        await press(`perk-${n}`);
        // 示範演到有效果的那一刻
        const at = { comet: [26, 74, 42], puck: [58, 20, 30], flare: [70, 54, 42], hammer: [54, 62, 74] }[ship][n - 1]!;
        await frames(at, true);
        await look(`${ship} 第 ${n} 級`, `${ship}-${n}`);
      }
    }
    await run(() => { const p = (window as W).__trial.using; p.bought = ['comet-1', 'comet-2', 'comet-3', 'puck-1']; p.earned = { a: 98765 }; });
    await press('ship-comet');
    await frames(20, true);
    await look('全部買齊', 'full');
    await press('ship-puck');
    await frames(20, true);
    await look('很多錢', 'rich');
  }
  check('沒有錯誤、警告、對外請求、找不到的檔案', !problems.length && !site.missing.length, [...problems.slice(0, 4), ...site.missing]);
} catch (e) {
  check('跑完', false, String(e).slice(0, 500));
  await shot('error').catch(() => {});
} finally {
  await g.close();
}
end();
