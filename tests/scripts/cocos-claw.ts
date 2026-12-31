// 第二世界的頭目「夾娃娃機」：從 2-9 接著玩，每一招拍一張，用真的手指或滑鼠推炸彈、甩爪子、打倒牠。
// 用法：node scripts/cocos-claw.ts <網頁版或小遊戲包> <chromium|webkit> <尺寸> [hant|hans] [a|b]；圖在 artifacts/cocos/claw-*
import { mkdirSync } from 'node:fs';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
// 分兩半，可以分開跑：a 從世界頁到第三次夾到炸彈；b 直接進關，從轉場到打倒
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
  const ok = (await mode()) === want;
  if (more) await g.frames(more, true);
  return ok;
};
/** 畫面上的位置換成場地的：s 是離畫面中間多遠（右邊是正的），d 是離上緣多遠。直向時兩軸對調 */
const spot = (s: number, d: number): Promise<[number, number]> => T(`(t) => { const w = t.world; return t.layout.flip ? [${d}, w.h / 2 + ${s}] : [w.w / 2 + ${s}, ${d}]; }` as never);
/** 機台離畫面中間多遠 */
const along = () => T((t) => (t.layout.flip ? t.world.boss.y - t.world.h / 2 : t.world.boss.x - t.world.w / 2)) as Promise<number>;
/** 船放到這裡，補滿血，不會無敵 */
const put = async (s: number, d: number): Promise<void> => {
  await g.run(([x, y]: W) => {
    const { world: w } = (window as W).__trial;
    Object.assign(w.player, { x, y, px: x, py: y, vx: 0, vy: 0, hp: w.player.maxHp, invuln: 0 });
    w.enemyShots.length = 0;
  }, await spot(s, d));
};
/** 一格一格走，船一直待在某個東西上面，直到影子停住 */
const lure = (what: 'bomb' | 'cat' | 'self', stop: 'near' | 'lock' | 'fake'): Promise<void> => g.run(([what, stop]: W) => {
  const w = window as W;
  const { world } = w.__trial;
  const [x, y] = [world.player.x, world.player.y];
  for (let i = 0; i < 900; i++) {
    const b = world.boss.boss;
    const c = b.claw;
    const to = c.toys.find((t: W) => t.kind === what) ?? { x, y };
    if (b.mode === 'aim' || b.mode === 'rest') Object.assign(world.player, { x: to.x, y: to.y, vx: 0, vy: 0, hp: world.player.maxHp });
    if (b.mode === 'aim' && c.shown && ((stop === 'lock' && b.step === 3) || (stop === 'fake' && b.step === 1) || (stop === 'near' && b.t < 1 && Math.hypot(c.x - to.x, c.y - to.y) < 50))) break;
    w.__frames(1, false);
  }
  w.__frames(3, true);
}, [what, stop]) as Promise<void>;
/** 畫面上往這個方向瞄準、開火 */
let held = false;
const hold = async (dx: number, dy: number): Promise<void> => {
  const [x, y] = [g.width * 0.45, g.height * 0.72];
  if (g.f) {
    if (!held) await g.f.down(x, y);
    await g.f.move(x + dx * 60, y + dy * 60);
  } else {
    const { x, y } = await T((t) => t.show?.toScreen?.(t.world.player.x, t.world.player.y) ?? { x: t.layout.field.x + t.world.player.x * t.layout.scale, y: t.layout.field.y + t.world.player.y * t.layout.scale });
    await g.page.mouse.move(x + dx * 100, y + dy * 100);
    if (!held) await g.page.mouse.down();
  }
  held = true;
};
const free = async (): Promise<void> => {
  if (!held) return;
  held = false;
  if (g.f) await g.f.up(g.width * 0.45, g.height * 0.72);
  else await g.page.mouse.up();
  await g.settle();
};
/** 用真的手指甩：照畫面上的準星，往擺動的反方向開槍，直到換成別的招。at 是甩到需要的幾成時停下來拍照 */
const swing = async (most = 900, at = 9): Promise<number> => {
  let n = 0;
  while (n < most && (await mode()) === 'swing') {
    const [dx, dy, high] = await T((t) => {
      const { angle: a, spin } = t.world.boss.boss.claw;
      const dir = Math.abs(spin) < 0.12 ? -Math.sign(a) || 1 : Math.sign(spin);
      return [-dir * Math.cos(a), dir * Math.sin(a), Math.abs(a)] as [number, number, number];
    });
    if (high > at) break;
    await hold(dx, dy);
    await g.frames(4);
    n += 4;
  }
  return n;
};
const hp = () => T((t) => t.world.player.hp) as Promise<number>;
const round = () => T((t) => t.world.boss?.boss.claw.round ?? 6) as Promise<number>;
const advice = async (k: string): Promise<boolean> => (await has(await say(`(w) => w.advice.${k}[0]` as never))) && (await has(await say(`(w) => w.advice.${k}[1]` as never)));

