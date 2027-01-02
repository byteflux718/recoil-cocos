// 強化組合和圖鑑：選卡提示、湊成、效果、結算、貼紙簿、新標記、舊存檔補上、管理員隔離。
// 用法：node scripts/cocos-codex.ts <網頁版或微信、抖音包> <chromium|webkit> <尺寸> <look|album|paste|pairs|play|admin> [hant|hans] [船]
//   look   首頁、圖鑑（全新、收集一半、全部過關的舊存檔）每一頁的排版和截圖，新標記、左右滑、按鈕、轉方向
//   album  全部收集到：每一張都放大看，次數是最大的數字也不能超出去
//   paste  第一次打倒頭目：把大貼紙貼上去、跳過、第二次不再演；圖還沒下載好時照樣看得到結算和圖鑑
//   pairs  六種組合各擺一個場面，看效果有沒有出現、畫面有沒有擋住、提示的排版
//   play   用真的觸控或滑鼠選兩張卡湊成一組，結算寫出來，圖鑑看得到，標記看過就消失，重開還在
//   admin  管理員看得到全部，正常進度一個字都不變（只有測試版）
import { mkdirSync } from 'node:fs';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
/** 哪兩張湊成哪一組。測試自己寫一份：遊戲改了配方，這裡要跟著改才會過 */
const PAIRS = {
  pinball: ['scatter', 'ricochet'],
  chain: ['trail', 'mine'],
  bowling: ['ram', 'hull'],
  cross: ['cannon', 'tail'],
  lure: ['seek', 'brake'],
  moons: ['seek', 'hull'],
} as const;
type PairId = keyof typeof PAIRS;
const PAIR_IDS = Object.keys(PAIRS) as PairId[];
const [, , dir, engine, view, part, lang = 'hant', ship = 'comet'] = process.argv as unknown as string[];
const OUT = process.env.OUT ?? 'artifacts/cocos';
mkdirSync(OUT, { recursive: true });
const name = `${apiOf(dir!) ? `${apiOf(dir!)}-` : ''}${engine}-${view}-${lang}${ship === 'comet' ? '' : `-${ship}`}`;
const { check, end } = judge(`${name} 圖鑑 ${part}`);
/** 0.6.0 存的樣子：過了九關、挑戰到第 4 波，還沒有圖鑑。確定遇過的是四種敵人，兩艘船是過關解鎖的 */
const old = { ...levelsDone(9, { ship, wave: 4, bosses: 0, plays: { comet: 7, puck: 2, flare: 0, hammer: 0 }, kept: ship === 'comet' ? [] : [ship] }), version: 3, best: { 4: 1200 }, earned: {}, bought: [], tops: { '4-comet-0': 1200 } };
const g = await rig({ dir: dir!, engine: engine!, view: view!, lang, store: { gift: '1', ...(part === 'look' || part === 'album' ? {} : { progress: part === 'paste' ? levelsDone(9, { version: 4, bosses: 0, games: 20 }) : old }) }, dpr: Number(process.env.DPR ?? 1), paste: part === 'paste' });
const { page, run, frames, press, until, words, saved, find, problems, site, extra } = g;
const T = <R>(fn: (t: W) => R) => run(new Function(`return (${fn.toString()})(window.__trial)`) as W) as Promise<R>;
const shot = (tag: string) => page.screenshot({ path: `${OUT}/codex-${name}-${tag}.png` });
const look = async (where: string, tag = '') => {
  const bad = (await inspect(page)) as string[];
  check(`${where}：排版`, !bad.length, bad.slice(0, 6));
  if (tag) await shot(tag);
};
const kept = async () => JSON.parse((await saved('progress'))!) as W;
const has = async (w: string) => (await words()).some((q) => q.replaceAll('\n', '').includes(w));
const say = (await run((l) => { const { pair, codex } = (window as W).__trial.words[l].table; return { pair: Object.fromEntries(Object.entries(pair).map(([k, v]: W) => [k, v[0]])), joined: codex.joined(''), news: codex.news('', 0), unknown: codex.unknown, made: codex.made(1), before: '' }; }, lang)) as { pair: Record<PairId, string>; joined: string; news: string; unknown: string; made: string };
/** 貼紙簿五頁各有哪些，頭目是最後一個 */
const PAGES = [
  ['foe-seeker', 'foe-gunner', 'foe-splitter', 'foe-mini', 'pal-cargo', 'foe-boss'],
  ['pal-float', 'pal-cannon', 'pal-wheel', 'pal-bear', 'pal-cat', 'foe-claw'],
  ['foe-moth', 'foe-helm', 'pal-whale', 'pal-jelly', 'pal-clam', 'pal-fry', 'foe-angler'],
  ['foe-blot', 'foe-snip', 'pal-dragon', 'pal-scrawl', 'pal-worm', 'pal-kid', 'foe-eraser'],
  ['foe-tin', 'foe-brass', 'pal-alarm', 'pal-past', 'pal-bird', 'foe-cuckoo'],
];
const ITEMS = { card: ['scatter', 'ricochet', 'tail', 'ram', 'trail', 'mine', 'brake', 'cannon', 'seek', 'hull'], pair: PAIR_IDS, ship: ['comet', 'puck', 'flare', 'hammer'] };
const SIDE = { card: [...ITEMS.card.map((k) => `card-${k}`), ...PAIR_IDS.map((k) => `pair-${k}`)], ship: ITEMS.ship.map((k) => `ship-${k}`) };
const bare = (key: string) => key.slice(key.indexOf('-') + 1);
/** 首頁的圖鑑鈕上有沒有標記；換船鈕也有自己的 */
const marks = () => T((t) => t.shows('news', 'button:codex'));
const open = async () => {
  await press('codex');
  await until('codex', 40);
};
const start = async () => {
  await run(() => (window as W).__trial.startEndless());
  await until('playing', 10);
  await run(() => { (window as W).__trial.world.player.invuln = 1e9; });
};

