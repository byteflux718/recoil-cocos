// 首頁、世界列表、世界頁三層：從資料產生、鎖著的世界、還沒做好的關卡、捲動和點擊不誤觸、返回、新世界只提醒一次、管理員。
// 用法：node scripts/cocos-worlds.ts <網頁版或小遊戲包> <chromium|webkit> <尺寸> [hant|hans]
import { mkdirSync } from 'node:fs';
import { factsOf, type WorldFact } from './cocos-facts.ts';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
const [, , dir, engine, view, lang = 'hant'] = process.argv as unknown as [string, string, string, string, string, string?];
const OUT = 'artifacts/cocos';
mkdirSync(OUT, { recursive: true });
const mini = apiOf(dir);
const name = `${mini ?? 'web'}-${engine}-${view}-${lang}`;
const { check, end } = judge(`世界 ${name}`);
const { worlds, levels } = await factsOf(dir);
const [first, second] = worlds as [WorldFact, WorldFact];
type G = Awaited<ReturnType<typeof rig>>;

async function visit(title: string, store: Record<string, unknown>, go: (g: G, t: ReturnType<typeof tools>) => Promise<void>): Promise<void> {
  const g = await rig({ dir, engine, view, lang, store });
  try {
    await g.frames(60, true);
    await go(g, tools(g, title));
    check(`${title}：沒有錯誤`, !g.problems.length && !g.site.missing.length, [...g.problems.slice(0, 4), ...g.site.missing]);
  } catch (e) {
    check(`${title}：跑完`, false, String(e).slice(0, 400));
    await g.page.screenshot({ path: `${OUT}/worlds-${name}-error.png` }).catch(() => {});
  } finally {
    await g.close();
  }
}
/** 畫面上要有的字，直接問遊戲的語言表 */
const LINES = {
  title: (w: W) => w.list.title, locked: (w: W) => w.list.locked, fresh: (w: W) => w.list.fresh, going: (w: W) => w.list.going, done: (w: W) => w.list.done, waiting: (w: W) => w.list.waiting,
  opened: (w: W) => w.map.opened(2, w.worlds[1].name), opened3: (w: W) => w.map.opened(3, w.worlds[2].name), opened4: (w: W) => w.map.opened(4, w.worlds[3].name), opened5: (w: W) => w.map.opened(5, w.worlds[4].name), later: (w: W) => w.map.later, unlock: (w: W) => w.map.unlock(1), all: (w: W) => w.home.all,
};
function tools(g: G, title: string) {
  const { run, press, until, frames, page, words } = g;
  const T = <R>(f: (t: W) => R): Promise<R> => run(`(${f.toString()})(window.__trial)` as never) as Promise<R>;
  const say = (k: keyof typeof LINES) => run(`(${LINES[k].toString()})(window.__trial.words[window.__trial.lang].table)` as never) as Promise<string>;
  const flat = (s: string): string => s.replace(/\s/g, '');
  const phase = () => T((q) => q.phase) as Promise<string>;
  const boxes = () => T((q) => q.boxes()) as Promise<{ name: string; text: string; x: number; y: number; w: number; h: number; layer: string }[]>;
  const buttons = async () => (await boxes()).filter((b) => b.name === 'button').map((b) => b.text);
  return {
    T, say, phase, boxes, buttons, press, until, frames, words,
    level: () => T((q) => q.level) as Promise<string>,
    has: async (s: string) => flat((await words()).join('')).includes(flat(s)),
    toast: async (k: keyof typeof LINES) => flat((await boxes()).filter((b) => b.layer === 'toast').map((b) => b.text).join('')).includes(flat(await say(k))),
    /** 這張卡片裡寫了什麼 */
    card: async (id: string) => {
      const all = await boxes();
      const b = all.find((q) => q.text === id)!;
      return all.filter((q) => q.name === 'text' && q.x > b.x && q.x + q.w < b.x + b.w && q.y > b.y - 1 && q.y + q.h < b.y + b.h + 1).map((q) => q.text.replaceAll('\n', '')).join(' ');
    },
    /** 這張卡片寫著打到哪裡。窄的卡片放不下兩塊牌子，進行中和已完成只寫星星 */
    state: async (id: string, text: string, k: 'going' | 'done' | 'waiting') => text.includes(await say(k)) || (await boxes()).find((q) => q.text === id)!.w < 150,
    /** 「第 2 世界開放了」浮在上面時，不能蓋到任何關卡、編號、按鈕，也不能超出畫面 */
    aside: async (where: string) => {
      const all = await boxes();
      const note = all.filter((b) => b.layer === 'toast');
      const hit = (a: W, b: W) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
      const under = all.filter((b) => b.layer !== 'toast' && b.name === 'button' && note.some((n) => hit(n, b)));
      const inside = note.every((n) => n.x >= 0 && n.y >= 0 && n.x + n.w <= g.width && n.y + n.h <= g.height);
      check(`${title}，${where}：提示不蓋到關卡和按鈕，也沒有超出畫面`, note.length > 0 && inside && !under.length, { note, under: under.map((b) => b.text) });
    },
    /** 世界頁：十關一頁看得完、都好按、彼此不重疊；鎖著的和準備中的只有圖示 */
    path: async (where: string) => {
      const all = await boxes();
      const nodes = all.filter((b) => b.name === 'button' && /^(level|soon)\d+$/.test(b.text));
      const small = nodes.filter((b) => b.w < 44 || b.h < 44).map((b) => [b.text, b.w, b.h]);
      const out = nodes.filter((b) => b.x < 0 || b.y < 0 || b.x + b.w > g.width || b.y + b.h > g.height).map((b) => b.text);
      // 圓鈕的中心不能被別關蓋到
      const mixed = nodes.flatMap((a) => nodes.filter((b) => b !== a && Math.abs(a.x + a.w / 2 - b.x - b.w / 2) < 22 && Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < 22).map((b) => `${a.text}/${b.text}`));
      const wordy = nodes.filter((b) => b.text.startsWith('soon') && all.some((q) => q.name === 'text' && /[\u4e00-\u9fff]/.test(q.text) && q.x > b.x && q.x + q.w < b.x + b.w && q.y > b.y && q.y + q.h < b.y + b.h)).map((b) => b.text);
      check(`${title}，${where}：關卡一頁看得完、好按、分得開`, nodes.length === 10 && !small.length && !out.length && !mixed.length && !wordy.length, { small, out, mixed, wordy });
    },
    look: async (where: string, tag = '') => {
      const bad = (await inspect(page)) as string[];
      check(`${title}，${where}：排版`, !bad.length, bad.slice(0, 6));
      if (tag) await page.screenshot({ path: `${OUT}/worlds-${name}-${tag}.png` });
    },
    /** 走到某一頁 */
    to: async (id: string, p: string, more = 60) => {
      await press(id);
      await until(p, more);
    },
    /** 從左邊邊緣往右滑，中途被系統拿走：小遊戲的側滑返回就是這樣 */
    swipe: async (id: string) => {
      const y = (await g.find(id))!.y;
      const { width } = g;
      if (g.f) {
        await g.f.down(2, y);
        for (let k = 1; k <= 6; k++) {
          await g.f.move(2 + (width * 0.5 * k) / 6, y);
          await frames(1);
        }
        await g.f.cancel(2 + width * 0.5, y);
        await g.settle();
      }
      await frames(20, true);
    },
    /** 切到背景再回來 */
    away: async () => {
      for (const h of [true, false]) {
        await run((h) => {
          const w = window as W;
          if (w.__mini) return w.__mini.fire(h ? 'onHide' : 'onShow');
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
          document.dispatchEvent(new Event('visibilitychange'));
        }, h);
        await frames(20);
      }
    },
    /** 在畫面中間拖一段 */
    drag: async (dx: number, dy: number) => {
      const [x, y] = [g.width / 2 - dx / 2, g.height * 0.55 - dy / 2];
      const steps = 8;
      if (g.f) await g.f.down(x, y);
      else {
        await page.mouse.move(x, y);
        await page.mouse.down();
      }
      for (let k = 1; k <= steps; k++) {
        const at = [x + (dx * k) / steps, y + (dy * k) / steps] as const;
        await (g.f ? g.f.move(...at) : page.mouse.move(...at));
        await frames(1);
      }
      await (g.f ? g.f.up(x + dx, y + dy) : page.mouse.up());
      await g.settle();
      await frames(100, true);
    },
  };
}
/** 每個世界拿到幾顆星，照畫面的寫法 */
const stars = (n: number, c: WorldFact): string => `★ ${n}/${c.levels.length * 3}`;
const all = levels.length;