/** 這裡一招一招擺好來拍，不讓升級的選卡插進來；選卡由 cocos-levels.ts 測 */
const calm = () => g.run(() => { (window as W).__trial.world.growth.need = 9999; });
/** 前半：世界頁、說明、登場、示範、騙牠夾炸彈三次，中間被抓一次 */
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
  await calm();
  check('放頭目的音樂', (await T((t) => t.sound.song)) === 'boss');
  await look('登場', '01-intro');
  check('開場的字有關卡名和目標', (await has(await say((w) => w.worlds[1].names[9]))) && (await has(await say((w) => w.goal.boss(w.codex.foes.claw[0])))));
  await wait('aim', 60);
  await put(150, 420);
  await look('示範：影子去找小熊', '02-demo');
  check('示範是夾小熊，不會抓船', (await wait('feed', 26)) && (await T((t) => t.world.boss.boss.claw.held.kind)) === 'bear');
  await look('示範：夾起來吃掉', '03-demo-eat');
  await wait('rest', 14);
  check('示範完說怎麼做', await advice('lure'));
  await look('提示', '04-lure');

  // 打機台、推娃娃：用真的手指
  await put(await along(), 260);
  await g.run(() => { const b = (window as W).__trial.world.boss.boss; Object.assign(b, { mode: 'rest', t: 9, dur: 9 }); });
  const life = await T((t) => t.world.boss.hp);
  await hold(0, -1);
  await g.frames(50, true);
  await look('打到機台：旁邊的頭暈計漲起來', '05-chip');
  check('打機台不扣血，頭暈會漲，說一句為什麼', (await T((t) => t.world.boss.hp)) === life && (await T((t) => t.world.boss.boss.claw.faint)) > 0.1 && (await advice('knock')));
  await g.run(() => { const c = (window as W).__trial.world.boss.boss.claw; Object.assign(c, { faint: 0.82, struck: 0 }); });
  await g.frames(3, true);
  await look('快暈了', '05-near');
  for (let i = 0; i < 40 && !(await T((t) => t.world.boss.boss.claw.faintT > 0)); i++) await g.frames(6, true);
  await g.frames(8, true);
  check('打滿就頭暈，說有什麼用', (await T((t) => t.world.boss.boss.claw.faintT)) > 0 && (await T((t) => t.world.boss.hp)) === life && (await advice('slow')));
  await look('頭暈了', '05-dizzy');
  await free();
  const was = await T((t) => { const b = t.world.boss.boss.claw.toys[0]; return [b.x, b.y] as [number, number]; });
  await g.run(() => { const { world: w } = (window as W).__trial; const b = w.boss.boss.claw.toys[0]; Object.assign(w.boss.boss, { mode: 'rest', t: 3, dur: 3 }); Object.assign(w.player, { x: b.x - 120, y: b.y, vx: 0, vy: 0 }); });
  // 場地的 x 變大，在直向的畫面是往下
  const [ax, ay] = (await T((t) => t.layout.flip)) ? [0, 1] : [1, 0];
  await hold(ax, ay);
  await g.frames(36, true);
  await free();
  check('子彈推得動炸彈', (await T((t) => t.world.boss.boss.claw.toys[0].x)) > was[0] + 15);

  await lure('bomb', 'near');
  await look('影子碰到炸彈', '06-aim');
  await lure('bomb', 'lock');
  await put(-150, 440);
  await g.frames(4, true);
  await look('影子停在炸彈上', '07-lock');
  await wait('feed', 22);
  await look('夾走炸彈', '08-hook');
  await wait('boom', 24);
  await look('在肚子裡鼓起來', '09-swell');
  await g.frames(12, true);
  await look('炸開', '10-burst');
  check('第一回合成功', (await round()) === 1);

  await put(0, 420);
  await wait('coins', 34);
  await look('撒硬幣的預告', '11-coins');
  await wait('rest', 34);
  check('硬幣撒出來了，留著缺口', (await T((t) => t.world.enemyShots.length)) > 6);
  await look('硬幣', '12-shower');
  await put(0, 440);
  await lure('cat', 'near');
  await look('第二回合：長得像的娃娃', '13-cats');
  await put(-200, 300);
  await g.run(() => { const b = (window as W).__trial.world.boss.boss; b.claw.toys.forEach((t: W, i: number) => { t.x = 760 + i * 55; t.y = 240; }); });
  await lure('self', 'lock');
  await put(200, 460);
  await wait('stuck', 6);
  await look('夾空', '14-miss');

  // 站著不動被抓住，用手指甩開
  await put(-120, 330);
  await lure('self', 'lock');
  const full = await hp();
  check('前半站在圈裡會被抓住', await wait('hoist', 24));
  check('說出怎麼甩開', await advice('caught'));
  await look('被抓住', '15-caught');
  await wait('swing', 20);
  await swing(900, 0.4);
  await g.frames(1, true);
  await look('甩', '16-swing');
  const n = await swing();
  check('順著擺動開槍就甩得開，不扣血', (await mode()) === 'rest' && (await hp()) === full, { 格: n });
  await g.frames(4, true);
  await look('甩開', '17-free');
  await free();
  await lure('bomb', 'lock');
  await put(200, 480);
  await wait('boom', 40);
  check('炸第二次之後提醒假動作', await advice('fake'));

  await put(0, 440);
  await wait('rest', 2);
  await lure('bomb', 'fake');
  check('第三回合放在轉盤上', await T((t) => t.world.terrain.wheels.every((w: W) => w.here)));
  await look('假裝停住', '18-fake');
  await lure('bomb', 'lock');
  await put(-200, 470);
  await wait('feed', 14);
  await look('第三回合夾到', '19-third');
}
/** 後半：轉場、甩爪子三回合，中間被丟進洞裡一次 */
async function second(): Promise<void> {
  if ((await round()) < 3 && (await mode()) !== 'feed') await g.run(() => {
    const { boss } = (window as W).__trial.world;
    const c = boss.boss.claw;
    Object.assign(c, { shown: true, round: 2, held: c.toys[0] ?? { kind: 'bomb', x: 480, y: 350, px: 480, py: 350, vx: 0, vy: 0, age: 1 } });
    Object.assign(boss.boss, { mode: 'feed', t: 0.7, dur: 0.7 });
  });
  await put(40, 400);
  await g.run(() => { (window as W).__trial.world.player.hp = 1; });
  await wait('change', 50);
  check('換成後半場的背景，轉盤收走，補兩格血', (await T((t) => t.scene)) === 'parkShow' && (await T((t) => t.world.terrain.wheels.every((w: W) => !w.here))) && (await hp()) === 3);
  check('說規則變了', await advice('rage'));
  await look('轉場', '20-rage');
  await wait('swing', 24);
  check('轉場最後一定抓起來，不扣血，說怎麼甩', (await hp()) === 3 && (await advice('swing')));
  await look('開始甩', '21-swing');
  await swing(900, 0.62);
  await g.frames(1, true);
  await look('越甩越高', '22-high');
  const n = await swing();
  await free();
  check('用手指甩得到，砸在機台上', (await mode()) === 'smash' && (await round()) === 4, { 格: n });
  await g.frames(5, true);
  await look('砸中', '23-smash');

  await put(0, 380);
  await wait('coins', 30);
  await look('後半撒硬幣的預告', '24-coins');
  await wait('rest', 6);
  // 後半打暈它：下一次比較好甩
  await put(await along(), 260);
  await g.run(() => { const b = (window as W).__trial.world.boss.boss; Object.assign(b, { t: 9, dur: 9 }); Object.assign(b.claw, { faint: 0.9, struck: 0, calm: 0 }); });
  await hold(0, -1);
  for (let i = 0; i < 40 && !(await T((t) => t.world.boss.boss.claw.faintT > 0)); i++) await g.frames(6, true);
  await g.frames(8, true);
  check('後半打暈它，說下一次比較好甩', (await T((t) => t.world.boss.boss.claw.faintT)) > 0 && (await advice('lean')));
  await look('後半頭暈', '25-dizzy');
  await free();
  await g.run(() => { (window as W).__trial.world.boss.boss.t = 0.3; });
  await put(0, 400);
  await wait('aim', 50);
  await put(0, 400);
  await g.frames(6, true);
  await look('綠色的影子', '25-aim');
  await lure('self', 'lock');
  await wait('swing', 10);
  await g.run(() => { const c = (window as W).__trial.world.boss.boss.claw; c.laneT = 0.02; c.spin = 0.9; });
  await g.frames(24, true);
  await look('硬幣要掉下來', '26-lane');
  await g.frames(48, true);
  await look('硬幣掉下來', '27-lane-fall');
  // 不甩：最後兩秒有警告，然後丟進洞裡
  await g.run(() => { const { world: w } = (window as W).__trial; Object.assign(w.player, { hp: w.player.maxHp }); Object.assign(w.boss.boss, { t: 1.9 }); Object.assign(w.boss.boss.claw, { hurt: false, laneT: 99, lane: null }); w.enemyShots.length = 0; });
  await g.frames(6, true);
  await look('快被丟掉了', '28-hurry');
  await wait('chute', 40);
  await look('掉進洞裡', '29-chute');
  await wait('rest', 10);
  check('掉進去只扣一格血，說哪裡沒做好', (await T((t) => t.world.player.maxHp - t.world.player.hp)) === 1 && (await advice('beat')));
  await look('滾出來', '30-out');
  await put(0, 400);
  await lure('self', 'lock');
  await wait('swing', 4);
  await swing(1100);
  await free();
  check('第二次砸中，說最後一下', (await round()) === 5 && (await wait('smash', 14)) && (await advice('last')));

  await put(0, 380);
  await wait('coins', 4);
  await wait('rest', 4);
  await put(0, 400);
  await lure('self', 'lock');
  await wait('swing', 4);
  await g.run(() => { (window as W).__trial.world.boss.boss.claw.hop = 0.35; });
  await g.frames(2, true);
  await look('機台要換邊', '31-hop');
  let tries = 0;
  while ((await mode()) !== 'none' && tries++ < 4) {
    await swing(1400);
    await free();
    if ((await mode()) === 'none') break;
    await wait('rest', 4);
    await put(0, 400);
    await lure('self', 'lock');
    await wait('swing', 4);
  }
  check('打得倒', (await mode()) === 'none', { 次: tries });
  await g.frames(12, true);
  await look('打倒', '32-down');
  await g.until('verdict', 140);
  await look('過關', '33-win');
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
      await calm();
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