/** 貼紙簿現在是第幾頁，看紙上的標題 */
const pageNo = async () => Number((await words()).map((w) => /^第 (\d) 世界/.exec(w)?.[1]).find(Boolean) ?? 0);
/** 貼紙簿翻到第 no 頁 */
const leafTo = async (no: number) => {
  for (let i = 0; i < 6; i++) {
    const now = await pageNo();
    if (now === no) return;
    await press(now < no ? 'next' : 'prev', 24);
  }
};
/** 一組：每一張都有一格，而且真的點得到 */
const listed = async (where: string, keys: readonly string[]) => check(`${where}：每一張都有一格`, (await Promise.all(keys.map((k) => find(`item-${bare(k)}`)))).every((q) => q && q.x > 0), keys);
/** 放大看一張再收起來 */
const peek = async (where: string, key: string, tag = '') => {
  await press(`item-${bare(key)}`, 24);
  const bad = (await inspect(page)) as string[];
  const up = await find('shut');
  if (bad.length || !up || tag) check(`${where} 放大 ${key}：看得到、排版`, !bad.length && Boolean(up), bad.slice(0, 6));
  if (tag) await shot(tag);
  await press('shut', 4);
  if (await find('shut')) check(`${where} ${key}：收得起來`, false);
};
/** 每一頁都看。which 是哪幾張要放大，deep 是每一頁放大那一張也要截圖 */
async function pages(tag: string, which: (keys: readonly string[]) => readonly string[]): Promise<void> {
  await press('tab-book', 20);
  for (const [i, keys] of PAGES.entries()) {
    await leafTo(i + 1);
    // 第一次翻到的那一頁要等圖讀好
    await page.waitForTimeout(i ? 60 : 500);
    await frames(24, true);
    await listed(`${tag} 第 ${i + 1} 頁`, keys);
    await look(`${tag} 第 ${i + 1} 頁`, `${tag}-world${i + 1}`);
    for (const k of which(keys)) await peek(tag, k, k === which(keys).at(-1) ? `${tag}-peek${i + 1}` : '');
  }
  for (const tab of ['card', 'ship'] as const) {
    await press(`tab-${tab}`, 20);
    await page.waitForTimeout(60);
    await frames(24, true);
    await listed(`${tag} ${tab}`, SIDE[tab]);
    await look(`${tag} ${tab}`, `${tag}-${tab}`);
    for (const k of which(SIDE[tab])) await peek(tag, k, k === which(SIDE[tab]).at(-1) ? `${tag}-peek-${tab}` : '');
  }
}
/** 在紙上左右滑 */
const slide = async (dx: number, from?: { x: number; y: number }) => {
  const [x, y] = from ? [from.x, from.y] : [g.width * (dx < 0 ? 0.75 : 0.35), g.height * 0.55];
  if (g.f) await g.f.down(x, y);
  else {
    await page.mouse.move(x, y);
    await page.mouse.down();
  }
  await g.settle();
  for (let i = 1; i <= 5; i++) {
    if (g.f) await g.f.move(x + (dx * i) / 5, y);
    else await page.mouse.move(x + (dx * i) / 5, y);
    await g.settle();
    await frames(2, true);
    if (i === 3 && Math.abs(dx) > 80) await shot(`slide${dx < 0 ? '-next' : '-prev'}`);
  }
  if (g.f) await g.f.up(x + dx, y);
  else await page.mouse.up();
  await g.settle();
  await frames(24, true);
};

