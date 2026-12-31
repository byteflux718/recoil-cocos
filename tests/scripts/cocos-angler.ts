// 第三世界的頭目「提燈鮟鱇」：從 3-9 接著玩，每一回合、每一招拍一張。騙牠咬海膽、打斷線、丟燈都用真的手指或滑鼠。
// 用法：node scripts/cocos-angler.ts <網頁版或小遊戲包> <chromium|webkit> <尺寸> [hant|hans] [a|b]；圖在 artifacts/cocos/angler-*
import { mkdirSync } from 'node:fs';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
type At = [x: number, y: number];
// 分兩半，可以分開跑：a 從世界頁到第三次咬海膽；b 直接進關，從轉場到結局
const [, , dir, engine, view, lang = 'hant', half = 'ab'] = process.argv as unknown as [string, string, string, string, string, string?, string?];
const OUT = 'artifacts/cocos';
mkdirSync(OUT, { recursive: true });
const name = `${apiOf(dir) ?? 'web'}-${engine}-${view}-${lang}`;
const { check, end } = judge(`提燈鮟鱇 ${name} ${half}`);
const g = await rig({ dir, engine, view, lang, store: { progress: levelsDone(29, { version: 4, bosses: 3, games: 80 }), world: '3' }, seed: 7 });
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
const round = () => T((t) => t.world.boss?.boss.angler.round ?? 6) as Promise<number>;
const hp = () => T((t) => t.world.player.hp) as Promise<number>;
const look = async (where: string, tag: string): Promise<void> => {
  const bad = (await inspect(g.page)) as string[];
  check(`${where}：排版`, !bad.length, bad.slice(0, 6));
  await g.page.screenshot({ path: `${OUT}/angler-${name}-${tag}.png` });
};
/** 走到頭目換成這一招，再多走幾格 */
const wait = async (want: string, more = 0, most = 700): Promise<boolean> => {
  // 牠已經倒下就不等了，結局只演幾秒
  for (let i = 0; i < most && ![want, 'none'].includes(await mode()); i += 2) await g.frames(2);
  const ok = (await mode()) === want;
  if (more) await g.frames(more, true);
  return ok;
};
/** 船放到場地的這裡，補滿血，不會無敵 */
const put = ([x, y]: At): Promise<void> => g.run(([x, y]: W) => {
  const { world: w } = (window as W).__trial;
  Object.assign(w.player, { x, y, px: x, py: y, vx: 0, vy: 0, hp: w.player.maxHp, invuln: 0 });
}, [x, y]) as Promise<void>;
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
/** 用重擊把手上的燈丟過去：瞄準、放開、按重擊 */
const hurl = async (to: At): Promise<void> => {
  await hold(to);
  await g.frames(1);
  await free();
  await g.run(() => { (window as W).__trial.world.player.heavyCd = 0; });
  if (g.f) {
    const at = await T((t) => t.layout.heavy);
    await g.f.down(at.x, at.y);
    await g.settle();
    await g.frames(1);
    await g.f.up(at.x, at.y);
  } else {
    await g.page.mouse.down({ button: 'right' });
    await g.settle();
    await g.frames(1);
    await g.page.mouse.up({ button: 'right' });
  }
  await g.settle();
  await g.frames(2, true);
};
/** 這裡一招一招擺好來拍，不讓升級的選卡插進來；撲火魚也先趕走，另外有它們自己的測試 */
const calm = () => g.run(() => { const { world: w } = (window as W).__trial; w.growth.need = 9999; });
const REST: At = [70, 500];
const orb = (real: boolean) => g.run((real) => { const q = (window as W).__trial.world.boss.boss.angler.orbs.find((o: W) => o.real === real); return [q.x, q.y]; }, real) as Promise<At>;
/** 撿完真的光珠，海膽醒來 */
const pearls = async (): Promise<void> => {
  while ((await mode()) === 'seek') {
    await put(await orb(true));
    await g.frames(2, true);
  }
};
/** 站到海膽旁邊（會動的就站到它要去的地方），用真的手指開一槍，馬上離開。咬到為止 */
const bait = async (tag: string, most = 4): Promise<boolean> => {
  const from = await round();
  for (let i = 0; i < most && (await round()) === from; i++) {
    await put(REST);
    for (let n = 0; n < 200 && !((await mode()) === 'hunt' && (await T((t) => t.world.boss.boss.t <= 0))); n++) await g.frames(2);
    const u = await T((t) => {
      const { x, y, px, py } = t.world.boss.boss.angler.urchin;
      const v = Math.hypot(x - px, y - py) * 120;
      return v > 5 ? { x: x + (x - px) * 150, y: y + (y - py) * 150, to: [x, y] } : { x, y: y + (y < 280 ? 72 : -72), to: [x, y] };
    });
    await put([u.x, u.y]);
    await hold(u.to as At);
    await g.frames(4, true);
    await free();
    await g.frames(10, true);
    if (i === 0) await look(`${tag}：牠盯著火光`, `${tag}-aim`);
    await put(REST);
    await wait('lunge', 6);
    if (i === 0) await look(`${tag}：咬過去`, `${tag}-lunge`);
    await g.frames(40, true);
  }
  return (await round()) === from + 1;
};

