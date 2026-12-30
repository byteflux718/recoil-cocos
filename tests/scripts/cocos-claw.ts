// 第二世界的頭目「夾娃娃機」：從 2-9 接著玩，每一招拍一張，用真的手指掙脫、掉進洞裡、打倒牠。
// 用法：node scripts/cocos-claw.ts <網頁版或小遊戲包> <chromium|webkit> <尺寸> [hant|hans] [a|b]；圖在 artifacts/cocos/claw-*
import { mkdirSync } from 'node:fs';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
// 分兩半，可以分開跑：a 從世界頁到掙脫；b 直接進關，從掉進洞裡到打倒
const [, , dir, engine, view, lang = 'hant', half = 'ab'] = process.argv as unknown as [string, string, string, string, string, string?, string?];
const OUT = 'artifacts/cocos';
mkdirSync(OUT, { recursive: true });
const name = `${apiOf(dir) ?? 'web'}-${engine}-${view}-${lang}`;
const { check, end } = judge(`夾娃娃機 ${name} ${half}`);
const g = await rig({ dir, engine, view, lang, store: { progress: levelsDone(19, { version: 4, bosses: 2, games: 60 }), world: '2' }, seed: 7 });
const T = <R>(f: (t: W) => R): Promise<R> => g.run(`(${f.toString()})(window.__trial)` as never) as Promise<R>;
const flat = (s: string): string => s.replace(/\s/g, '');
const has = async (s: string): Promise<boolean> => flat((await g.words()).join('')).includes(flat(s));
const say = (f: (w: W) => string) => g.run(`(${f.toString()})(window.__trial.words[window.__trial.lang].table)` as never) as Promise<string>;
const mode = () => T((t) => t.world.boss?.boss.mode ?? 'none') as Promise<string>;
const look = async (where: string, tag: string): Promise<void> => {
  const bad = (await inspect(g.page)) as string[];
  check(`${where}：排版`, !bad.length, bad.slice(0, 6));
  await g.page.screenshot({ path: `${OUT}/claw-${name}-${tag}.png` });
};
/** 走到頭目換成這一招，再多走幾格 */
const wait = async (want: string, more = 0, most = 700): Promise<boolean> => {
  for (let i = 0; i < most && (await mode()) !== want; i += 2) await g.frames(2);
  if (more) await g.frames(more, true);
  return (await mode()) === want || more > 0;
};
/** 安排下一招：last 是上一招，side 是第幾次別的招 */
const next = (last: string, side = 0) => g.run(([l, s]: W) => {
  const b = (window as W).__trial.world.boss.boss;
  Object.assign(b, { mode: 'rest', last: l, t: 0.02, dur: 1 });
  b.claw.side = s;
}, [last, side]);
/** 船放到這裡，補滿血，不會無敵 */
const put = (x: number, y: number) => g.run(([x, y]: W) => {
  const p = (window as W).__trial.world.player;
  Object.assign(p, { x, y, px: x, py: y, vx: 0, vy: 0, hp: p.maxHp, invuln: 0 });
}, [x, y]);
/** 按住，往畫面的這個方向瞄準 */
const hold = async (dx: number, dy: number): Promise<void> => {
  const [x, y] = [g.width * 0.45, g.height * 0.55];
  if (g.f) {
    await g.f.down(x, y);
    await g.f.move(x + dx * 60, y + dy * 60);
  } else {
    const at = await T((t) => {
      const { field, scale } = t.layout;
      const { x, y } = t.world.player;
      return { x: field.x + x * scale, y: field.y + y * scale };
    });
    await g.page.mouse.move(at.x + dx * 120, at.y + dy * 120);
    await g.page.mouse.down();
  }
};
const free = async (): Promise<void> => {
  if (g.f) await g.f.up(g.width * 0.45, g.height * 0.55);
  else await g.page.mouse.up();
  await g.settle();
};