/** 場上擺幾個敵人，位置是離船多遠 */
const foes = (list: [number, number, string?][], hp = 3) => run(([l, h]) => {
  const w = (window as W).__trial.world;
  Object.assign(w, { enemies: [], warnings: [], enemyShots: [], shards: [], waveT: 3 });
  w.enemies = l.map(([x, y, kind = 'seeker']: W, i: number) => {
    const [a, b] = [w.player.x + x, w.player.y + y];
    return { id: 9000 + i, kind, x: a, y: b, px: a, py: b, vx: 0, vy: 0, r: kind === 'splitter' ? 24 : 17, hp: h, age: 1, angle: Math.atan2(-y, -x), state: 'move', timer: 9, spin: 0, flash: 0, ramCd: 0, burnCd: 0, boss: null };
  });
}, [list, hp]);
/** 船放回中間，停住 */
const park = (x = 0.5, y = 0.5, vx = 0, vy = 0) => run(([x, y, vx, vy]) => {
  const { player: p, w, h } = (window as W).__trial.world;
  Object.assign(p, { x: w * x, y: h * y, px: w * x, py: h * y, vx, vy, aim: 0 });
}, [x, y, vx, vy]);
/** 一格一格走，直到 fn 成立，再多走幾格拍照 */
const seen = async (fn: (w: W) => boolean, more: number, most = 90): Promise<boolean> => {
  for (let i = 0; i < most; i++) {
    await frames(1);
    if (await run(new Function(`return (${fn.toString()})(window.__trial.world)`) as W)) {
      if (more) await frames(more);
      await frames(1, true);
      return true;
    }
  }
  await frames(1, true);
  return false;
};
/** 按住往某個方向開火；電腦是滑鼠 */
const fire = async (dx: number, dy: number): Promise<() => Promise<void>> => {
  // 手指：按哪裡都可以，往哪拖就往哪瞄準
  let [x, y] = [g.width * 0.35, g.height * 0.6];
  if (g.f) {
    await g.f.down(x, y);
    [x, y] = [x + dx * 60, y + dy * 60];
    await g.f.move(x, y);
  } else {
    const at = await run(() => { const t = (window as W).__trial; return t.toScreen(t.world.player.x, t.world.player.y); });
    [x, y] = await g.reach(at, dx, dy);
    await page.mouse.move(x, y);
    await page.mouse.down();
  }
  await g.settle();
  return async () => {
    if (g.f) await g.f.up(x, y);
    else await page.mouse.up();
    await g.settle();
  };
};

