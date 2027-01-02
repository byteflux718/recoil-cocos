// 測試共用：開一頁 Cocos 版，時間自己一格一格走（見 cocos-clock.ts），用真的觸控或滑鼠操作。
// 資料夾是網頁版就直接開；是微信或抖音的包，就用假的平台開（cocos/ci/sandbox.mjs）
import { existsSync, readdirSync } from 'node:fs';
import type { Page } from 'playwright';
import { fakeClock } from './cocos-clock.ts';
import { nthId } from './cocos-codes.ts';
// @ts-expect-error 純 JavaScript
import { douyin } from '../cocos/ci/douyin.mjs';
// @ts-expect-error 同上
import { EXTRA, finger, launch, serve, VIEWS } from '../cocos/ci/kit.mjs';
// @ts-expect-error 同上
import { sandbox } from '../cocos/ci/sandbox.mjs';
type W = any;
export interface Options { dir: string; engine: string; view: string; lang?: string; store?: Record<string, unknown>; script?: string; hash?: string; dpr?: number; /** 載入完成的那一刻就停住時間，之後一格一格走，看怎麼接到首頁；slow 是每個檔案多等幾毫秒 */ hold?: boolean; slow?: number; /** 把金幣和升級打開來測 */ shop?: boolean; /** 把飛船塗裝打開來測 */ paint?: boolean; /** 挑戰模式固定用這個亂數種子，每次出的敵人才會一樣 */ seed?: number; /** 小遊戲的分包：late 很慢、flaky 前兩次失敗、gone 一直失敗、none 舊版平台（拿到整包） */ pack?: string; /** 第一次打倒頭目的貼貼紙留著看，不要自動點掉 */ paste?: boolean; /** 打開之前先做的事，例如擋住某些檔案 */ before?: (page: Page) => Promise<unknown> }
/** 照順序過了前 n 關的存檔；第 11 關開始是第二世界 */
export const levelsDone = (n: number, more: object = {}) => ({
  version: 2, ship: 'comet', wave: 10, bosses: 1, dailies: 3, games: 9,
  levels: Object.fromEntries(Array.from({ length: n }, (_, i) => [nthId(i), { stars: [true, false, false], tries: 1, bestTime: 30 }])), ...more,
});
/** 這個資料夾是哪個平台的包；網頁版是 null。抖音多一個音樂的分包 */
export const apiOf = (dir: string): 'wx' | 'tt' | null => (!existsSync(`${dir}/game.js`) ? null : existsSync(`${dir}/audio/game.js`) ? 'tt' : 'wx');
export async function rig({ dir, engine, view, lang = 'hant', store = {}, script = '', hash, dpr = 1, hold = false, slow = 0, shop = false, paint = false, seed, pack = 'ok', before, paste = false }: Options) {
  const api = apiOf(dir);
  const more = `${shop ? '&shop' : ''}${paint ? '&paint' : ''}${seed === undefined ? '' : `&seed=${seed}`}`;
  const site = await serve(dir);
  const browser = await launch(engine);
  const touch = Boolean(VIEWS[view].hasTouch);
  const { width, height } = VIEWS[view].viewport as { width: number; height: number };
  const ctx = await browser.newContext({ locale: lang === 'hans' ? 'zh-CN' : 'zh-TW', ...VIEWS[view], deviceScaleFactor: dpr });
  const page: Page = await ctx.newPage();
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message.slice(0, 200)));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|GL Driver Message|touchcancel event with cancelable|cacheList\.json/i.test(m.text()) && problems.push(m.text().slice(0, 200)));
  page.on('request', (r) => !r.url().startsWith(site.url) && !/^(data|blob):/.test(r.url()) && problems.push(`對外請求 ${r.url()}`));
  // 只在第一次放進去，重新載入時沿用遊戲自己存的
  await page.addInitScript(`(${((s: Record<string, unknown>) => {
    if (localStorage.getItem('rig')) return;
    localStorage.setItem('rig', '1');
    for (const [k, v] of Object.entries(s)) localStorage.setItem(`recoil.${k}`, typeof v === 'string' ? v : JSON.stringify(v));
  }).toString()})(${JSON.stringify(store)})`);
  await page.addInitScript(fakeClock, true);
  if (script) await page.addInitScript(script);
  await before?.(page);
  if (hold) {
    await page.addInitScript(() => {
      let kept: W;
      const w = window as W;
      w.console.__hold = (l: W) => {
        const { finish } = l;
        w.__loader = l;
        l.finish = (swap: W, open: W) => finish(swap, (t: number) => { w.__hand(); open(t); });
        return l;
      };
      Object.defineProperty(w, 'recoilLoader', { configurable: true, get: () => kept, set: (l) => { kept = w.__loader === l ? l : w.console.__hold(l); } });
    });
    await page.route('**/first-screen.js', async (r) => {
      const body = await (await r.fetch()).text();
      await r.fulfill({ contentType: 'text/javascript', body: body.replace(/(\w+)\.recoilLoader\s*=\s*(\w+)/, '$1.recoilLoader = console.__hold($2)') });
    });
  }
  if (slow) await page.route(/\/(assets|cocos-js|src)\//, async (r) => {
    await new Promise((done) => setTimeout(done, slow));
    await r.continue();
  });
  const run = <R>(f: (a: W) => R, a?: W): Promise<Awaited<R>> => page.evaluate(f as W, a) as Promise<Awaited<R>>;
  const ready = async (): Promise<void> => {
    await page.waitForFunction(() => (window as W).__trial?.phase === 'title', null, { timeout: 50000, polling: 50 });
    await run(() => (window as W).__hand());
  };
  /** 小遊戲的包：在假的平台上打開，手機裡先有這些存檔 */
  let boot: ((kept: Record<string, string>) => Promise<void>) | null = null;
  if (api) {
    const language = lang === 'hans' ? 'zh_CN' : 'zh_TW';
    // 包裡的引擎用日期算時間，也要跟著假的時鐘走
    await page.addInitScript(() => { const t = Date.now(); Date.now = () => t + performance.now(); });
    if (api === 'tt') await page.addInitScript(douyin, { language });
    await page.route('**/__host', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name=viewport content="width=device-width"><link rel=icon href="data:,"><body style="margin:0">' }));
    const files = readdirSync(dir, { recursive: true }).map((f) => String(f).replaceAll('\\', '/'));
    boot = async (kept) => {
      await page.goto(`${site.url}__host`);
      await page.evaluate(sandbox, { api, width, height, ratio: dpr, language, files, store: kept, hash: `#debug${more}`, pack });
    };
    await boot(Object.fromEntries(Object.entries(store).map(([k, v]) => [`recoil.${k}`, typeof v === 'string' ? v : JSON.stringify(v)])));
  } else await page.goto(`${site.url}#debug${hash ?? EXTRA[view] ?? ''}${more}`);
  await ready();
  const frames = (n: number, show = false) => run(([k, s]) => (window as W).__frames(k, s), [n, show]);
  const settle = () => run(() => (window as W).__settle());
  const f = touch ? await finger(page, engine) : null;
  const tap = async (x: number, y: number): Promise<void> => {
    if (f) {
      await f.down(x, y);
      await f.up(x, y);
    } else await page.mouse.click(x, y);
    await settle();
  };
  /** 按鈕在哪；沒有是 null */
  const find = (q: string) => run((id) => {
    const b = (window as W).__trial.boxes().filter((k: W) => k.name === 'button' && k.text === id && k.w > 0).at(-1);
    return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2, w: b.w, h: b.h } : null;
  }, q);
  const press = async (q: string, more = 0): Promise<void> => {
    const b = await find(q);
    if (!b) throw new Error(`沒有按鈕 ${q}，${await run(() => `${(window as W).__trial.phase}：${(window as W).__trial.boxes().filter((k: W) => k.name === 'button').map((k: W) => k.text)}`)}`);
    await tap(b.x, b.y);
    if (more) await frames(more, true);
  };
  let keep: { x: number; y: number; w: number; h: number }[] | null = null;
  /**
   * 玩的時候滑鼠該指哪裡：從船往瞄準的方向，越遠越準，但不出畫面，也不碰到暫停和靜音鈕。
   * 按在按鈕上遊戲不算開火，放開之前都不會射擊，自動玩家會以為自己一直按著而停在原地。
   */
  const reach = async (at: { x: number; y: number }, dx: number, dy: number): Promise<[number, number]> => {
    keep ??= (await run(() => (window as W).__trial.boxes().filter((b: W) => b.name === 'button' && b.w > 0).map((b: W) => ({ x: b.x, y: b.y, w: b.w, h: b.h })))) as NonNullable<typeof keep>;
    const bad = (x: number, y: number): boolean => x < 4 || x > width - 4 || y < 4 || y > height - 4 || keep!.some((b) => x > b.x - 8 && x < b.x + b.w + 8 && y > b.y - 8 && y < b.y + b.h + 8);
    let far = 600;
    while (far > 14 && bad(at.x + dx * far, at.y + dy * far)) far -= far > 50 ? 10 : 3;
    return [at.x + dx * far, at.y + dy * far];
  };
  /** 走到某一頁，動畫也播完 */
  const until = async (p: string, more = 50): Promise<void> => {
    const now = await run(([q, k]) => {
      const T = (window as W).__trial;
      // 剛按下去的動作要下一格才會發生
      (window as W).__frames(2, false);
      for (let i = 0; i < 400 && !(T.phase === q && !T.busy); i++) (window as W).__frames(1, false);
      if (T.phase === q) (window as W).__frames(k, true);
      return T.phase;
    }, [p, more]);
    if (now !== p) throw new Error(`等不到 ${p}，現在是 ${now}`);
    // 第一次打倒頭目會先演貼貼紙：和玩家一樣點一下跳過，才看得到結算
    if (p === 'verdict' && !paste && (await run(() => (window as W).__trial.shows('paste')))) {
      await tap(width / 2, height / 2);
      await frames(more, true);
    }
  };
  /** 從首頁走到第 n 世界的世界頁 */
  const toMap = async (n = 1, more = 70): Promise<void> => {
    await press('worlds');
    await until('worlds');
    await press(`world${n}`);
    await until('map', more);
  };
  /**
   * 畫面上多出來或少掉的東西：每一層看得到的數量，和遊戲裡真的有的比。遊戲沒在畫的時候（暫停、整頁介面）看到的是上一格，不比。
   * 閃爍中的碎片、還沒炸開的爆炸本來就不畫，所以那幾層只看有沒有多。
   * 走 n 格，每隔 every 格比一次，回傳第一次不一樣的地方；n 是 0 時只比現在這一格。
   */
  const extra = (n = 0, every = 4) => run(([n, every]) => {
   const look = (): string[] => {
    const { field, world: w, phase } = (window as W).__trial;
    if (!field.root.activeInHierarchy || phase === 'paused') return [];
    const { fx } = field;
    const layers = new Map<string, W>([field.root, field.root.children.find((n: W) => n.name === 'inside')].flatMap((n: W) => n.children.map((c: W) => [c.name, c])));
    const seen = (k: string): number => layers.get(k).children.filter((n: W) => n.active).length;
    // 用筆畫的：清掉之後有沒有再畫過
    const ink = (k: string): boolean => layers.get(k).components.some((c: W) => c.impl?.pathLength > 0);
    const bad: string[] = [];
    const same = (what: string, a: number, b: number, loose = false): void => { if (loose ? a > b : a !== b) bad.push(`${what}：畫面 ${a}，遊戲 ${b}`); };
    same('敵人', seen('foes'), w.enemies.filter((e: W) => !e.boss).length);
    same('出怪預告', seen('omens'), w.warnings.length);
    same('預告的洞', seen('holes'), w.warnings.length);
    same('敵彈', seen('pearls'), w.enemyShots.length);
    same('子彈', seen('shots') + seen('heavies') + seen('seeks'), w.shots.length, true);
    same('地雷', seen('mines'), w.mines.length);
    same('碎片', seen('gems'), w.shards.length, true);
    same('撞飛的敵人', seen('balls'), w.pairs?.balls.length ?? 0);
    same('繞著船的碎片', seen('moons'), fx.shipVisible ? w.pairs?.moons ?? 0 : 0);
    same('煙', seen('puffs'), fx.puffs.length);
    same('爆炸', seen('booms'), fx.booms.length, true);
    same('零件', seen('bits'), fx.debris.length, true);
    same('得分文字', seen('words'), fx.popups.length);
    for (const [k, on] of [['boss', w.boss || fx.fall], ['tips', w.warnings.length], ['tongue', w.shots.length], ['fire', w.flames.length || w.mines.length || w.pairs?.fuse.length || w.pairs?.balls.length], ['trail', fx.trail.length], ['rings', fx.rings.length], ['sparks', fx.particleCount()], ['zones', w.zones.length || w.boss], ['rush', w.enemies.length], ['tells', w.enemies.length || w.boss || !w.demo], ['aura', !w.demo], ['gauge', !w.demo], ['track', !w.demo]] as const) if (!on && ink(k)) bad.push(`${k} 還留著上次畫的`);
    // 黑暗和它上面的提示：離開深海就要全部收起來（第一次進深海才會有這幾層）。照過的牆還沒有半面時，那一層本來就是關的
    const dark = !!w.course?.level.dark;
    for (const k of ['dark', 'giant', 'memo', 'beacon', 'bubbles', 'eyes', 'reef']) if (layers.has(k) && layers.get(k).active !== dark && !(dark && k === 'memo')) bad.push(`${k}：${dark ? '不見了' : '還留在畫面上'}`);
    if (dark && layers.has('reef')) same('水母', layers.get('reef').children.find((n: W) => n.name === 'swarm').children.filter((n: W) => n.active).length, w.terrain?.jellies.length ?? 0);
    // 鐘錶城：子彈的記號、噴水口、發條圈只在那裡有
    const clock = w.clock;
    if (layers.has('marks')) {
      if (layers.get('marks').active !== Boolean(clock)) bad.push(`子彈的記號：${clock ? '不見了' : '還留在畫面上'}`);
      const jets = field.root.children.find((n: W) => n.name === 'inside').children.find((n: W) => n.name === 'level').children.find((n: W) => n.name === 'spouts').children.length;
      same('噴水口', jets, (clock?.spouts ?? []).filter(({ spec: { during: d } }: W) => !d || (w.course.part + 1 >= d[0] && w.course.part + 1 <= d[1])).length);
      if (!clock && ink('clockwork')) bad.push('發條圈還留著');
    }
    // 塗鴉本：上一段的東西收走了，這一段的都在
    const c = w.crayon;
    const paper = field.paper?.root;
    if (paper && paper.active !== Boolean(c)) bad.push(`塗鴉本：${c ? '不見了' : '還留在畫面上'}`);
    if (paper && c) {
      const on = (n: W): number => n.children.filter((q: W) => q.active).length;
      const node = (a: string, b: string): W => paper.children.find((n: W) => n.name === a).children.find((n: W) => n.name === b);
      const here = (list: W[]): W[] => list.filter(({ spec: { during: d } }) => !d || (w.course.part + 1 >= d[0] && w.course.part + 1 <= d[1]));
      same('著色的圖', on(node('under', 'shapes')), here(c.pictures).length);
      const kid = w.course.level.goal.kid ? 1 + (w.course.cargo ? 1 : 0) : 0;
      same('塗鴉本的東西', on(node('over', 'stickers')), here(c.mails).reduce((n: number, m: W) => n + (m.state === 'home' ? 1 : 2), 0) + here(c.pens).reduce((n: number, q: W) => n + q.spec.cats.length + q.spec.dogs.length, 0) + here(c.bottles).length + kid);
      same('著色的格子', on(node('under', 'scribs')), here(c.pictures).filter((q: W) => q.t < 0).reduce((n: number, q: W) => n + q.age.filter((a: number) => a >= 0).length, 0));
    }
    return bad;
   };
   let first = n ? [] : look();
   for (let i = every; i <= n; i += every) {
     (window as W).__frames(every, false);
     const bad = first.length ? [] : look();
     if (bad.length) first = [`第 ${i} 格`, ...bad];
   }
   return first;
  }, [n, every]) as Promise<string[]>;
  /** 畫面上所有的字 */
  const words = () => run(() => (window as W).__trial.boxes().filter((b: W) => b.name === 'text').map((b: W) => b.text as string)) as Promise<string[]>;
  const saved = (k: string) => run((q) => { const w = window as W; return (w.__mini ? w.__mini.kept.get(q) : localStorage.getItem(q)) ?? null; }, `recoil.${k}`) as Promise<string | null>;
  const reload = async (): Promise<void> => {
    // 假的平台把存檔放在記憶體，重開時要帶過去
    if (boot) await boot(await run(() => Object.fromEntries((window as W).__mini.kept)));
    else await page.reload();
    await ready();
  };
  const close = async (): Promise<void> => {
    await browser.close();
    site.close();
  };
  return { page, site, touch, width, height, problems, run, frames, settle, f, tap, find, press, reach, until, toMap, extra, words, saved, reload, close };
}
/** 計算失敗次數的小工具 */
export function judge(name: string) {
  const T = Date.now();
  let failed = 0;
  return {
    check(what: string, ok: boolean, info: unknown = ''): void {
      if (!ok) failed++;
      console.log(`${ok ? '通過' : '失敗'}  [${name}] ${what} ${info === '' ? '' : JSON.stringify(info)}`);
    },
    end(): never {
      console.log(`[${name}] 共 ${((Date.now() - T) / 1000).toFixed(0)} 秒`);
      process.exit(failed ? 1 : 0);
    },
  };
}
