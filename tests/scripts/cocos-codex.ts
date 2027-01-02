// 強化組合和圖鑑：選卡提示、湊成、效果、結算、圖鑑四頁、新標記、舊存檔補上、管理員隔離。
// 用法：node scripts/cocos-codex.ts <網頁版或微信、抖音包> <chromium|webkit> <尺寸> <look|pairs|play|admin> [hant|hans] [船]
//   look   首頁、圖鑑四頁（全新、收集一半、全部）的排版和截圖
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
const g = await rig({ dir: dir!, engine: engine!, view: view!, lang, store: { gift: '1', ...(part === 'look' ? {} : { progress: old }) }, dpr: Number(process.env.DPR ?? 1) });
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
const KINDS = ['foe', 'card', 'pair', 'ship'] as const;
const ITEMS = { foe: ['seeker', 'gunner', 'splitter', 'mini', 'moth', 'helm', 'blot', 'snip', 'tin', 'brass', 'boss', 'claw', 'angler', 'eraser', 'cuckoo'], card: ['scatter', 'ricochet', 'tail', 'ram', 'trail', 'mine', 'brake', 'cannon', 'seek', 'hull'], pair: PAIR_IDS, ship: ['comet', 'puck', 'flare', 'hammer'] };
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

/** 翻過四頁，每一頁的每一格都點一下 */
async function pages(tag: string, all: boolean): Promise<void> {
  for (const kind of KINDS) {
    await press(`tab-${kind}`, 12);
    check(`${tag} ${kind}：每一項都有一格`, (await Promise.all(ITEMS[kind].map((id) => find(`item-${id}`)))).every(Boolean));
    await look(`${tag} ${kind}`, `${tag}-${kind}`);
    for (const id of all ? ITEMS[kind] : ITEMS[kind].slice(-1)) {
      await press(`item-${id}`, 3);
      const bad = (await inspect(page)) as string[];
      if (bad.length) check(`${tag} ${kind} ${id}：排版`, false, bad.slice(0, 6));
    }
    if (all) await shot(`${tag}-${kind}-last`);
  }
}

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
    await pages('new', false);
    // 收集一半，有的還沒看過
    const some = { codex: ['foe-seeker', 'foe-gunner', 'foe-boss', 'card-scatter', 'card-ricochet', 'card-hull', 'card-seek', 'pair-pinball', 'pair-moons'], viewed: ['foe-seeker', 'card-scatter', 'pair-moons'], counts: { 'a-foe-seeker': 1234, 'b-foe-seeker': 100, 'a-card-scatter': 12, 'a-pair-pinball': 3, 'a-foe-boss': 2 } };
    await press('back');
    await until('title', 40);
    await run((o) => Object.assign((window as W).__trial.using, o), some);
    await run(() => (window as W).__trial.home());
    await until('title', 40);
    check('有新東西：首頁的圖鑑鈕有標記', await marks());
    await look('有標記的首頁', 'home-mark');
    await open();
    await pages('some', false);
    await press('back');
    await until('title', 40);
    check('四類都看過，標記就消失', !(await marks()));
    // 全部收集到
    await run(([items, kinds]) => {
      const p = (window as W).__trial.using;
      p.codex = kinds.slice(0, 3).flatMap((k: string) => items[k].map((id: string) => `${k}-${id}`));
      p.viewed = [];
      p.kept = items.ship;
      p.plays = { comet: 1234, puck: 88, flare: 5, hammer: 0 };
      p.counts = Object.fromEntries(p.codex.map((k: string, i: number) => [`a-${k}`, i % 3 ? i * 37 : 123456]));
    }, [ITEMS, KINDS]);
    await open();
    await pages('all', true);
    if (g.touch) {
      await page.setViewportSize({ width: g.height, height: g.width });
      // 瀏覽器晚一點才會通知大小變了
      await page.waitForTimeout(300);
      await g.settle();
      await frames(30, true);
      await look('轉方向', 'turned');
    }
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
    await press('tab-pair', 12);
    await press('item-chain', 8);
    check('圖鑑看得到「連環炮」和次數', (await has(say.pair.chain)) && (await has(say.made)));
    await look('圖鑑的組合', 'play-codex');
    for (const k of ['card', 'foe', 'ship']) await press(`tab-${k}`, 12);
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
    for (const kind of KINDS) {
      await press(`tab-${kind}`, 10);
      check(`管理員看得到全部：${kind}`, !(await has(say.unknown)));
      await look(`管理員 ${kind}`, `admin-${kind}`);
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
    await press('tab-pair', 10);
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