const SCENE: Record<PairId, () => Promise<boolean>> = {
  pinball: async () => {
    // 散彈飛不遠，要靠近牆打
    await park(await T((t) => 1 - 120 / t.world.w), 0.5);
    await foes([[-90, -190], [-150, 130], [20, -230]], 40);
    const off = await fire(1, -0.12);
    // 重錘蓄滿後放開才射
    if (ship === 'hammer') {
      await frames(70);
      await off();
    }
    const ok = await seen((w) => w.shots.some((s: W) => s.bounced && s.push === 0), 5, 120);
    if (ship !== 'hammer') await off();
    return ok;
  },
  chain: async () => {
    await park(0.7, 0.4);
    await foes([[-130, 60], [-60, 150], [-190, 190], [-20, 230]], 2);
    await run(() => {
      const w = (window as W).__trial.world;
      const { x, y } = w.player;
      w.flames = Array.from({ length: 22 }, (_, i) => ({ x: x - 200 + i * 9 + Math.sin(i / 3) * 12, y: y + 250 - i * 11, life: 1.5 }));
      w.mines = [{ x: x - 200, y: y + 250, t: 0.05 }];
    });
    return seen((w) => w.pairs.fuse.length > 0 && w.pairs.fuse.length < 5, 1);
  },
  bowling: async () => {
    await park(0.3, 0.5, 520, 0);
    await foes([[70, 4], [150, -14], [160, 34], [215, -44], [220, 60]], 0.5);
    return seen((w) => w.pairs.balls.length > 1, 1, 60);
  },
  cross: async () => {
    await park();
    await foes([[150, 0], [-150, 0], [0, 170], [0, -170]], 9);
    await run(() => { const w = (window as W).__trial.world; Object.assign(w.player, { charge: 1, charging: false, heavyCd: 0 }); });
    if (g.f) {
      const b = await find('heavy');
      const at = b ?? (await run(() => { const { x, y } = (window as W).__trial.layout.heavy; return { x, y }; }));
      await g.f.down(at.x, at.y);
      await g.settle();
      await frames(50);
      await g.f.up(at.x, at.y);
    } else {
      await page.mouse.move(g.width / 2 + 160, g.height / 2);
      await page.mouse.down({ button: 'right' });
      await g.settle();
      await frames(50);
      await page.mouse.up({ button: 'right' });
    }
    await g.settle();
    return seen((w) => w.shots.filter((s: W) => s.side).length === 3, 5, 40);
  },
  lure: async () => {
    await park();
    await foes([]);
    await run(() => {
      const w = (window as W).__trial.world;
      const { x, y } = w.player;
      w.shards = Array.from({ length: 14 }, (_, i) => { const [a, r] = [i * 2.4, 90 + i * 9]; const [q, k] = [x + Math.cos(a) * Math.min(r, 170), y + Math.sin(a) * r]; return { x: q, y: k, px: q, py: k, vx: 0, vy: 0, r: 6, life: 8 }; });
    });
    // 重錘蓄滿後按著才算停火
    const off = ship === 'hammer' ? await fire(0, 1) : async () => {};
    const ok = await seen((w) => w.pairs.lured, 7, 100);
    await off();
    return ok;
  },
  moons: async () => {
    await park();
    await foes([[120, -120, 'gunner']], 9);
    await run(() => {
      const w = (window as W).__trial.world;
      Object.assign(w.pairs, { moons: 2, bits: 0 });
      w.player.invuln = 0;
      const { x, y } = w.player;
      w.enemyShots = [[150, -10], [-190, 30]].map(([a, b]) => ({ x: x + a!, y: y + b!, px: x + a!, py: y + b!, vx: -Math.sign(a!) * 210, vy: 0, r: 7, dead: false, age: 1 }));
    });
    await frames(10);
    await frames(1, true);
    await shot('moons-ready');
    const ok = await seen((w) => w.pairs.moons === 1, 3, 60);
    await run(() => { (window as W).__trial.world.player.invuln = 1e9; });
    return ok;
  },
};