// ---------- 新玩家：0 顆星 ----------
await visit('新玩家', {}, async (g, t) => {
  await t.look('首頁', '0-home');
  check('主按鈕寫著第一關', await t.has('1-1'));
  await t.to('play', 'playing');
  check('「闖關」直接進到第 1 關', (await t.level()) === 'w1-1');
  await t.T((q) => q.home());
  await t.until('title', 60);
  await t.to('worlds', 'worlds');
  await t.look('世界列表', '0-list');
  check('列表的張數和資料一樣，後面的世界鎖著', (await t.buttons()).filter((b) => b.startsWith('world')).join() === 'world1,world2-locked,world3-locked,world4-locked,world5-locked');
  const [one, two] = [await t.card('world1'), await t.card('world2-locked')];
  check('第一世界寫著進行中和星星', (await t.state('world1', one, 'going')) && one.includes(stars(0, first)), one);
  check('第二世界寫著還沒開放和開放條件，不寫星星', two.includes(await t.say('locked')) && two.replace(/\s/g, '').includes((await t.say('unlock')).replace(/\s/g, '')) && !two.includes('★'), two);
  await t.press('world2-locked');
  await t.frames(30, true);
  check('點鎖著的世界：留在列表，說出開放條件', (await t.phase()) === 'worlds' && (await t.toast('unlock')));
  await g.run(() => (window as W).__trial.startLevel('w2-1'));
  await t.frames(30);
  check('直接叫也進不去', (await t.phase()) === 'worlds');
  await t.frames(200);
  await t.to('world1', 'map');
  await t.look('世界頁', '0-map');
  await t.path('世界頁');
  check('世界頁有十關，第 1 關是目前要玩的', (await t.buttons()).filter((b) => b.startsWith('level')).length === first.levels.length && (await t.level()) === 'w1-1');
  await t.press('level2');
  await t.frames(20, true);
  check('第 2 關還鎖著', (await t.phase()) === 'map');
  await t.to('level1', 'brief');
  await t.to('back', 'map');
  await t.to('back', 'worlds');
  await t.to('back', 'title');
  check('說明 → 世界頁 → 列表 → 首頁，一層一層回去', true);
});

