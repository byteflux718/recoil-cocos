// 玩家會走的路：第一次玩（直接進場、按住沒拖會提醒、飛起來提示才收）、按「下一關」、卡關時先玩下一關、
// 打贏每個世界的頭目、最後一個世界、舊存檔（穿著塗裝、有金幣、全部過關）更新之後。
// 用法：node scripts/cocos-flow.ts <網頁版或小遊戲包> <chromium|webkit> <尺寸> [hant|hans]；圖在 artifacts/cocos/flow-*
import { mkdirSync } from 'node:fs';
import { factsOf } from './cocos-facts.ts';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
const [, , dir, engine, view, lang = 'hant'] = process.argv as unknown as [string, string, string, string, string, string?];
const OUT = 'artifacts/cocos';
mkdirSync(OUT, { recursive: true });
const name = `${apiOf(dir) ?? 'web'}-${engine}-${view}-${lang}`;
const { check, end } = judge(`流程 ${name}`);
const { worlds } = await factsOf(dir);
const flat = (s: string): string => s.replace(/\s/g, '');

async function visit(title: string, store: Record<string, unknown>, go: (t: Awaited<ReturnType<typeof tools>>) => Promise<void>): Promise<void> {
  const t = await tools(store, title);
  try {
    await t.frames(60, true);
    await go(t);
    check(`${title}：沒有錯誤`, !t.problems.length && !t.site.missing.length, [...t.problems.slice(0, 4), ...t.site.missing]);
  } catch (e) {
    check(`${title}：跑完`, false, String(e).slice(0, 400));
    await t.page.screenshot({ path: `${OUT}/flow-${name}-error.png` }).catch(() => {});
  } finally {
    await t.close();
  }
}
async function tools(store: Record<string, unknown>, title: string) {
  const g = await rig({ dir, engine, view, lang, store });
  const T = <R>(f: (t: W) => R): Promise<R> => g.run(`(${f.toString()})(window.__trial)` as never) as Promise<R>;
  const say = (f: (w: W) => string) => g.run(`(${f.toString()})(window.__trial.words[window.__trial.lang].table)` as never) as Promise<string>;
  return {
    ...g, T, say,
    level: () => T((q) => q.level) as Promise<string>,
    has: async (f: (w: W) => string) => flat((await g.words()).join('')).includes(flat(await say(f))),
    look: async (where: string, tag = '') => {
      const bad = (await inspect(g.page)) as string[];
      check(`${title}，${where}：排版`, !bad.length, bad.slice(0, 6));
      if (tag) await g.page.screenshot({ path: `${OUT}/flow-${name}-${tag}.png` });
    },
    /** 直接結束這一關，等到結算 */
    over: async (how: 'win' | 'fail') => {
      await g.run((h) => (window as W).__trial.cheat(h), how);
      await g.until('verdict', 170);
      await g.frames(40, true);
    },
    start: async (id: string) => {
      await g.run((l) => (window as W).__trial.startLevel(l), id);
      await g.until('playing', 30);
    },
  };
}
/** 手指或滑鼠：在 (x, y) 按住 */
const hold = async (t: Awaited<ReturnType<typeof tools>>, x: number, y: number) => {
  if (t.f) await t.f.down(x, y);
  else {
    await t.page.mouse.move(x, y);
    await t.page.mouse.down();
  }
  await t.settle();
};
const free = async (t: Awaited<ReturnType<typeof tools>>, x: number, y: number) => {
  await (t.f ? t.f.up(x, y) : t.page.mouse.up());
  await t.settle();
};

