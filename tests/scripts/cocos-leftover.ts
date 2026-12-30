// 一局結束或中途離開後，畫面上不能留下上一局的東西：敵人、出怪預告、子彈、碎片、特效、頭目、得分文字。
// 用法：node scripts/cocos-leftover.ts <網頁版或微信、抖音的包> <chromium|webkit> <尺寸> <hant|hans> <end|quit|level|turn>
// end 自然結束和重新開始、quit 暫停、頭目戰、選卡時離開、level 一般關卡、turn 轉方向和切到背景
// 每走幾格就把畫面上看得到的東西和遊戲裡真的有的東西對一次。玩的時候船無敵，波數照時間往前走。
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
import { idOf } from './cocos-codes.ts';

type W = any;
const [, , dir, engine, view, lang = 'hant', part = 'end'] = process.argv as unknown as string[];
const name = `${apiOf(dir!) ? `${apiOf(dir!)} ` : ''}${engine} ${view} ${lang} ${part}`;
const { check, end } = judge(`${name} 殘留`);
const g = await rig({ dir: dir!, engine: engine!, view: view!, lang, store: { progress: { ...levelsDone(19), games: 9 } } });
const { page, run, frames, settle, f, press, until, extra, width, height } = g;
const T = <R>(fn: (t: W) => R) => run(new Function(`return (${fn.toString()})(window.__trial)`) as W) as Promise<R>;
const clean = async (what: string, n = 90): Promise<void> => {
  const bad = await extra(n);
  check(what, !bad.length, bad);
};
const safe = () => T((t) => { t.world.player.invuln = 1e9; });
const phase = () => T((t) => t.phase as string);
/** 一直往右下開火，場上才有子彈、碎片和爆炸 */
let held = false;
const fire = async (on: boolean): Promise<void> => {
  if (on === held) return;
  held = on;
  const [x, y] = [Math.round(width / 2), Math.round(height * 0.62)];
  if (f) {
    if (on) {
      await f.down(x, y);
      await f.move(x + 40, y + 30);
    } else await f.up(x, y);
  } else {
    if (on) await page.mouse.move(x + 90, y + 60);
    await (on ? page.mouse.down() : page.mouse.up());
  }
  await settle();
};
/** 從首頁進挑戰模式，走到第 n 波，途中每幾格對一次 */
const wild = async (n: number, what: string): Promise<void> => {
  if ((await phase()) === 'title') await press('endless');
  await until('playing', 2);
  await safe();
  let bad: string[] = [];
  let i = 0;
  for (; i < 200 && (await T((t) => t.world.wave)) < n; i++) {
    if ((await phase()) === 'picking') {
      await fire(false);
      await press('card1', 30);
      continue;
    }
    await fire(true);
    const more = await extra(24);
    if (!bad.length) bad = more;
    // 照時間也會換波；這裡只把等待縮短，敵人照規則出來
    await T((t) => { if (t.world.waveT > 1.2) t.world.waveT = 1.2; });
  }
  await fire(false);
  if ((await phase()) === 'picking') await press('card1', 30);
  // 三種怪先後出場：前面的一出來，後面的預告就往前遞補。0.5.1 以前在這裡會留下一隻
  await T((t) => { const w = t.world; ['seeker', 'gunner', 'splitter'].forEach((kind, i) => w.warnings.push({ kind, x: w.w * (0.25 + i * 0.25), y: w.h * 0.45, t: 0.5 + i * 0.2 })); });
  const mixed = await extra(80);
  check(`${what}：不同的怪先後出場`, !mixed.length, mixed);
  check(`${what}：打到第 ${n} 波，途中畫面和遊戲一致`, !bad.length && (await T((t) => t.world.wave)) >= n, bad);
};
const die = async (then: string): Promise<void> => {
  await T((t) => { Object.assign(t.world.player, { hp: 1, invuln: 0 }); t.cheat('fail'); });
  await until(then, 40);
};
/** 回首頁的路上和進場動畫播完之後都要乾淨 */
const home = async (what: string): Promise<void> => {
  await until('title', 1);
  await clean(`${what}，回到首頁`, 200);
  if (process.env.SHOT) {
    await frames(2, true);
    await page.screenshot({ path: `${process.env.SHOT}-${what}.png` });
  }
};
const leave = async (what: string): Promise<void> => {
  await press('pause', 30);
  await press('home');
  await home(what);
};
const turn = async (w: number, h: number): Promise<void> => {
  await page.setViewportSize({ width: w, height: h });
  // 瀏覽器晚一點才會通知大小變了
  await page.waitForTimeout(400);
  await frames(5);
};
const away = (on: boolean) => run((h) => {
  const w = window as W;
  if (w.__mini) return w.__mini.fire(h ? 'onHide' : 'onShow');
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
  document.dispatchEvent(new Event('visibilitychange'));
}, on);

const PARTS: Record<string, () => Promise<void>> = {
  async end() {
    await clean('首頁一開始');
    await wild(4, '打到結束');
    await die('results');
    await clean('結算頁', 40);
    await press('leave');
    await home('打到結束');
    await wild(3, '重新開始');
    await press('pause', 30);
    await press('again');
    await until('playing', 1);
    await clean('暫停中重新開始', 200);
    await die('results');
    await press('again');
    await until('playing', 1);
    await clean('結算頁再來一局', 200);
  },
  async quit() {
    await wild(3, '暫停中離開');
    await leave('暫停中離開');
    await wild(4, '頭目戰中離開');
    await clean('頭目戰', 260);
    check('頭目在場上', await T((t) => Boolean(t.world.boss)));
    await leave('頭目戰中離開');
    await wild(3, '選卡時離開');
    await T((t) => t.cheat('levelUp'));
    await until('picking', 30);
    await clean('選卡時', 12);
    await T((t) => t.home());
    await home('選卡時離開');
  },
  async level() {
    await wild(3, '換到關卡');
    await leave('換到關卡');
    for (const [n, how] of [['3', 'win'], ['6', 'fail'], ['8', ''], ['10', ''], ['2-1', 'win'], ['2-2', 'fail'], ['2-3', ''], ['2-5', 'win'], ['2-6', 'fail'], ['2-7', ''], ['2-9', '']] as const) {
      await run((id) => (window as W).__trial.startLevel(id), idOf(n));
      await until('playing', 1);
      await safe();
      await fire(true);
      await clean(`第 ${n} 關`, 400);
      await fire(false);
      if (how === 'win') {
        await T((t) => t.cheat('win'));
        await until('verdict', 60);
        await clean(`第 ${n} 關過關`, 40);
      } else if (how === 'fail') {
        await die('verdict');
        await clean(`第 ${n} 關失敗`, 40);
      }
      await T((t) => t.home());
      await home(`第 ${n} 關`);
    }
  },
  async turn() {
    // 小遊戲固定直向，不會轉
    if (!apiOf(dir!)) {
      await wild(3, '轉方向');
      await turn(height, width);
      await safe();
      await clean('轉方向後', 200);
      await leave('轉方向後離開');
      await turn(width, height);
      await clean('在首頁轉方向', 60);
    }
    await wild(3, '切到背景');
    await away(true);
    await frames(30);
    await away(false);
    await until('paused', 20);
    await press('resume');
    await until('playing', 1);
    await clean('切到背景再回來', 160);
    await leave('切到背景再回來後離開');
  },
};
try {
  await frames(60);
  await PARTS[part!]!();
  check('沒有錯誤', !g.problems.length && !g.site.missing.length, g.problems.slice(0, 4));
} catch (e) {
  check('跑完', false, String(e).slice(0, 500));
} finally {
  await g.close();
}
end();