// ---------- 打到一半，頭目還沒打倒 ----------
await visit('打到一半', { progress: levelsDone(9, { version: 4, bosses: 0 }) }, async (g, t) => {
  await t.look('首頁', 'half-home');
  check('主按鈕寫著第 10 關', await t.has('1-10'));
  await t.to('worlds', 'worlds');
  const one = await t.card('world1');
  check('第一世界的星星數和進行中', one.includes(stars(9, first)) && (await t.state('world1', one, 'going')), one);
  // 側滑、切到背景、實體返回鍵
  await t.swipe('world1');
  check('從邊緣滑進來不會誤開世界', (await t.phase()) === 'worlds');
  await t.away();
  check('切到背景再回來，還在列表，照樣能用', (await t.phase()) === 'worlds');
  await t.to('world1', 'map');
  await t.look('世界頁', 'half-map');
  await t.swipe('level5');
  await t.away();
  check('世界頁：側滑和切到背景都留在原地', (await t.phase()) === 'map');
  if (!mini) {
    const back = async (p: string) => {
      await g.page.keyboard.press('Escape');
      await g.settle();
      await t.until(p, 40);
    };
    await t.to('level10', 'brief');
    await back('map');
    await back('worlds');
    await back('title');
    check('返回鍵也是一層一層回去', true);
    await t.to('worlds', 'worlds');
    await t.to('world1', 'map');
  }
  await t.to('level10', 'brief');
  await t.press('go');
  await t.until('playing', 4);
  await t.T((q) => q.cheat('win'));
  await t.until('verdict', 140);
  await t.look('打倒頭目的結算', 'boss-win');
  await t.to('main', 'map', 70);
  check('打倒頭目按主按鈕，直接到第二世界，說它開了', (await t.level()) === 'w2-1' && (await t.toast('opened')));
  await t.aside('剛打倒頭目');
  await t.look('剛打倒頭目', 'opened');
  await t.frames(300);
  await t.to('back', 'worlds');
  const [a, b] = [await t.card('world1'), await t.card('world2')];
  check('列表：第一世界已完成，第二世界看過了，寫進行中', (await t.state('world1', a, 'done')) && (await t.state('world2', b, 'going')), [a, b]);
});