/** 前半：世界頁、說明、登場、三回合 */
async function first(): Promise<void> {
  await g.press('worlds');
  await g.until('worlds');
  await g.press('world3');
  await g.until('map', 70);
  await look('世界頁', 'map');
  check('過了 3-9 的存檔，第 3-10 關可以玩', (await T((t) => t.level)) === 'w3-10');
  await g.press('level10');
  await g.until('brief');
  await look('說明', 'brief');
  await g.press('go');
  await g.until('playing', 70);
  await calm();
  check('放頭目的音樂', (await T((t) => t.sound.song)) === 'angler');
  await look('登場', '01-intro');
  check('開場的字有關卡名', await has(await say('(w) => w.worlds[2].names[9]')));

  await wait('seek', 90);
  check('先說怎麼分真假', await advice('lamp'));
  await look('第一回合：哪個才是真的', '02-seek');
  const full = await hp();
  await put(await orb(false));
  check('靠近假燈，嘴巴張開', await wait('trap', 32, 20));
  check('說那是牠的燈', await advice('trap'));
  await look('假燈：嘴巴張開', '03-trap');
  await put(REST);
  check('來得及離開，不扣血', (await wait('chew', 6)) && (await hp()) === full);
  await look('假燈：咬空', '04-snap');
  await wait('seek');
  await pearls();
  await g.frames(20, true);
  check('撿到真的，說怎麼騙牠', (await mode()) === 'hunt' && (await advice('prick')));
  await look('海膽醒了', '05-urchin');

  // 直接打牠：彈開，說要怎麼做
  const life = await T((t) => t.world.boss.hp);
  await put(await T((t) => [t.world.boss.x, t.world.boss.y + (t.world.boss.y < 280 ? 130 : -130)] as [number, number]));
  await hold(await T((t) => [t.world.boss.x, t.world.boss.y] as [number, number]));
  await g.frames(24, true);
  check('直接打不扣血，說打不動', (await T((t) => t.world.boss.hp)) === life && (await advice('thick')));
  await look('打不動', '06-thick');
  await free();
  check('咬到海膽，扣一格', await bait('07-bait'));
  await look('刺到了', '08-prick');

  await put(REST);
  await wait('seek', 110);
  check('第二回合：兩盞假的', (await T((t) => t.world.boss.boss.angler.orbs.length)) === 3);
  await look('第二回合', '09-two');
  await pearls();
  await put(REST);
  await g.frames(70, true);
  await look('海膽跟著洋流走', '10-drift');
  check('騙牠咬會動的海膽', await bait('11-drift'));

  await put(REST);
  await wait('seek', 130);
  check('第三回合：兩顆真的、三盞假的、睡著的撲火魚', (await T((t) => t.world.boss.boss.angler.orbs.length)) === 5 && (await T((t) => t.world.enemies.length)) > 1);
  await look('第三回合', '12-three');
  // 先停在旁邊一格，提示才知道船在哪裡，不會蓋在船上
  const one = await orb(true);
  await put([one[0] + (one[0] > 520 ? -90 : 90), one[1]]);
  await g.frames(2, true);
  await put(one);
  await g.frames(8, true);
  check('撿到一顆，說還有一顆', (await mode()) === 'seek' && (await advice('more')));
  await look('還有一顆', '13-more');
  await pearls();
  check('第三次咬到海膽', await bait('14-third'));
}
/** 站在這裡讓牠盯著，最後一刻讓開 */
const dodge = async (): Promise<boolean> => {
  await put([520, 280]);
  for (let i = 0; i < 400 && !((await mode()) === 'aim' && (await T((t) => t.world.boss.boss.t < 0.2))); i++) await g.frames(1);
  const aside = await T((t) => {
    const { boss: e } = t.world;
    const a = Math.atan2(e.boss.goalY - e.y, e.boss.goalX - e.x) + Math.PI / 2;
    return [520 + Math.cos(a) * 130, 280 + Math.sin(a) * 130] as [number, number];
  });
  await put(aside);
  const was = await hp();
  await wait('lunge', 3, 60);
  const safe = async () => (await hp()) === was;
  for (let i = 0; i < 60 && (await mode()) === 'lunge'; i++) await g.frames(1);
  await g.frames(2, true);
  return safe();
};
const lamp = () => T((t) => [t.world.boss.boss.angler.lamp.x, t.world.boss.boss.angler.lamp.y] as [number, number]) as Promise<At>;
const grab = async (): Promise<boolean> => {
  const holds = () => T((t) => t.world.boss.boss.angler.lamp.state === 'ship') as Promise<boolean>;
  for (let i = 0; i < 60 && !(await holds()); i++) {
    await put(await lamp());
    await g.frames(2, true);
  }
  return holds();
};
/** 後半：轉場、打斷線、丟進漩渦、丟進嘴裡、結局 */
async function second(): Promise<void> {
  if ((await round()) < 3) await g.run(() => {
    const e = (window as W).__trial.world.boss;
    e.hp = e.boss.maxHp / 2;
    e.boss.angler.round = 3;
    Object.assign(e.boss, { mode: 'ouch', t: 0.02, dur: 1 });
  });
  await put([520, 420]);
  await g.run(() => { (window as W).__trial.world.player.hp = 1; });
  await wait('change', 40);
  check('轉場補一格血，睡著的魚不見', (await hp()) === 2 && (await T((t) => t.world.enemies.length)) === 1);
  check('說牠把光吃掉了', await advice('dark'));
  await look('轉場：光被吃掉', '20-dark');
  await wait('prowl', 30);
  await look('牠的燈亮起來', '21-lit');
  await put([520, 280]);
  await wait('aim', 40);
  await look('第四回合：盯著船', '22-aim');
  check('看到眼睛再讓開，咬不到', await dodge());
  await look('撲空', '23-miss');
  check('第二次也閃得掉', await dodge());
  check('連咬兩次之後線拉直', await wait('taut', 10));
  check('說打斷那條線', await advice('taut'));
  await look('線拉直', '24-taut');
  for (let tries = 0; tries < 4 && (await round()) === 3; tries++) {
    if (tries) {
      await dodge();
      await dodge();
      await wait('taut', 6);
    }
    const [mid, side] = await T((t) => {
      const { boss: e } = t.world;
      const { lamp: q } = e.boss.angler;
      const [x, y] = [(e.x + q.x * 2) / 3, (e.y + q.y * 2) / 3];
      const a = Math.atan2(q.y - e.y, q.x - e.x) + Math.PI / 2;
      const k = Math.hypot(x + Math.cos(a) * 90 - 520, y + Math.sin(a) * 90 - 280) < Math.hypot(x - Math.cos(a) * 90 - 520, y - Math.sin(a) * 90 - 280) ? 90 : -90;
      return [[x, y], [x + Math.cos(a) * k, y + Math.sin(a) * k]] as [[number, number], [number, number]];
    });
    for (let i = 0; i < 40 && (await mode()) === 'taut'; i++) {
      await put(side);
      await hold(mid);
      await g.frames(4, true);
      if (i === 5 && !tries) await look('打線', '25-fray');
    }
    await free();
  }
  check('用手指打斷線', (await round()) === 4);
  await look('線斷了', '26-cut');

  await wait('prowl', 10);
  await g.run(() => { (window as W).__trial.world.enemies.filter((e: W) => !e.boss).forEach((e: W) => { e.hp = 0; }); });
  check('撿得到燈，說丟進漩渦', (await grab()) && (await advice('carry')));
  await look('燈在手上', '27-carry');
  for (let i = 0; i < 5 && (await round()) === 4 && !['dive', 'spun'].includes(await mode()); i++) {
    await grab();
    await put([540, 170]);
    for (let n = 0; n < 200 && !(await T((t) => { const { wide, lamp: q } = t.world.boss.boss.angler; return wide > 0.95 && q.state === 'ship'; })); n++) {
      await put([540, 170]);
      await g.frames(2, true);
    }
    await hurl([800, 170]);
    if (i === 0) await look('丟出去', '28-throw');
    for (let n = 0; n < 60 && !['dive', 'spun'].includes(await mode()); n++) await g.frames(2);
  }
  check('用重擊丟進漩渦，牠跟著跳進去', ['dive', 'spun'].includes(await mode()));
  await put(REST);
  await wait('spun', 50);
  await look('在漩渦裡轉', '29-spun');
  await wait('ouch', 20);
  check('第五格', (await round()) === 5);
  await look('燈壞了', '30-broken');

  await wait('prowl', 20);
  check('撿起壞掉的燈，說丟進嘴裡', (await grab()) && (await advice('mouth')));
  await look('最後一回合', '31-last');
  /** 在牠面前，把燈丟過去 */
  const feed = async (): Promise<void> => {
    await grab();
    for (let n = 0; n < 300 && (await mode()) !== 'aim'; n++) {
      await g.frames(1);
      await put([520, 280]);
    }
    const at = await T((t) => { const { boss: e, player: p } = t.world; const a = Math.atan2(p.y - e.y, p.x - e.x); return [[e.x + Math.cos(a) * 150, e.y + Math.sin(a) * 150], [e.x, e.y]] as [[number, number], [number, number]]; });
    await put(at[0]);
    await hurl(at[1]);
    await g.frames(8, true);
  };
  const shut = () => T((t) => t.world.boss?.boss.angler.shut ?? false) as Promise<boolean>;
  await feed();
  const closed = await say('(w) => w.play.closed');
  let bumped = await has(closed);
  for (let i = 0; i < 12 && !bumped; i++) {
    await g.frames(3, true);
    bumped = await has(closed);
  }
  check('一開始嘴巴閉著，燈彈回來', (await round()) === 5 && bumped, { 閉著: await shut() });
  await look('嘴巴沒開', '32-shut');
  for (let i = 0; i < 4 && (await round()) === 5; i++) {
    // 下一次就張嘴
    const open = () => g.run(() => { const e = (window as W).__trial.world.boss; if (e) e.boss.angler.tries = 2; });
    await put([520, 280]);
    await open();
    await wait('prowl');
    await open();
    if ((await mode()) !== 'none') await feed();
  }
  check('嘴巴張開時丟進去就過關', (await mode()) === 'none');
  check('結局正在演', await T((t) => t.phase === 'playing' && t.field.fx.fall !== null));
  // 大字從大縮到剛好，停下來才量
  await g.frames(26, true);
  await look('吞下去', '33-gulp');
  await g.frames(54, true);
  await look('小魚游出來', '34-fry');
  await g.frames(70, true);
  await look('整片海亮起來', '35-dawn');
  await g.until('verdict', 200);
  await look('過關', '36-win');
  const saved = await T((t) => t.saved);
  check('存下過關和圖鑑', saved.levels['w3-10']?.stars[0] === true && saved.codex.includes('foe-angler'), saved.codex);
  check('過關的字是找到小魚，不是擊破', (await has(await say('(w) => w.end.found'))) || !(await has('擊破')));
}
try {
  await g.frames(60, true);
  if (half.includes('a')) await first();
  if (half.includes('b')) {
    if (half === 'b') {
      await g.run(() => (window as W).__trial.startLevel('w3-10'));
      await g.until('playing', 2);
      await calm();
      await wait('seek');
    }
    await second();
  }
  check('沒有錯誤', !g.problems.length && !g.site.missing.length, [...g.problems.slice(0, 4), ...g.site.missing]);
} catch (e) {
  check('跑完', false, String(e).slice(0, 400));
  await g.page.screenshot({ path: `${OUT}/angler-${name}-error-${half}.png` }).catch(() => {});
} finally {
  await g.close();
}
end();
