// 管理員模式：開啟後的樣子、難度、直接過關、頭目跳階段；開關前後正常進度一個字都不能變；正式版完全沒有它。
// 用法：node scripts/cocos-admin.ts <網頁版> <chromium|webkit> <尺寸> <test|release> [hant|hans]
import { mkdirSync } from 'node:fs';
import { judge, levelsDone, rig } from './cocos-rig.ts';
import { codeOf, idOf } from './cocos-codes.ts';
import { factsOf } from './cocos-facts.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
const [, , dir, engine, view, flavor, lang = 'hant'] = process.argv as unknown as string[];
mkdirSync('artifacts/cocos', { recursive: true });
const { check, end } = judge(`${engine}-${view}-${lang} 管理員 ${flavor}`);
const progress = levelsDone(2, { wave: 0, bosses: 0, dailies: 0 });
const g = await rig({ dir: dir!, engine: engine!, view: view!, lang, store: { progress, ...(flavor === 'release' ? { mode: '1' } : {}) } });
const { page, run, frames, press, until, words, saved, find, tap } = g;
const shot = (tag: string) => page.screenshot({ path: `artifacts/cocos/admin-${engine}-${view}-${lang}-${tag}.png` });
const T = <R>(f: (t: W) => R) => run(new Function(`return (${f.toString()})(window.__trial)`) as W) as Promise<R>;
const look = async (where: string) => {
  const bad = (await inspect(page)) as string[];
  check(`${where}：排版`, !bad.length, bad.slice(0, 5));
};
const badge = lang === 'hans' ? '管理员' : '管理員';
/** 這一局的起始數值 */
const facts = () => T((t) => ({ hp: t.world.player.maxHp, ammo: t.world.course?.ammo ?? 0, cargo: t.world.course?.cargo?.maxHp ?? 0, on: t.using !== t.saved }));
const start = async (no: string) => {
  await run((id) => (window as W).__trial.startLevel(id), idOf(no));
  await frames(10);
};
const home = async () => {
  await run(() => (window as W).__trial.home());
  await frames(30);
};
try {
  await frames(40);
  // 正常玩時的數值，等一下要拿來比
  const plain: Record<number, W> = {};
  await start('2');
  plain[2] = await facts();
  await start('5');
  check('關著的時候，還沒解鎖的關卡進不去', (await T((t) => t.level)) === 'w1-2');
  await home();
  const before = (await saved('progress'))!;
  await press('settings', 40);
  if (flavor === 'release') {
    check('正式版的設定頁沒有這個開關，存了旗標也沒用', !(await find('set-more')) && !(await words()).some((t) => t.includes(badge)) && !(await T((t) => t.using !== t.saved)));
    await press('back', 20);
    await g.toMap(1, 40);
    check('正式版只開放解鎖的關卡', (await T((t) => t.using.levels['w1-3'])) === undefined);
    await home();
    await start('2');
    await press('pause', 40);
    check('正式版的暫停選單沒有額外的按鈕', !(await find('skip-level')) && !(await find('skip-phase')));
  } else {
    check('預設是關的，畫面上沒有標示', !(await T((t) => t.using !== t.saved)) && !(await words()).includes(badge));
    await press('set-more', 40);
    if (lang === 'hant' && (await words()).includes(badge)) await shot('settings');
    await press('back');
    await until('title', 60);
    check('打開後回到首頁，角落有標示', (await words()).includes(badge) && (await facts()).on);
    await look('首頁');
    await shot('home');
    await press('ship', 40);
    check('四艘船都能選', (await Promise.all(['comet', 'puck', 'flare', 'hammer'].map((id) => find(`ship-${id}`)))).every(Boolean));
    await press('ship-hammer');
    await frames(20);
    check('選了就換上，留在這一頁', (await T((t) => t.using.ship)) === 'hammer');
    await press('back');
    await until('title', 30);
    await g.toMap(1, 60);
    await shot('map');
    await look('地圖');
    await home();
    // 數值
    const want = { 2: { hp: 4 }, 4: { ammo: 1.2 }, 8: { hp: 4, cargo: 6 }, 10: { hp: 4 } } as Record<string, W>;
    const base = await run(() => {
      const t = (window as W).__trial;
      return t.world && Object.fromEntries([2, 4, 8, 10].map((n) => [n, n]));
    });
    check('每一關都進得去', Boolean(base));
    for (const no of (await factsOf(dir!)).levels.map(codeOf)) {
      await start(no);
      const [at, now] = [await T((t) => t.level), await facts()];
      if (at !== idOf(no)) check(`第 ${no} 關進得去`, false, at);
      if (want[no]) check(`第 ${no} 關：血、子彈、貨艙有多給`, now.hp === plain[2].hp + 4 && (no !== '4' || now.ammo > 0) && (no !== '8' || now.cargo >= 10), now);
      await press('pause', 40);
      if (no === '2') {
        await look('暫停');
        await shot('pause');
      }
      check(`第 ${no} 關可以直接過關`, Boolean(await find('skip-level')));
      await press('skip-level');
      await until('verdict', 130);
      check(`第 ${no} 關直接過關有結算，時間不算最快`, (await run((n) => { const t = (window as W).__trial; return t.world.course.result?.win === true && t.using.levels[n].bestTime === null; }, idOf(no))) && !(await words()).some((w) => /最快/.test(w)));
      if (no === '1') await look('過關');
    }
    // 頭目：跳到發怒，再跳到打倒
    await start('10');
    await frames(260);
    const hp = await T((t) => t.world.boss.hp);
    await press('pause', 40);
    await look('頭目關暫停');
    await press('skip-phase');
    await until('playing', 30);
    check('頭目直接進入發怒', await T((t) => t.world.boss?.boss.rage === true), { 原本的血: hp });
    await shot('rage');
    await press('pause', 40);
    await press('skip-phase');
    await until('playing', 40);
    check('再跳一次就打倒頭目', await T((t) => !t.world.boss));
    await until('verdict', 130);
    check('打倒頭目就過關', await T((t) => t.world.course.result?.win === true));
    await shot('win');
    await home();
    check('管理員的成績沒有寫進正常進度', (await saved('progress')) === before);
    await g.reload();
    await frames(40);
    check('重開後還是開著，正常進度沒變', (await words()).includes(badge) && (await saved('progress')) === before);
    await press('settings', 40);
    await press('set-more', 40);
    if (lang === 'hant' && (await words()).includes(badge)) await shot('settings');
    await press('back');
    await until('title', 60);
    check('關掉後標示消失，正常進度原封不動', !(await words()).includes(badge) && (await saved('progress')) === before && (await T((t) => t.using === t.saved && Object.keys(t.using.levels).length === 2)));
    await start('2');
    const again = await facts();
    check('關掉後的血量和一開始一樣', JSON.stringify(again) === JSON.stringify(plain[2]), again);
    await start('5');
    check('關掉後第 5 關又鎖起來', (await T((t) => t.level)) === 'w1-2');
  }
  check('沒有錯誤', !g.problems.length, g.problems.slice(0, 4));
} catch (e) {
  check('跑完', false, String(e).slice(0, 500));
} finally {
  await g.close();
}
void tap;
end();