// ---------- 0.8.0 的舊存檔，已經打倒第一世界的頭目 ----------
const old = { ...levelsDone(10, { version: 4, wave: 9, bosses: 2, earned: { a: 37 }, bought: ['comet-1'], games: 40 }), kept: ['puck'] };
await visit('舊存檔', { progress: old }, async (g, t) => {
  const before = await t.T((q) => ({ levels: JSON.stringify(q.saved.levels), bought: q.saved.bought.join() }));
  check('主按鈕接到第二世界第一關', await t.has('2-1'));
  await t.to('worlds', 'worlds');
  await t.to('world2', 'map', 70);
  if (await t.toast('opened')) await t.aside('第二世界剛開');
  const b = await t.buttons();
  check('第二世界：做好的都看得到，沒做好的寫準備中', b.filter((q) => q.startsWith('level')).length === second.levels.length && b.filter((q) => q.startsWith('soon')).length === second.total - second.levels.length);
  await t.frames(300, true);
  await t.look('第二世界', 'map2');
  await t.path('第二世界');
  await t.press('level2');
  await t.frames(20, true);
  check('第 2-2 關還鎖著', (await t.phase()) === 'map');
  await t.to('level1', 'brief');
  await t.press('go');
  await t.until('playing', 4);
  check('進得去，背景是遊樂園，放自己的音樂', await t.T((q) => q.level === 'w2-1' && q.scene === 'park' && q.sound.song === 'park'));
  await t.T((q) => q.cheat('win'));
  await t.until('verdict', 140);
  await t.look('第 2-1 關過關');
  await t.to('pick', 'brief');
  check('過關後按「換船」，到第 2-2 關的說明', (await t.level()) === 'w2-2');
  await t.to('back', 'map');
  check('過關之後的說明，返回是世界頁', (await t.level()) === 'w2-2');
  const after = await t.T((q) => ({ levels: q.saved.levels, bought: q.saved.bought.join() }));
  check('第一世界的星星和時間、買過的升級都沒動', JSON.stringify(Object.fromEntries(Object.entries(after.levels).filter(([k]) => k.startsWith('w1-')))) === before.levels && after.bought === before.bought);
  await g.reload();
  await t.frames(60);
  check('重開之後主按鈕是第 2-2 關', await t.has('2-2'));
  await t.to('worlds', 'worlds');
  await t.to('world2', 'map');
  check('不再說第二世界開了', (await t.level()) === 'w2-2' && !(await t.toast('opened')));
});

