// 第四世界的頭目「橡皮擦」：從 4-9 接著玩，每一回合、每一招拍一張。線都用真的手指或滑鼠按著開火畫出來。
// 用法：node scripts/cocos-eraser.ts <網頁版或小遊戲包> <chromium|webkit> <尺寸> [hant|hans] [a|b]；圖在 artifacts/cocos/eraser-*
import { mkdirSync } from 'node:fs';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
type At = [x: number, y: number];
// 分兩半，可以分開跑：a 從世界頁到擦出破洞；b 直接進關，從轉場到結局
const [, , dir, engine, view, lang = 'hant', half = 'ab'] = process.argv as unknown as [string, string, string, string, string, string?, string?];
const OUT = 'artifacts/cocos';
mkdirSync(OUT, { recursive: true });
const name = `${apiOf(dir) ?? 'web'}-${engine}-${view}-${lang}`;
const { check, end } = judge(`橡皮擦 ${name} ${half}`);
const g = await rig({ dir, engine, view, lang, store: { progress: levelsDone(39, { version: 4, bosses: 3, games: 80 }), world: '4' }, seed: 7 });
const T = <R>(f: (t: W) => R): Promise<R> => g.run(`(${f.toString()})(window.__trial)` as never) as Promise<R>;
const flat = (s: string): string => s.replace(/\s/g, '');
const has = async (s: string): Promise<boolean> => flat((await g.words()).join('')).includes(flat(s));
const say = (f: string) => g.run(`(${f})(window.__trial.words[window.__trial.lang].table)` as never) as Promise<string>;
/** 提示的兩行字一前一後跳出來，等一下 */
const advice = async (k: string): Promise<boolean> => {
  const [head, sub] = [await say(`(w) => w.advice.${k}[0]`), await say(`(w) => w.advice.${k}[1]`)];
  for (let i = 0; i < 6; i++) {
    if ((await has(head)) && (await has(sub))) return true;
    await g.frames(4, true);
  }
  return false;
};
const mode = () => T((t) => t.world.boss?.boss.mode ?? 'none') as Promise<string>;
const round = () => T((t) => t.world.boss?.boss.eraser.round ?? 6) as Promise<number>;
const look = async (where: string, tag: string): Promise<void> => {
  await g.frames(1, true);
  const bad = (await inspect(g.page)) as string[];
  check(`${where}：排版`, !bad.length, bad.slice(0, 6));
  await g.page.screenshot({ path: `${OUT}/eraser-${name}-${tag}.png` });
};
/** 走到頭目換成其中一招，再多走幾格 */
const wait = async (want: string | string[], more = 0, most = 700): Promise<boolean> => {
  const list = [want].flat();
  // 牠已經倒下就不等了，結局只演幾秒
  for (let i = 0; i < most && ![...list, 'none'].includes(await mode()); i += 2) {
    // 等的時候沒有人在操作，不要讓船被打壞。轉場會補血，要看補了多少，就不幫忙
    if (!list.includes('change')) await g.run(() => { const p = (window as W).__trial.world.player; if (p.hp > 0) p.hp = p.maxHp; });
    await g.frames(2);
  }
  const ok = list.includes(await mode());
  if (more) await g.frames(more, true);
  return ok;
};
/** 船放到場地的這裡，補滿血，不會無敵 */
const put = ([x, y]: At): Promise<void> => g.run(([x, y]: W) => {
  const { world: w } = (window as W).__trial;
  Object.assign(w.player, { x, y, px: x, py: y, vx: 0, vy: 0, hp: w.player.maxHp, invuln: 0 });
}, [x, y]) as Promise<void>;
/** 當作這一回合已經試了兩次沒成功 */
const stuck = () => g.run(() => { (window as W).__trial.world.boss.boss.eraser.tries = 2; });
const foe = () => T((t) => [t.world.boss.x, t.world.boss.y] as [number, number]) as Promise<At>;
const inked = () => T((t) => t.world.crayon.strokes.length) as Promise<number>;
/** 朝場地的這裡瞄準、開火 */
let held = false;
const hold = async ([x, y]: At): Promise<void> => {
  const [dx, dy] = await g.run(([x, y]: W) => {
    const { world: { player: p }, layout } = (window as W).__trial;
    const d = Math.hypot(x - p.x, y - p.y) || 1;
    return layout.flip ? [(y - p.y) / d, (x - p.x) / d] : [(x - p.x) / d, (y - p.y) / d];
  }, [x, y]) as At;
  const [cx, cy] = [g.width * 0.45, g.height * 0.72];
  if (g.f) {
    if (!held) await g.f.down(cx, cy);
    await g.f.move(cx + dx * 60, cy + dy * 60);
  } else {
    const at = await T((t) => t.toScreen(t.world.player.x, t.world.player.y));
    await g.page.mouse.move(...(await g.reach(at, dx, dy)));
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
/** 這裡一招一招擺好來拍：不讓升級的選卡插進來，來搗亂的敵人先趕走，舊的線先擦掉，牠才不會先去擦別條 */
const calm = () => g.run(() => { const { world: w } = (window as W).__trial; w.growth.need = 9999; for (const e of w.enemies) if (!e.boss) e.hp = 0; w.crayon.strokes = []; });
/** 按著開火，把船沿著這幾個點帶過去：槍口朝後，線留在走過的地方 */
const trail = async (at: readonly At[]): Promise<void> => {
  await calm();
  const [a, b] = [at[0]!, at[1]!];
  await put(a);
  await hold([a[0] * 2 - b[0], a[1] * 2 - b[1]]);
  for (let i = 1; i < at.length; i++) {
    const [p, q] = [at[i - 1]!, at[i]!];
    const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 24));
    for (let k = 1; k <= n; k++) {
      await put([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]);
      await g.frames(1);
    }
  }
  await free();
  // 放開之後筆還會留一下；等它提起來才移動船，不然線會跟著拉過去
  for (let i = 0; i < 40 && (await T((t) => t.world.crayon.tip !== null)); i += 2) await g.frames(2);
};
const REST: At = [70, 70];
/** 畫一條線給牠擦，直到這一回合結束；pic 是第一次擦的時候拍的 */
const feed = async (at: () => Promise<At[]>, from: number, pic = ''): Promise<boolean> => {
  for (let i = 0; i < 6 && (await round()) === from; i++) {
    await put(REST);
    await wait('prowl');
    await trail(await at());
    await put(REST);
    if (await wait('rub', 24, 60) && !i && pic) await look(`${pic}：牠在擦`, `${pic}-rub`);
    await wait(['chew', 'ouch', 'grind', 'slip'], 0, 500);
  }
  return (await round()) > from;
};
const LOOP: At[] = [[300, 120], [760, 120], [900, 280], [760, 440], [300, 440]];
/** 從牠旁邊畫到紙邊的這一點 */
const toward = async (edge: At): Promise<At[]> => {
  const [x, y] = await foe();
  const d = Math.hypot(edge[0] - x, edge[1] - y) || 1;
  return [[x + ((edge[0] - x) / d) * 90, y + ((edge[1] - y) / d) * 90], edge];
};
/** 畫一條線騙牠做出這一招；牠可能剛好在瞄準，最多試四次 */
const trick = async (want: string, path: () => Promise<At[]>, more: number): Promise<boolean> => {
  for (let i = 0; i < 4; i++) {
    if (process.env.LOUD) console.log(want, i, await round(), await mode());
    await put(REST);
    await wait('prowl');
    await trail(await path());
    await put(REST);
    if ((await wait([want, 'chew'], 0, 400)) && (await mode()) === want) {
      if (more) await g.frames(more, true);
      return true;
    }
  }
  return false;
};

