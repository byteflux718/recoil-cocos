// 抖音的聲音：在各種功能很少的假環境裡玩真的遊戲，確認音樂播得出來、開關有效、切到背景會停、回來會恢復。
// 假環境見 douyin.mjs。環境變數 MUSIC=<抖音包>：音樂檔從那裡拿，沒給就用專案裡的。用法：node sound.mjs <網頁版資料夾> <chromium|webkit> [第幾份/共幾份] [只跑這個名字]
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { douyin } from './douyin.mjs';
import { hands, launch, open, serve } from './kit.mjs';

const [, , dir, engine, share = '1/1', only] = process.argv;
/** [名字, 假環境的設定, 音樂應該走哪條路（null 是真的沒辦法播）] */
const CASES = [
  ['只有官方文件寫的功能', {}, 'file'],
  ['音量節點和播放器音量都沒作用', { gain: 'dead', volume: 'dead' }, 'file'],
  ['平台不會循環', { loop: 'none', song: 3.2 }, 'file'],
  ['沒有一般播放介面', { inner: 'none' }, 'buffer'],
  ['沒有一般播放介面，也不會循環、音量沒作用', { inner: 'none', loop: 'none', gain: 'dead', song: 3.2, decode: 'promise' }, 'buffer'],
  ['建立播放器就出錯', { inner: 'throws' }, 'buffer'],
  ['播放器回報錯誤', { inner: 'error' }, 'buffer'],
  ['播放器不出聲也不回報', { inner: 'dumb' }, 'buffer'],
  ['沒有進階聲音介面', { ctx: 'none' }, 'file'],
  ['進階聲音建立失敗，存不了設定，音量唯讀', { ctx: 'throws', storage: 'throws', volume: 'throws' }, 'file'],
  ['第一次碰畫面還不准出聲', { locked: 2 }, 'file'],
  ['第一次碰畫面還不准出聲，沒有一般播放介面', { locked: 2, inner: 'none' }, 'buffer'],
  ['不能暫停聲音環境', { suspend: false, inner: 'none' }, 'buffer'],
  ['音樂的分包前兩次下載失敗', { pack: 'flaky' }, 'file'],
  ['音樂的分包下載很慢，沒有一般播放介面', { pack: 'late', inner: 'none' }, 'buffer'],
  ['舊版平台沒有分包，檔案都在', { pack: 'none' }, 'file'],
  ['音樂的分包一直下載不到', { pack: 'gone' }, null],
  ['兩條路都不行', { inner: 'error', decode: 'none' }, null],
];
const [part, parts] = share.split('/').map(Number);
const list = CASES.filter(([name], i) => (only ? name === only : i % parts === part - 1));
let failed = 0;
const root = process.env.MUSIC ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'platform/bytedance-mini-game');
// 少了檔案要馬上說，不然每一項都會等到時間到才沒過
if (!existsSync(join(root, 'audio/battle.mp3'))) throw new Error(`${root} 裡沒有音樂檔`);
const site = await serve(dir, root);
const browser = await launch(engine);
const T = Date.now();
for (const [name, options, route] of list) {
  const bad = [];
  const check = (what, ok, info = '') => ok || bad.push(`${what} ${info === '' ? '' : JSON.stringify(info)}`);
  const { ctx, page, problems } = await open(browser, site.url, '367x646', async (p) => {
    await p.addInitScript(douyin, options);
    // NODRAW=1：不畫圖。沒有顯示卡的電腦畫頭目關很慢，會拖到接歌的時間；聲音的檢查不需要看畫面
    if (process.env.NODRAW) await p.addInitScript(() => {
      for (const c of [globalThis.WebGLRenderingContext, globalThis.WebGL2RenderingContext]) if (c) for (const k of ['drawElements', 'drawArrays']) c.prototype[k] = () => {};
    });
  });
  try {
    await page.waitForFunction(() => globalThis.__trial?.phase === 'title', null, { timeout: 30000 });
    const { press, tap, until } = await hands(page, engine, true);
    // 每 40 毫秒記一次現在聽得到什麼
    await page.evaluate(() => {
      globalThis.__rec = [];
      setInterval(() => __rec.push([performance.now(), __ear.now()]), 40);
    });
    const { loop, ctx: kind } = options;
    const sfx = kind !== 'none' && kind !== 'throws';
    /** 等到音樂響起來 */
    const music = (ms) => page.waitForFunction(() => __ear.now().music > 0, null, { timeout: ms }).then(() => true, () => false);
    /** 看一段時間：最長斷了多久、疊在一起多久、有沒有音效 */
    const listen = async (ms) => {
      await page.evaluate(() => { __rec.length = 0; });
      await page.waitForTimeout(ms);
      return page.evaluate(() => {
        let gap = 0;
        let from = __rec[0][0];
        let both = 0;
        let old = from;
        for (const [t, n] of __rec) {
          if (n.music) from = t;
          if (n.music > 1) both += t - old;
          old = t;
          gap = Math.max(gap, t - from);
        }
        return { gap: Math.round(gap), both: Math.round(both), sfx: Math.max(...__rec.map((r) => r[1].sfx)), ever: __rec.some((r) => r[1].music) };
      });
    };
    const starts = () => page.evaluate(() => __ear.log.length);
    const icon = () => page.evaluate(() => (__trial.shows('icon-mute') ? 'mute' : __trial.shows('icon-sound') ? 'sound' : '?'));
    /** 完全安靜，也沒有再觸發任何聲音 */
    const silent = async (what, act) => {
      await page.waitForTimeout(350);
      const n = await starts();
      await page.evaluate(() => { __rec.length = 0; });
      await act?.();
      const l = await listen(900);
      check(`${what}：完全沒有聲音`, !l.ever && l.sfx === 0, l);
      check(`${what}：沒有再觸發聲音`, (await starts()) === n, (await starts()) - n);
    };
    const hide = (v) => page.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, v);

    check('平台判斷成抖音，語言是簡體', await page.evaluate(() => __trial.lang === 'hans'));
    // 碰一下空白的地方
    await tap(183, 330);
    if (options.locked) {
      await page.waitForTimeout(600);
      check('還沒解鎖時不出聲', (await page.evaluate(() => __ear.now().music)) === 0);
      await tap(183, 330);
    }
    if (route) {
      check('音樂播得出來', await music(12000));
      const l = await listen(loop === 'none' ? options.song * 2000 + 600 : 1200);
      check('音樂連續、只有一首', l.gap < 800 && l.both < 200, l);
      check('走對的路', (await page.evaluate(() => __trial.sound.music.route)) === route);
    } else await page.waitForTimeout(2500);

    if (options.pack !== 'none') {
      const asked = await page.evaluate(() => __ear.asked.map((a) => a[0]));
      const want = { flaky: (n) => n === 3, gone: (n) => n >= 2 && n < 8 }[options.pack] ?? ((n) => n === 1);
      check('分包只在需要時重試', want(asked.length), asked);
    }

    // ---------- 聲音按鈕 ----------
    check('按鈕一開始是有聲音', (await icon()) === 'sound');
    await press('sound');
    await silent('關掉聲音', async () => {
      await press('settings');
      await page.waitForTimeout(400);
      await press('done');
    });
    check('按鈕變成靜音的樣子', (await icon()) === 'mute');
    if (!options.storage) check('選擇有記住', await page.evaluate(() => JSON.parse(tt.getStorageSync('recoil.prefs')).music === false));
    await hide(true);
    await page.waitForTimeout(200);
    await hide(false);
    await silent('關著的時候切到背景再回來');
    const n0 = await starts();
    await press('sound');
    if (route) check('再按一次音樂回來', await music(3000));
    check('再按一次有按鈕聲', !sfx || (await page.evaluate((n) => __ear.log.slice(n).some((e) => e[2] === 'sfx'), n0)));
    check('按鈕變回有聲音', (await icon()) === 'sound');

    // ---------- 切到背景 ----------
    await hide(true);
    await silent('切到背景');
    await hide(false);
    if (route) {
      check('回來後音樂恢復', await music(3000));
      check('回來後音樂連續', (await listen(1200)).gap < 800);
    }

    // ---------- 設定裡分開關 ----------
    await press('settings');
    await press('set-music');
    await page.waitForTimeout(300);
    const n1 = await starts();
    await press('set-sfx');
    await silent('音樂和音效都關');
    await press('set-sfx');
    await page.waitForTimeout(150);
    const only = await page.evaluate((n) => __ear.log.slice(n).map((e) => e[2]), n1);
    check('只開音效：按鈕有聲、沒有音樂', (!sfx || only.includes('sfx')) && !(await listen(400)).ever, only);
    await press('set-music');
    if (route) check('開音樂就有音樂', await music(3000));

    // ---------- 診斷 ----------
    for (let i = 0; i < 5; i++) {
      await press('version');
      await page.waitForTimeout(60);
    }
    await page.waitForFunction(() => __trial.boxes().some((b) => b.text === 'swap'), null, { timeout: 5000 });
    await page.waitForTimeout(300);
    const facts = (await page.evaluate(() => __trial.boxes().filter((b) => b.name === 'text').map((b) => b.text))).join('\n');
    check('診斷列出平台、基礎庫、走哪條路', /douyin/.test(facts) && /SDK 3\.40\.0/.test(facts) && facts.includes(`ctx: ${sfx ? 'basic' : 'NONE'}`) && (!route || facts.includes(`music: ${route}`)), facts);
    const broken = !['ok', undefined, 'none'].includes(options.inner) || !sfx || route === null || options.pack === 'flaky';
    check('有問題才列出錯誤', broken === /^! /m.test(facts), facts);
    if (route && !options.inner && sfx) {
      await press('swap');
      check('換一種播法也有音樂', (await music(3000)) && (await page.evaluate(() => __trial.sound.music.route)) !== route);
    }
    await press('close');
    await press('done');

    // ---------- 進到遊戲 ----------
    await press('play');
    await until('brief');
    await page.waitForTimeout(400);
    await press('go');
    await until('playing');
    if (route) {
      await page.waitForTimeout(400);
      check('關卡裡換成戰鬥音樂，而且只有一首', (await music(3000)) && (await listen(900)).both < 200 && (await page.evaluate(() => {
        const m = __trial.sound.music;
        return m.want === 'battle' && (m.route !== 'file' || m.inner.src === 'audio/battle.mp3');
      })));
    }
    if (route) {
      // 頭目關有自己的音樂
      await page.evaluate(() => {
        for (let i = 1; i < 10; i++) __trial.using.levels[`w1-${i}`] = { stars: [true, false, false], tries: 1, bestTime: 20 };
        __trial.startLevel('w1-10');
      });
      await page.waitForFunction(() => __trial.sound.music.want === 'boss', null, { timeout: 20000 });
      await page.waitForTimeout(400);
      check('頭目關換成頭目的音樂，而且只有一首', (await music(3000)) && (await listen(900)).both < 200 && (await page.evaluate(() => {
        const m = __trial.sound.music;
        return m.want === 'boss' && (m.route !== 'file' || m.inner.src === 'audio/boss.mp3');
      })));
    }
    check('遊戲沒有因為聲音出錯', problems.length === 0, problems.slice(0, 4));
    if (options.storage !== 'throws') {
      await page.evaluate(() => tt.setStorageSync('recoil.prefs', JSON.stringify({ lang: 'hant', music: false, sfx: true })));
      await page.reload();
      await page.waitForFunction(() => globalThis.__trial?.phase === 'title', null, { timeout: 30000 });
      check('重開後沿用語言和聲音', await page.evaluate(() => __trial.lang === 'hant' && __trial.sound.cfg.music === false && __trial.sound.cfg.sfx === true));
    }
  } catch (e) {
    check('跑完整段', false, String(e).slice(0, 300));
  }
  await ctx.close();
  if (bad.length) failed++;
  console.log(`${bad.length ? '失敗' : '通過'}  [${engine} 抖音聲音] ${name}${bad.map((b) => `\n      ${b}`).join('')}`);
}
await browser.close();
site.close();
console.log(`[${engine} 抖音聲音 ${share}] 共 ${((Date.now() - T) / 1000).toFixed(0)} 秒`);
process.exit(failed ? 1 : 0);