// ---------- 0.10.0 只做到第 2-3 關：全部過完的玩家更新之後接著玩 ----------
const three = Object.fromEntries(['w2-1', 'w2-2', 'w2-3'].map((id, i) => [id, { stars: [true, i > 0, false], tries: 2, bestTime: 30 + i }]));
await visit('過了 2-3 的存檔', { progress: { ...old, levels: { ...old.levels, ...three } }, world: '2' }, async (_, t) => {
  await t.look('首頁', 'three-home');
  check('主按鈕是第 2-4 關，不是都過關了', (await t.has('2-4')) && !(await t.has(await t.say('all'))));
  await t.to('play', 'playing');
  check('「闖關」直接進到第 2-4 關', (await t.level()) === 'w2-4');
  await t.T((q) => q.home());
  await t.until('title', 60);
  await t.to('worlds', 'worlds');
  const b = await t.card('world2');
  check('世界列表：第二世界寫進行中，星星沒少', (await t.state('world2', b, 'going')) && b.includes(stars(5, second)), b);
  await t.to('world2', 'map');
  check('不會再說一次第二世界開了', !(await t.toast('opened')));
  await t.look('第二世界', 'three-map');
  await t.press('level6');
  await t.frames(20, true);
  check('第 2-6 關還鎖著', (await t.phase()) === 'map');
  // 解謎關可以先跳過，和第一世界一樣
  await t.to('level5', 'brief');
  await t.to('back', 'map');
  await t.to('level4', 'brief');
  await t.press('go');
  await t.until('playing', 4);
  await t.T((q) => q.cheat('win'));
  await t.until('verdict', 140);
  await t.to('main', 'playing');
  check('過了接第 2-5 關，直接進場', (await t.level()) === 'w2-5');
  const now = await t.T((q) => q.saved.levels);
  check('前面三關的星星沒動；場地變短了，舊的最快時間另外留著', ['w2-1', 'w2-2', 'w2-3'].every((id) => JSON.stringify(now[id].stars) === JSON.stringify(three[id]!.stars) && now[id].bestTime === null && now[id].before === three[id]!.bestTime), ['w2-1', 'w2-2', 'w2-3'].map((id) => now[id]));
});