/** 前半：世界頁、說明、登場、抓空、被抓住再掙脫 */
async function first(): Promise<void> {
  await g.press('worlds');
  await g.until('worlds');
  await g.press('world2');
  await g.until('map', 70);
  await look('世界頁', 'map');
  check('過了 2-9 的存檔，第 2-10 關可以玩', (await T((t) => t.level)) === 'w2-10');
  await g.press('level10');
  await g.until('brief');
  await look('說明', 'brief');
  await g.press('go');
  await g.until('playing', 70);
  check('放頭目的音樂', (await T((t) => t.sound.song)) === 'boss');
  await look('登場', '1-intro');
  check('開場的字有關卡名和目標', (await has(await say((w) => w.worlds[1].names[9]))) && (await has(await say((w) => w.goal.boss(w.codex.foes.claw[0])))));
  await wait('rest');

  await put(620, 330);
  await next('toss');
  await wait('aim', 30);
  await put(620, 330);
  await g.frames(8, true);
  await look('影子追著船', '2-aim');
  // 走到影子停住
  for (let i = 0; i < 200 && !(await T((t) => t.world.boss.boss.step === 1)); i++) await g.frames(1);
  await g.frames(8, true);
  await look('影子停住', '3-lock');
  await put(860, 420);
  await wait('stuck', 30);
  await look('抓空，卡在地上', '4-stuck');

  await next('toss');
  await put(640, 360);
  await wait('aim');
  for (let i = 0; i < 300 && !['carry', 'stuck'].includes(await mode()); i++) await g.frames(1);
  check('站著不動會被抓住', (await mode()) === 'carry');
  await g.frames(26, true);
  check('說出怎麼掙脫', (await has(await say((w) => w.play.held))) && (await has(await say((w) => w.play.heldHow))));
  await look('被抓住', '5-held');
  const hp = await T((t) => t.world.player.hp);
  await hold(0.7, 0.7);
  await g.frames(40, true);
  await look('掙扎', '6-tug');
  let n = 40;
  while (n < 300 && (await mode()) === 'carry') {
    await g.frames(2);
    n += 2;
  }
  check('按住開火就掙脫，不到兩秒半，不扣血', (await mode()) !== 'carry' && n < 150 && (await T((t) => t.world.player.hp)) === hp, { 格: n });
  await g.frames(6, true);
  await look('掙脫', '7-free');
  await free();
}
/** 後半：掉進洞裡、三種獎品、大獎時間、打倒 */
async function second(): Promise<void> {
  await next('toss');
  await put(400, 400);
  await wait('aim');
  for (let i = 0; i < 300 && !['carry', 'stuck'].includes(await mode()); i++) await g.frames(1);
  await wait('chute', 14, 1200);
  await look('掉進洞裡', '8-chute');
  await wait('rest', 10);
  check('掉進去只扣一格血，從旁邊滾出來', (await T((t) => t.world.player.maxHp - t.world.player.hp)) === 1 && (await T((t) => Math.hypot(t.world.player.x - 92, t.world.player.y - 468))) > 60);

  // 獎品：箱子、彈簧墊、食人魚
  for (const [i, what] of ['crate', 'spring', 'foes'].entries()) {
    await g.run((i: W) => { (window as W).__trial.world.boss.boss.claw.thrown = i; }, i);
    await put(300, 420);
    await next('aim');
    await wait('toss', 44);
    if (!i) await look('丟獎品', '9-toss');
    await wait('rest', 14);
    await look(`獎品落地：${what}`, `10-${what}`);
  }

  await g.run(() => { const b = (window as W).__trial.world.boss; b.hp = b.boss.maxHp * 0.49; });
  await put(420, 430);
  await next('toss');
  // 機台移到中間，整圈都看得到
  await g.run(() => { const e = (window as W).__trial.world.boss; Object.assign(e, { x: 520, px: 520 }); Object.assign(e.boss.claw, { x: 520, px: 520 }); e.boss.t = 0.5; });
  await wait('coins', 40);
  await look('大獎時間，撒硬幣的預告', '11-coins');
  check('換成大獎時間的背景，轉盤出現', (await T((t) => t.scene)) === 'parkShow' && (await T((t) => t.world.terrain.wheels.every((w: W) => w.here))));
  await wait('rest', 50);
  check('硬幣撒出來了', (await T((t) => t.world.enemyShots.length)) > 6);
  await look('硬幣', '12-shower');

  await g.run(() => { const w = (window as W).__trial.world; w.enemyShots.length = 0; w.boss.hp = 0.5; });
  await put(520, 300);
  if (g.height > g.width) await hold(-1, 0);
  else await hold(0, -1);
  for (let i = 0; i < 400 && (await mode()) !== 'none'; i += 2) await g.frames(2);
  await free();
  check('打得倒', (await mode()) === 'none');
  await g.frames(12, true);
  await look('打倒', '13-down');
  await g.until('verdict', 140);
  await look('過關', '14-win');
  const saved = await T((t) => t.saved);
  check('存下過關和圖鑑', saved.levels['w2-10']?.stars[0] === true && saved.codex.includes('foe-claw'), saved.codex);
  check('首次打倒的字樣在金幣關著時不出現', !(await has(await say((w) => w.gain.boss))));
}
try {
  await g.frames(60, true);
  if (half.includes('a')) await first();
  if (half.includes('b')) {
    if (half === 'b') {
      await g.run(() => (window as W).__trial.startLevel('w2-10'));
      await g.until('playing', 2);
      await wait('rest');
    }
    await second();
  }
  check('沒有錯誤', !g.problems.length && !g.site.missing.length, [...g.problems.slice(0, 4), ...g.site.missing]);
} catch (e) {
  check('跑完', false, String(e).slice(0, 400));
  await g.page.screenshot({ path: `${OUT}/claw-${name}-error-${half}.png` }).catch(() => {});
} finally {
  await g.close();
}
end();