try {
  await frames(40, true);
  if (part === 'look') {
    // 全新的玩家：只有第一艘船
    await look('全新的首頁', 'home-new');
    check('全新的玩家：圖鑑沒有新標記', !(await marks()));
    await open();
    await pages('new', (keys) => [keys[0]!, keys.at(-1)!]);
    // 收集一半，有的還沒看過
    const some = { codex: ['foe-seeker', 'foe-gunner', 'foe-boss', 'pal-cargo', 'pal-float', 'pal-bear', 'foe-blot', 'foe-snip', 'pal-dragon', 'pal-scrawl', 'pal-kid', 'card-scatter', 'card-ricochet', 'card-hull', 'card-seek', 'pair-pinball', 'pair-moons'], viewed: ['foe-seeker', 'card-scatter', 'pair-moons'], counts: { 'a-foe-seeker': 1234, 'b-foe-seeker': 100, 'a-card-scatter': 12, 'a-pair-pinball': 3, 'a-foe-boss': 2, 'a-pal-kid': 4 } };
    await press('back');
    await until('title', 40);
    await run((o) => Object.assign((window as W).__trial.using, o), some);
    await run(() => (window as W).__trial.home());
    await until('title', 40);
    check('有新東西：首頁的圖鑑鈕有標記', await marks());
    await look('有標記的首頁', 'home-mark');
    await open();
    check('打開就翻到有新貼紙的那一頁', (await pageNo()) === 1 && (await T((t) => t.shows('news', 'button:item-gunner'))) && !(await T((t) => t.shows('news', 'button:item-seeker'))));
    await pages('some', () => []);
    // 左右滑、箭頭、在貼紙上開始滑
    await press('tab-book', 20);
    await leafTo(2);
    await slide(-150);
    check('往左滑：下一頁', (await pageNo()) === 3);
    await slide(150);
    check('往右滑：上一頁', (await pageNo()) === 2);
    await slide(-26);
    check('只滑一點點：留在同一頁', (await pageNo()) === 2);
    const on = (await find('item-float'))!;
    await slide(-130, on);
    check('從貼紙上開始滑：翻頁，不會打開那一張', (await pageNo()) === 3 && !(await find('shut')));
    await leafTo(1);
    await slide(160);
    check('第一頁再往前：彈回來', (await pageNo()) === 1 && !(await find('prev')));
    await leafTo(5);
    check('最後一頁沒有下一頁', !(await find('next')));
    if (!g.touch) {
      await page.keyboard.press('ArrowLeft');
      await g.settle();
      await frames(24, true);
      check('鍵盤的左鍵翻頁', (await pageNo()) === 4);
    }
    // 小遊戲沒有鍵盤；轉方向由 cocos-leftover.ts turn 測
    const web = !apiOf(dir!);
    await leafTo(4);
    await press('item-dragon', 20);
    if (web) await page.keyboard.press('Escape');
    else await press('shut');
    await g.settle();
    await frames(6, true);
    check('返回鍵先收起放大的那一張', (await T((t) => t.phase)) === 'codex' && !(await find('shut')));
    if (g.touch && web) {
      await press('item-dragon', 20);
      await page.setViewportSize({ width: g.height, height: g.width });
      // 引擎在轉方向半秒後還會再通知一次大小，那時會重畫
      await page.waitForTimeout(900);
      await g.settle();
      await frames(30, true);
      check('轉方向：還在同一頁、同一張', (await pageNo()) === 4 && Boolean(await find('shut')));
      await look('轉方向', 'turned-peek');
      await press('shut', 10);
      await look('轉方向，收起來之後', 'turned');
      await page.setViewportSize({ width: g.width, height: g.height });
      await page.waitForTimeout(900);
      await g.settle();
      await frames(30, true);
    }
    await press('back');
    await until('title', 40);
    check('三頁都看過，標記就消失', !(await marks()));
  } else if (part === 'album') {
    await run((codex) => {
      const p = (window as W).__trial.using;
      p.codex = codex;
      p.viewed = [...codex];
      p.kept = ['comet', 'puck', 'flare', 'hammer'];
      p.plays = { comet: 9007199254740991, puck: 88, flare: 5, hammer: 0 };
      p.counts = Object.fromEntries(codex.map((k: string, i: number) => [`a-${k}`, i % 3 ? i * 3700 : 9007199254740991]));
    }, [...PAGES.flat(), ...SIDE.card]);
    await open();
    await pages('all', (keys) => keys);
    check('全部收集到：沒有問號', !(await has(say.unknown)));
  } else if (part === 'paste') {
    /** 進頭目關，把牠打到剩一點點，再真的開槍打倒 */
    const beat = async () => {
      await run(() => (window as W).__trial.startLevel('w1-10'));
      await until('playing', 90);
      await frames(200);
      for (let i = 0; i < 40 && !(await T((t) => Boolean(t.world.boss))); i++) await frames(10);
      await run(() => { const { world: w } = (window as W).__trial; w.player.invuln = 1e9; w.boss.hp = Math.min(w.boss.hp, 1); });
      for (let i = 0; i < 30 && !(await T((t) => !t.world.boss || t.world.boss.hp <= 0)); i++) {
        const [dx, dy] = (await run(() => {
          const { world: w, toScreen } = (window as W).__trial;
          const e = w.boss;
          const d = Math.hypot(e.x - w.player.x, e.y - w.player.y) || 1;
          if (d > 260) Object.assign(w.player, { x: e.x - 220, y: e.y, px: e.x - 220, py: e.y, vx: 0, vy: 0 });
          const [a, b] = [toScreen(w.player.x, w.player.y), toScreen(e.x, e.y)];
          const q = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          return [(b.x - a.x) / q, (b.y - a.y) / q];
        })) as [number, number];
        const off = await fire(dx, dy);
        await frames(14);
        await off();
      }
    };
    // 真人打一場頭目至少幾十秒，貼紙早就讀好了；這裡幾秒就打完，所以先等分包
    for (let i = 0; i < 60 && !(await T((t) => t.more.ready)); i++) {
      await page.waitForTimeout(250);
      await frames(1, true);
    }
    const pasting = () => T((t) => t.shows('big', 'paste') || t.shows('paste'));
    await beat();
    await until('verdict', 1);
    check('第一次打倒頭目：先演貼貼紙', await pasting());
    for (const n of [6, 10, 8, 8, 6, 14]) {
      await frames(n, true);
      await shot(`paste-${String(n).padStart(2, '0')}-${await T((t) => Math.round(t.phaseT * 100))}`);
    }
    const bad = (await inspect(page)) as string[];
    check('貼貼紙：排版', !bad.length, bad.slice(0, 6));
    await frames(70, true);
    check('演完換成結算', !(await pasting()) && Boolean(await find('main')));
    await look('打倒頭目的結算', 'paste-verdict');
    check('結算說有新貼紙', await has(say.news), await words());
    await run(() => (window as W).__trial.home());
    await until('title', 40);
    await open();
    check('圖鑑打開就是那一頁，大貼紙在上面', (await pageNo()) === 1 && (await T((t) => t.shows('news', 'button:item-boss'))));
    await look('貼好的那一頁', 'paste-book');
    await press('back');
    await until('title', 40);
    await beat();
    await until('verdict', 20);
    check('第二次打倒：直接出結算', !(await pasting()) && Boolean(await find('main')));
    // 沒有紀錄時再打一次，點一下就跳過
    await run(() => { const p = (window as W).__trial.using; p.bosses = 0; delete p.levels['w1-10']; p.codex = p.codex.filter((k: string) => k !== 'foe-boss'); });
    await beat();
    await until('verdict', 12);
    check('再演一次', await pasting());
    await g.tap(g.width / 2, g.height / 2);
    await frames(4, true);
    check('點一下馬上收掉', !(await pasting()));
    await frames(40, true);
    check('點一下就跳過', !(await pasting()) && Boolean(await find('main')));
  } else if (part === 'pairs') {
    for (const id of PAIR_IDS) {
      await start();
      await frames(30);
      const [a, b] = PAIRS[id];
      await run((u) => (window as W).__trial.take([u]), a);
      await run((l) => (window as W).__trial.offer(l), [b, 'tail', 'brake'].filter((v, i, l) => l.indexOf(v) === i && v !== a).slice(0, 3).concat(['ram', 'mine']).slice(0, 3));
      await until('picking', 50);
      check(`${id}：沒湊成過，只說「？？？」`, (await words()).some((w) => w.includes(say.unknown)) && !(await has(say.pair[id])));
      await look(`${id} 選卡提示`, `${id}-pick`);
      await press('card1', 24);
      check(`${id}：湊成時說出名稱`, (await has(say.pair[id])) && (await T((t) => t.phase)) === 'playing', await words());
      await look(`${id} 湊成`, `${id}-made`);
      check(`${id}：名稱沒有蓋住船`, await run((name) => {
        const t = (window as W).__trial;
        const q = t.toScreen(t.world.player.x, t.world.player.y);
        const r = 24 * t.layout.scale;
        return !t.boxes().some((b: W) => b.text === name && b.x < q.x + r && b.x + b.w > q.x - r && b.y < q.y + r && b.y + b.h > q.y - r);
      }, say.pair[id]));
      check(`${id}：上面的圖示連在一起`, g.touch && view === '367x646' ? true : await T((t) => t.shows('link')));
      await frames(120);
      const ok = await SCENE[id]();
      check(`${id}：效果有出現`, ok);
      await look(`${id} 效果`, `${id}-use`);
      await frames(100);
      const left = await extra(60);
      check(`${id}：之後沒有留下多的東西`, !left.length, left);
    }
    // 全部一起，暫停頁和結算頁
    await start();
    // 一局裡不會同一刻湊成好幾組，所以分開拿
    for (const id of ITEMS.card) {
      await run((l) => (window as W).__trial.take([l]), id);
      await frames(3);
    }
    await frames(120, true);
    await look('六組都湊成', 'all-play');
    await press('pause', 40);
    await look('六組都湊成的暫停頁', 'all-paused');
    await press('resume', 10);
    await run(() => { const w = (window as W).__trial.world; w.player.invuln = 0; w.offer = null; w.growth.pending = 0; (window as W).__trial.cheat('fail'); });
    await until('results', 100);
    check('結算列出這局湊成的六組', (await words()).some((w) => PAIR_IDS.every((k) => w.replaceAll('\n', '').includes(say.pair[k]))));
    await look('六組的結算', 'all-results');
  } else if (part === 'play') {
    // 裝置上的檔案等下一次存檔才會換成新格式，這裡看讀進來的
    const p = await T((t) => ({ codex: t.saved.codex, best: t.saved.best }));
    check('舊存檔補上確定遇過的敵人，而且不標新', ['seeker', 'gunner', 'splitter', 'mini'].every((k) => p.codex.includes(`foe-${k}`)) && !p.codex.some((k: string) => /boss|claw|angler|eraser|cuckoo|card|pair/.test(k)) && !(await marks()), p.codex);
    check('舊的最高分還在', (await words()).some((w) => /1,200/.test(w)) && p.best[4] === 1200);
    await look('首頁', 'home-old');
    // 真的按「挑戰模式」、真的點卡片
    await press('endless');
    await until('playing', 10);
    await run(() => { (window as W).__trial.world.player.invuln = 1e9; });
    const pick = async (list: string[], want: string) => {
      await run((l) => (window as W).__trial.offer(l), list);
      await until('picking', 50);
      await look(`選 ${want}`, `play-${want}`);
      await press(`card${list.indexOf(want) + 1}`, 30);
    };
    await pick(['mine', 'trail', 'ram'], 'trail');
    check('只有一張時還沒湊成', !(await T((t) => t.world.pairs.on.length)));
    await pick(['scatter', 'mine', 'ram'], 'mine');
    check('點兩張卡就湊成「連環炮」', (await T((t) => t.world.pairs.on.join())) === 'chain' && (await has(say.pair.chain)));
    // 開火飛一段，留下尾焰，再放重擊丟下地雷
    let boom = false;
    for (let i = 0; i < 12 && !boom; i++) {
      await park();
      const off = await fire(Math.cos(i), Math.sin(i));
      await frames(40);
      await off();
      if (g.f) {
        const at = await run(() => { const { x, y } = (window as W).__trial.layout.heavy; return { x, y }; });
        await g.f.down(at.x, at.y);
        await g.settle();
        await frames(45);
        await g.f.up(at.x, at.y);
      } else {
        await page.mouse.down({ button: 'right' });
        await g.settle();
        await frames(45);
        await page.mouse.up({ button: 'right' });
      }
      await g.settle();
      // 放完重擊繼續飛，後面才有尾焰
      const on = await fire(Math.cos(i + 1.5), Math.sin(i + 1.5));
      boom = await seen((w) => w.pairs.fuse.length > 0, 4, 100);
      await on();
      if (await T((t) => t.phase === 'picking')) {
        await frames(50, true);
        await press('card1', 20);
      }
    }
    check('真的操作讓整條尾焰炸起來', boom);
    await shot('play-boom');
    check('局中沒有寫進度，也沒有跳出圖鑑', !(await kept()).codex?.includes('pair-chain') && (await T((t) => t.phase)) === 'playing');
    await run(() => { const w = (window as W).__trial.world; w.offer = null; w.growth.pending = 0; w.player.invuln = 0; (window as W).__trial.cheat('fail'); });
    await until('results', 100);
    check('結算有湊成的組合和圖鑑新增', (await has(say.joined + say.pair.chain)) && (await has(say.news)), await words());
    await look('結算', 'play-results');
    const n = await kept();
    const count = (k: string) => Object.entries(n.counts as Record<string, number>).filter(([q]) => q.endsWith(`-${k}`)).reduce((s, [, v]) => s + v, 0);
    check('次數寫進存檔', n.codex.includes('pair-chain') && count('pair-chain') === 1 && count('card-trail') >= 1 && count('card-mine') >= 1, n.counts);
    check('以前規則的最高分留著', n.best[4] === 1200);
    await run(() => (window as W).__trial.home());
    await until('title', 40);
    check('首頁的圖鑑鈕有標記', await marks());
    await open();
    await press('tab-card', 12);
    await press('item-chain', 20);
    check('圖鑑看得到「連環炮」和次數', (await has(say.pair.chain)) && (await has(say.made)));
    await look('圖鑑的組合', 'play-codex');
    await press('shut', 4);
    for (const k of ['book', 'ship']) await press(`tab-${k}`, 12);
    await press('back');
    await until('title', 40);
    check('看過就沒有標記', !(await marks()));
    const text = await saved('progress');
    await g.reload();
    await frames(30, true);
    check('重開之後收集和「看過」都還在，次數沒有多算', !(await marks()) && (await saved('progress')) === text && (await kept()).codex.includes('pair-chain'));
  } else {
    const before = await saved('progress');
    await press('settings', 40);
    await press('set-more', 40);
    await press('back');
    await until('title', 60);
    await open();
    await press('tab-book', 20);
    for (let no = 1; no <= 5; no++) {
      await leafTo(no);
      check(`管理員看得到全部：第 ${no} 頁`, !(await has(say.unknown)));
      await look(`管理員 第 ${no} 頁`, `admin-world${no}`);
    }
    for (const tab of ['card', 'ship']) {
      await press(`tab-${tab}`, 10);
      check(`管理員看得到全部：${tab}`, !(await has(say.unknown)));
      await look(`管理員 ${tab}`, `admin-${tab}`);
    }
    await press('back');
    await until('title', 40);
    await start();
    await run(() => (window as W).__trial.take(['trail', 'mine', 'seek', 'hull']));
    await frames(200);
    await run(() => { const w = (window as W).__trial.world; w.offer = null; w.growth.pending = 0; w.player.invuln = 0; (window as W).__trial.cheat('fail'); });
    await until('results', 100);
    await look('管理員的結算', 'admin-results');
    check('正常進度一個字都沒變', (await saved('progress')) === before);
    await run(() => (window as W).__trial.home());
    await until('title', 40);
    await press('settings', 40);
    await press('set-more', 40);
    await press('back');
    await until('title', 60);
    await open();
    await press('tab-card', 10);
    check('關掉管理員：組合又是沒收集到的樣子，也沒有寫進去', (await has(say.unknown)) && !(await kept()).codex?.some((k: string) => k.startsWith('pair')));
  }
  check('沒有錯誤、警告、對外請求、找不到的檔案', !problems.length && !site.missing.length, [...problems.slice(0, 4), ...site.missing]);
} catch (e) {
  check('跑完', false, String(e).slice(0, 500));
  await shot('error').catch(() => {});
} finally {
  await g.close();
}
end();