// ---------- 更新之前就打倒頭目的玩家：更新之後下一個世界直接開著 ----------
for (const [no, scene, boss] of [[3, 'deep', '夾娃娃機'], [4, 'page', '提燈鮟鱇'], [5, 'tower', '橡皮擦']] as const) {
  const here = worlds[no - 1]!;
  const [name, had] = [['第三世界', '第二世界'], ['第四世界', '第三世界'], ['第五世界', '第四世界']][no - 3]!;
  await visit(`打倒過${boss}的存檔`, { progress: levelsDone((no - 1) * 10, { version: 4, wave: 9, bosses: 3, bought: ['comet-1'], games: 60, paints: { comet: 'tent' } }), world: String(no - 1) }, async (g, t) => {
    const before = await t.T((q) => ({ levels: JSON.stringify(q.saved.levels), paints: JSON.stringify(q.saved.paints), bought: q.saved.bought.join() }));
    check(`主按鈕接到${name}第一關`, await t.has(`${no}-1`));
    await t.look('首頁', `${scene}-home`);
    await t.to('worlds', 'worlds');
    const [b, c] = [await t.card(`world${no - 1}`), await t.card(`world${no}`)];
    check(`列表：${had}已完成，${name}新開放`, (await t.state(`world${no - 1}`, b, 'done')) && c.includes(await t.say('fresh')), [b, c]);
    await t.look(`${no} 個世界`, `${scene}-list`);
    // 圖在分包裡，等它下載好
    for (let i = 0; i < 100 && !(await t.T((q) => q.more?.ready ?? true)); i++) {
      await t.frames(6);
      await g.page.waitForTimeout(50);
    }
    await t.to(`world${no}`, 'map', 70);
    check(`說${name}開了`, await t.toast(`opened${no}`));
    await t.aside(`${name}剛開`);
    const list = await t.buttons();
    check(`${name}：做好的看得到，沒做好的寫準備中`, list.filter((q) => q.startsWith('level')).length === here.levels.length && list.filter((q) => q.startsWith('soon')).length === here.total - here.levels.length);
    await t.frames(300, true);
    await t.look(name, `${scene}-map`);
    await t.path(name);
    await t.press('level2');
    await t.frames(20, true);
    check(`第 ${no}-2 關還鎖著`, (await t.phase()) === 'map');
    const soon = here.levels.length + 1;
    if (soon <= here.total) {
      await t.press(`soon${soon}`);
      await t.frames(20, true);
      check(`第 ${no}-${soon} 關點不進去，會說還在做`, (await t.phase()) === 'map' && (await t.toast('later')));
    }
    await t.frames(200);
    for (const [i, l] of here.levels.entries()) {
      if (!i) await t.to('level1', 'brief');
      else {
        // 「下一關」直接進場；說明頁另外打開來看排版
        check(`接到第 ${no}-${i + 1} 關`, (await t.level()) === l.id);
        await t.look(`第 ${no}-${i + 1} 關進場`);
        await g.run((id) => (window as W).__trial.brief(id), l.id);
        await t.until('brief', 60);
      }
      await t.look(`第 ${no}-${i + 1} 關說明`, `${scene}-brief${i + 1}`);
      await t.press('go');
      await t.until('playing', 4);
      if (!i) check('進得去，有自己的背景和音樂', (await t.T((q) => `${q.scene} ${q.sound.song}`)) === `${scene} ${scene}`);
      await t.T((q) => q.cheat('win'));
      await t.until('verdict', 140);
      await t.look(`第 ${no}-${i + 1} 關過關`);
      if (i < here.levels.length - 1) await t.to('main', 'playing');
    }
    const after = await t.T((q) => ({ levels: q.saved.levels, paints: JSON.stringify(q.saved.paints), bought: q.saved.bought.join() }));
    check('前面世界的星星和時間、塗裝、買過的升級都沒動', JSON.stringify(Object.fromEntries(Object.entries(after.levels).filter(([k]) => !k.startsWith(`w${no}-`)))) === before.levels && after.paints === before.paints && after.bought === before.bought);
  });
}