/** 前半：世界頁、說明、登場、三回合 */
async function first(): Promise<void> {
  await g.press('worlds');
  await g.until('worlds');
  await g.press('world4');
  await g.until('map', 70);
  await look('世界頁', '00-map');
  check('過了 4-9 的存檔，第 4-10 關可以玩', (await T((t) => t.level)) === 'w4-10');
  await g.press('level10');
  await g.until('brief');
  await look('說明', '00-brief');
  await g.press('go');
  await g.until('playing', 70);
  await calm();
  check('放牠自己的音樂', (await T((t) => t.sound.song)) === 'eraser');
  await look('登場', '01-intro');
  check('開場的字有關卡名', await has(await say('(w) => w.worlds[3].names[9]')));

  await put(REST);
  await wait('prowl', 16);
  check('先說畫線給牠擦', await advice('scrub'));
  await look('第一回合', '02-prowl');
  await wait('aim', 24);
  await look('沒有線：看準了要衝', '03-aim');
  await put([70, 480]);
  await wait('lunge', 4);
  await look('衝過去', '04-lunge');

  // 直接打牠：彈開，說要怎麼做
  await wait('prowl');
  const life = await T((t) => t.world.boss.hp);
  // 試了兩次都沒成功才多說這一句
  await stuck();
  const [x, y] = await foe();
  await put([x, y + (y < 280 ? 130 : -130)]);
  await hold([x, y]);
  await g.frames(24, true);
  check('直接打不扣血，說子彈沒有用', (await T((t) => t.world.boss.hp)) === life && (await advice('rubber')));
  await look('子彈彈開', '05-bonk');
  await free();
  check('擦夠了，變小一號', await feed(async () => LOOP, 0, '06-one'));
  await look('變小了', '07-less');

  await put(REST);
  await wait('prowl', 16);
  check('第二回合不插嘴，屑屑怎麼擋等卡住再說', !(await has(await say('(w) => w.advice.crumbs[0]'))));
  check('第二回合擦夠了', await feed(async () => LOOP, 1, '08-two'));

  await put(REST);
  await wait('prowl', 16);
  check('第三回合說要畫到紙邊', await advice('edge'));
  await look('紙邊亮起來', '09-edge');
  check('線通到紙邊，牠連紙邊一起擦', await trick('grind', () => toward([1034, 280]), 30));
  await look('擦紙邊', '10-grind');
  check('擦出一對破洞', (await wait('ouch', 14)) && (await T((t) => t.world.crayon.holes.length)) === 1);
  await look('破洞', '11-rip');
}
/** 後半：轉場、掉出去、膠帶、圍起來、結局 */
async function second(): Promise<void> {
  if ((await round()) < 3) await g.run(() => {
    const { world: w } = (window as W).__trial;
    const e = w.boss;
    e.hp = e.boss.maxHp / 2;
    e.boss.eraser.round = 3;
    w.crayon.holes.push({ flat: true, at: 280, t: 1, shut: 0 });
    Object.assign(e.boss, { mode: 'ouch', t: 0.02, dur: 1 });
  });
  await put(REST);
  await g.run(() => { (window as W).__trial.world.player.hp = 1; });
  await wait('change', 40);
  check('轉場補一格血', (await T((t) => t.world.player.hp)) === 2);
  check('說牠變小了，要怎麼引牠出去', await advice('tiny'));
  await look('轉場', '20-change');
  await wait('prowl', 10);
  await look('第四回合', '21-prowl');

  // 船從破洞飛出去，從對面回來
  await put([1000, 280]);
  await hold([200, 280]);
  let wrapped = false;
  for (let i = 0; i < 60 && !wrapped; i++) {
    await g.frames(1, true);
    wrapped = (await T((t) => t.world.player.x)) < 300;
  }
  await free();
  check('從右邊的洞出去，從左邊回來', wrapped);
  // 洞口那一小段線也算餌，先拿掉，牠才不會現在就掉出去
  await calm();
  // 大字從大縮到剛好，停下來才量
  await g.frames(20, true);
  await look('穿過破洞', '22-wrap');
  await put([70, 480]);
  await wait('prowl');
  // 線停在場地中間：牠停住，說要通到破洞
  const short = async (): Promise<At[]> => {
    const [x, y] = await foe();
    return [[x < 520 ? x + 90 : x - 90, y], [520, y < 280 ? 440 : 120]];
  };
  await stuck();
  check('線沒有通到洞：停住，說怎麼畫', (await trick('chew', short, 6)) && (await round()) === 3 && (await advice('halt')));
  await look('停住了', '23-halt');
  const fell = await trick('slip', () => toward([1034, 280]), 2);
  await look('煞不住', '24-slip');
  await wait('ouch', 14);
  check('掉出破洞，扣一格', fell && (await round()) === 4);
  await look('掉出去了', '25-fall');
  await wait('back', 14);
  await look('從對面爬回來', '26-back');

  await wait('prowl', 16);
  check('第五回合不插嘴，膠帶等卡住再說', !(await has(await say('(w) => w.advice.tape[0]'))));
  await look('膠帶', '27-tape');
  check('再擦出一對新的洞', (await trick('grind', () => toward([520, 554]), 30)) && (await wait('chew', 14)) && (await T((t) => t.world.crayon.holes.some((h: W) => !h.shut && !h.flat))));
  await look('新的洞', '28-again');
  const at = await T((t) => t.world.crayon.holes.find((h: W) => !h.shut)?.at ?? 520) as number;
  await trick('slip', () => toward([at, 554]), 40);
  check('第二次掉出去', (await round()) === 5);

  await wait('flee', 16);
  check('最後一回合：說畫圈圍住牠', await advice('corner'));
  await look('換牠怕你', '29-flee');
  await wait('flee');
  for (let i = 0; i < 4 && !['caged', 'none'].includes(await mode()); i++) {
    // 牠會逃，所以先讓牠待在中間
    const stay = () => g.run(() => { const e = (window as W).__trial.world.boss; if (e) Object.assign(e, { x: 520, y: 280, px: 520, py: 280, vx: 0, vy: 0 }); });
    await calm();
    for (let k = 0; k <= 40 && !['caged', 'none'].includes(await mode()); k++) {
      const a = (k / 34) * 2 * Math.PI;
      await stay();
      await put([520 + Math.cos(a) * 100, 280 + Math.sin(a) * 100]);
      await hold([520 + Math.cos(a - 0.5) * 100, 280 + Math.sin(a - 0.5) * 100]);
      await g.frames(2, true);
    }
    await free();
    await g.frames(20);
  }
  check('用手指畫一圈，圍住了', (await mode()) === 'caged', { 線: await inked() });
  await look('圍住了', '30-caged');
  await wait('none', 0, 300);
  check('結局正在演', await T((t) => t.phase === 'playing' && t.field.fx.fall !== null));
  // 大字從大縮到剛好，停下來才量
  await g.frames(26, true);
  await look('只剩一小塊', '31-gone');
  await g.frames(50, true);
  await look('幫牠畫新的身體', '32-redraw');
  await g.frames(140, true);
  await look('牠跳起來', '33-hop');
  await g.until('verdict', 200);
  await look('過關', '34-win');
  const saved = await T((t) => t.saved);
  check('存下過關和圖鑑', saved.levels['w4-10']?.stars[0] === true && saved.codex.includes('foe-eraser'), saved.codex);
  check('過關的字是畫了新的身體，不是擊破', (await has(await say('(w) => w.end.redrawn'))) || !(await has('擊破')));
  // 再玩一次：上一局的破洞、膠帶、線都要不見
  await g.press('again');
  await g.until('playing', 70);
  await g.frames(20, true);
  check('重玩時紙邊是完整的', await T((t) => t.field.rimmed === '' && !t.world.crayon.holes.length && !t.world.crayon.strokes.length));
  await look('重玩', '35-again');
  // 輸了要說輸在的那一回合怎麼打，不是同一句。讓牠一直壓在船上，直到船壞掉
  await wait('prowl');
  await g.run(() => { (window as W).__trial.world.boss.boss.eraser.round = 5; });
  for (let i = 0; i < 60 && (await T((t) => t.phase)) === 'playing'; i++) {
    await g.run(() => {
      const { world: { player: p, boss: b } } = (window as W).__trial;
      Object.assign(p, { hp: 1, invuln: 0 });
      Object.assign(b, { x: p.x, y: p.y, px: p.x, py: p.y });
    });
    await g.frames(2);
  }
  await g.until('verdict', 200);
  await g.frames(40, true);
  const [what, how] = [await say('(w) => w.advice.corner[0]'), await say('(w) => w.advice.corner[1]')];
  check('輸了：說最後一回合要圍住牠', (await has(what)) && (await has(how)), await g.words());
  await look('輸了', '36-lost');
}
try {
  await g.frames(60, true);
  if (half.includes('a')) await first();
  if (half.includes('b')) {
    if (half === 'b') {
      await g.run(() => (window as W).__trial.startLevel('w4-10'));
      await g.until('playing', 2);
      await calm();
      await wait('prowl');
    }
    await second();
  }
  check('沒有錯誤', !g.problems.length && !g.site.missing.length, [...g.problems.slice(0, 4), ...g.site.missing]);
} catch (e) {
  check('跑完', false, String(e).slice(0, 400));
  await g.page.screenshot({ path: `${OUT}/eraser-${name}-error-${half}.png` }).catch(() => {});
} finally {
  await g.close();
}
end();