await visit('第一次玩', {}, async (t) => {
  await t.press('play');
  await t.until('playing', 2);
  check('按「闖關」直接進到第 1-1 關，不先看說明頁', (await t.level()) === 'w1-1');
  await t.frames(300, true);
  const first = (w: W) => w.play.guide.press as string;
  check('過了五秒操作提示還在', t.touch ? await t.has(first) : await t.has((w) => w.play.guide.click));
  await t.look('操作提示', 'guide');
  const [x, y] = [t.width / 2, t.height * 0.72];
  if (t.f) {
    await hold(t, x, y);
    await t.frames(60, true);
    check('按住沒拖：告訴玩家往箭頭那邊拖，還沒開槍', (await t.has((w) => w.play.guide.drag)) && (await T0(t)) === 0);
    await t.look('按住沒拖', 'hold');
    await free(t, x, y);
  }
  // 往碎片的反方向開槍
  const [dx, dy] = await t.run(() => {
    const { world: w, toScreen } = (window as W).__trial;
    const p = w.player;
    const g = [...w.shards].sort((a: W, b: W) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    const [a, b] = [toScreen(p.x, p.y), toScreen(g.x, g.y)];
    const far = Math.hypot(a.x - b.x, a.y - b.y);
    return [(a.x - b.x) / far, (a.y - b.y) / far];
  }) as [number, number];
  if (t.f) {
    await hold(t, x, y);
    await t.f.move(x + dx * 50, y + dy * 50);
    await t.settle();
  } else {
    const at = await t.run(() => { const { world: w, toScreen } = (window as W).__trial; return toScreen(w.player.x, w.player.y); }) as { x: number; y: number };
    await hold(t, at.x + dx * 60, at.y + dy * 60);
  }
  let flew = false;
  for (let i = 0; i < 20 && !flew; i++) {
    await t.frames(6, true);
    flew = await t.has((w) => w.play.guide.fly);
  }
  check('照提示做就飛起來了', flew && (await T0(t)) > 0);
  await t.look('飛起來', 'fly');
  await t.frames(150, true);
  await free(t, x + dx * 50, y + dy * 50);
  check('會了之後提示就收掉', !(await t.has((w) => w.play.guide.fly)) && !(await t.has(first)));
  await t.over('win');
  await t.look('過關', 'win');
  await t.press('main');
  await t.until('playing', 2);
  check('「下一關」直接進場', (await t.level()) === 'w1-2');
  await t.frames(20, true);
  const aim = await t.run(() => { const { words, lang: l, worlds: all } = (window as W).__trial; void all; return words[l].table.worlds[0].names[1] as string; });
  check('進場時的標題寫著關卡名', flat((await t.words()).join('')).includes(flat(aim)));
  await t.look('第二關進場', 'next');
  await t.over('win');
  await t.press('pick');
  await t.until('brief', 40);
  check('過關後找得到換船：到下一關的說明頁', (await t.level()) === 'w1-3');
  await t.look('說明頁', 'brief');
  await t.press('back');
  await t.until('map', 40);
});
/** 這一關開過幾槍 */
function T0(t: Awaited<ReturnType<typeof tools>>): Promise<number> {
  return t.T((q) => q.world.course.shots as number);
}

await visit('卡關', { progress: levelsDone(3, { version: 4, bosses: 0, games: 20 }) }, async (t) => {
  // 第 1-4 關是解謎關，沒過也可以先去第 1-5 關
  await t.start('w1-4');
  await t.over('fail');
  check('下一關已經開了：有說，也有按鈕', (await t.has((w) => w.verdict.opened)) && Boolean(await t.find('skip')));
  await t.look('沒過關，可以先玩下一關', 'stuck');
  const at = (await t.find('main'))!;
  await t.press('skip');
  await t.until('playing', 2);
  check('「先玩下一關」直接進到第 1-5 關', (await t.level()) === 'w1-5');
  await t.over('fail');
  check('下一關還沒開：沒有說，也沒有按鈕', !(await t.has((w) => w.verdict.opened)) && !(await t.find('skip')));
  await t.look('沒過關，下一關還沒開', 'locked');
  const same = (await t.find('main'))!;
  check('主按鈕的位置一樣', Math.abs(at.x - same.x) < 1 && Math.abs(at.y - same.y) < 1, [at, same]);
  await t.start('w1-4');
  await t.over('win');
  const won = (await t.find('main'))!;
  check('過關時主按鈕也在同樣的位置', Math.abs(at.x - won.x) < 1 && Math.abs(at.y - won.y) < 1, [at, won]);
});

await visit('打贏頭目', { progress: levelsDone(50, { version: 4, bosses: 9, games: 90, paints: { comet: 'tent' } }), world: '5' }, async (t) => {
  for (const w of worlds) {
    const last = w.levels[w.levels.length - 1]!;
    await t.start(last.id);
    await t.over('win');
    const end = w === worlds[worlds.length - 1];
    check(`第 ${w.no} 世界的頭目：${end ? '最後一個世界不寫去下一個世界' : '主按鈕是去下一個世界'}`, (await t.has((q) => q.verdict.world)) === !end);
    await t.look(`打贏第 ${w.no} 世界`, `boss${w.no}`);
    if (!end) {
      await t.press('main');
      await t.until('map', 120);
      check(`直接到第 ${w.no + 1} 世界的選關頁`, (await t.level()).startsWith(`w${w.no + 1}-`), await t.level());
    }
  }
});

await visit('舊存檔', { progress: levelsDone(50, { version: 4, ship: 'puck', wave: 12, bosses: 9, games: 90, best: { 4: 43210, 5: 54320 }, tops: { '5-comet-3': 54320 }, earned: { a: 98765 }, bought: ['comet-1'], paints: { comet: 'tent', puck: 'tent' } }), world: '5' }, async (t) => {
  const kept = await t.T((q) => JSON.stringify([q.saved.paints, q.saved.bought, q.saved.earned]));
  /** 畫面上有沒有塗裝的圖 */
  const dressed = () => t.run(() => {
    const out: string[] = [];
    const walk = (n: W): void => {
      if (!n.active) return;
      for (const c of n.components) if (c.spriteFrame?.name.endsWith('-tent')) out.push(c.spriteFrame.name);
      n.children.forEach(walk);
    };
    walk((window as W).__trial.field.root.parent);
    return out;
  }) as Promise<string[]>;
  const plain = async (where: string) => check(`${where}：船是原本的樣子，沒有塗裝和金幣的字`, !(await dressed()).length && !/塗裝|涂装|帳篷|帐篷|金幣|金币/.test((await t.words()).join('')), [await dressed()]);
  await plain('首頁');
  check('首頁沒有新塗裝的紅點', !(await t.T((q) => q.shows('news', 'button:ship'))));
  check('首頁只寫一個最高分', /54,320/.test((await t.words()).join()) && !/43,210/.test((await t.words()).join()), await t.words());
  await t.look('首頁', 'old-home');
  await t.press('ship');
  await t.until('ships', 50);
  await t.frames(40, true);
  await plain('換船');
  check('換船頁沒有塗裝的按鈕', !(await t.find('paint-tent')) && !(await t.find('paint-plain')));
  await t.look('換船', 'old-ships');
  await t.press('back');
  await t.until('title', 50);
  await t.press('worlds');
  await t.until('worlds', 50);
  await plain('世界');
  await t.press('world2');
  await t.until('map', 120);
  await plain('選關');
  await t.start('w2-10');
  await plain('關卡裡');
  await t.over('win');
  await plain('打倒夾娃娃機的結算');
  await t.run(() => (window as W).__trial.startEndless());
  await t.until('playing', 30);
  await t.run(() => { const w = (window as W).__trial.world; w.score = 60000; w.offer = null; (window as W).__trial.cheat('fail'); });
  await t.until('results', 100);
  await t.frames(60, true);
  check('破紀錄：特別標出來，最高分是新的', (await t.has((w) => w.endless.record)) && /60,000/.test((await t.words()).join()));
  await t.look('破紀錄', 'record');
  await plain('挑戰結算');
  check('塗裝、買過的升級、金幣的紀錄都還在存檔裡', (await t.T((q) => JSON.stringify([q.saved.paints, q.saved.bought, { a: q.saved.earned.a }]))) === kept, kept);
});
end();