// ---------- 能玩的都過了；再加幾個假的世界看長列表 ----------
await visit('全部過關', { progress: levelsDone(all, { version: 4, bosses: 3, games: 60 }), world: '2' }, async (g, t) => {
  await t.look('首頁', 'all-home');
  check('主按鈕說都過關了', await t.has(await t.say('all')));
  await t.to('play', 'map', 70);
  check('「闖關」到最後一個世界補星星', (await t.level()).startsWith(`w${worlds.length}-`));
  await t.look('世界頁', 'all-map');
  await t.path('世界頁');
  await t.to('back', 'worlds');
  const last = worlds[worlds.length - 1]!;
  const [a, b] = [await t.card(`world${worlds.length - 1}`), await t.card(`world${worlds.length}`)];
  check('倒數第二個世界已完成；最後一個十關都做好就是已完成，不然寫等新關卡', (await t.state(`world${worlds.length - 1}`, a, 'done')) && (await t.state(`world${worlds.length}`, b, last.levels.length === last.total ? 'done' : 'waiting')) && b.includes(stars(last.levels.length, last)), [a, b]);
  await t.look('世界列表', 'all-list');
  await t.to('back', 'title');

  await t.T((q) => {
    // 只加資料：世界列表和世界頁都不用改程式
    for (let no = q.worlds.length + 1; no <= 12; no++) q.worlds.push({ ...q.worlds[no % 2], no, ...(no === 12 ? { levels: q.worlds[0].levels.slice(0, 9).map((l: W) => ({ ...l, id: `w12-${l.no}`, world: 12 })) } : {}) });
    for (const l of Object.values(q.words) as W[]) for (let i = l.table.worlds.length; i < 12; i++) l.table.worlds.push(l.table.worlds[i % 2]);
  });
  await t.to('worlds', 'worlds');
  // 手機橫向排一排往右捲，其他都往下捲
  const side = g.width > g.height && g.height <= 500;
  const at = async (id: string) => (await t.boxes()).find((b) => b.text === id)!;
  const x0 = await at('world1');
  check('十二個世界都有卡片', (await t.buttons()).filter((b) => /^world\d+$/.test(b)).length === 12);
  await t.look('十二個世界', 'many');
  const way = side ? 'x' : 'y';
  // 大螢幕十二張都放得下，就不用捲
  const end12 = await at('world12');
  const fits = end12.x + end12.w <= g.width && end12.y + end12.h <= g.height;
  // 一開始在正在玩的世界；往後拖
  const [dx, dy] = side ? [-g.width * 0.4, 0] : [0, -g.height * 0.36];
  await t.drag(dx, dy);
  const x1 = await at('world1');
  check('拖得動，而且不會誤開世界', (await t.phase()) === 'worlds' && (fits || x1[way] < x0[way] - 60), [fits, x0[way], x1[way]]);
  await t.look('捲到中間');
  // 直的列表橫著拖（橫的列表直著拖）：不動，也不開
  await t.drag(side ? 0 : g.width * 0.4, side ? -g.height * 0.3 : 0);
  check('拖錯方向：不動，也不會開', (await t.phase()) === 'worlds' && Math.abs((await at('world1'))[way] - x1[way]) < 3);
  for (let i = 0; i < 12; i++) await t.drag(dx, dy);
  const lastOne = await at('world12');
  const frame = side ? g.width : g.height;
  check('捲得到最後一個，整張看得到', lastOne[way] >= 0 && lastOne[way] + (side ? lastOne.w : lastOne.h) <= frame + 1, lastOne);
  await t.look('捲到底', 'end');
  await t.to('world12', 'map');
  check('捲過之後點得準：打開最後一個', (await t.words()).some((w) => /12/.test(w)));
  // 這個世界只做好九關
  await t.look('有關卡還沒做好', 'soon');
  await t.path('有關卡還沒做好');
  check('第 10 關寫準備中', (await t.buttons()).filter((b) => b.startsWith('level')).length === 9 && (await t.buttons()).includes('soon10'));
  await t.press('soon10');
  await t.frames(20, true);
  check('準備中的關卡點不進去，會說還在做', (await t.phase()) === 'map' && (await t.toast('later')));
  await t.to('back', 'worlds');
  // 滾輪
  if (!g.touch) {
    const w0 = (await at('world1'))[way];
    await g.page.mouse.move(g.width / 2, g.height / 2);
    await g.page.mouse.wheel(0, 300);
    await g.settle();
    await t.frames(40, true);
    check('滾輪也捲得動', fits || Math.abs((await at('world1'))[way] - w0) > 20, [w0, (await at('world1'))[way]]);
  }
});

// ---------- 管理員 ----------
await visit('管理員', { progress: levelsDone(2, { version: 4, bosses: 0 }), mode: '1' }, async (g, t) => {
  const before = await g.saved('progress');
  await t.to('worlds', 'worlds');
  check('每個世界都開著，沒有「新開放」', (await t.buttons()).filter((b) => b.startsWith('world')).join() === worlds.map((w) => `world${w.no}`).join() && !(await t.has(await t.say('fresh'))));
  await t.look('世界列表');
  await t.to('world2', 'map');
  check('不會說開放了', !(await t.toast('opened')));
  await t.to('level3', 'brief');
  await t.press('go');
  await t.until('playing', 4);
  check('管理員進得去第 2-3 關', (await t.level()) === 'w2-3');
  await t.T((q) => q.home());
  await t.until('title', 60);
  check('正常進度沒變', (await g.saved('progress')) === before);
});
end();
