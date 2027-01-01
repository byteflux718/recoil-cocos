// 在瀏覽器裡開真正的微信、抖音包（平台用假的，見 sandbox.mjs、douyin.mjs）：
// 開得起來、從第一個畫面到首頁中間沒有空白或黑畫面、語言照系統、進得了關卡、聲音走對的路。
// 用法：node pack.mjs <包的資料夾> <wx|tt|auto> [輸出資料夾] [只跑這種系統語言]
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { douyin } from './douyin.mjs';
import { hands, launch, serve } from './kit.mjs';
import { sandbox } from './sandbox.mjs';

const [, , dir, kind, out = 'out', only] = process.argv;
const api = kind === 'auto' ? (dir.includes('bytedance') ? 'tt' : 'wx') : kind;
mkdirSync(out, { recursive: true });
const name = api === 'tt' ? '抖音包' : '微信包';
let failed = 0;
const check = (what, ok, info = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '通過' : '失敗'}  [${name}] ${what} ${info === '' ? '' : JSON.stringify(info)}`);
};
const files = readdirSync(dir, { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => statSync(join(dir, f)).isFile());
const total = files.reduce((n, f) => n + statSync(join(dir, f)).size, 0);
/** 分包的資料夾不算在主包裡 */
const parts = (JSON.parse(readFileSync(join(dir, 'game.json'), 'utf8'))[api === 'tt' ? 'subPackages' : 'subpackages'] ?? []).map((p) => p.root);
const extra = files.filter((f) => parts.some((p) => f.startsWith(p))).reduce((n, f) => n + statSync(join(dir, f)).size, 0);
check('主包至少留 0.8 MB，全部小於 20 MB', 4 * 1024 * 1024 - (total - extra) >= 0.8e6 && total < 20 * 1024 * 1024, { 主包: total - extra, 還剩: 4 * 1024 * 1024 - (total - extra), 分包: extra, 全部: total });
check(api === 'tt' ? '圖和音樂在分包裡' : '圖在分包裡', parts.join() === (api === 'tt' ? 'more/,audio/' : 'more/') && parts.every((p) => files.includes(`${p}game.js`)), parts);
check('沒有 source map', !files.some((f) => f.endsWith('.map')));
check('載入畫面有 Cocos 標誌', /['"`]data:image\/png;base64,[\w+/=]{1000,}['"`]/.test(readFileSync(join(dir, 'first-screen.js'), 'utf8')));
const site = await serve(dir);
const browser = await launch('chromium');
const T = Date.now();
const [width, height, ratio] = [390, 844, 1];
for (const [language, lang] of [['zh_CN', 'hans'], ['zh_TW', 'hant'], ['en', 'hans']].filter(([l]) => !only || l === only)) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: ratio, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror ${e.message}`));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|cacheList\.json/i.test(m.text()) && problems.push(`${m.type()} ${m.text().slice(0, 200)}`));
  const got = [];
  page.on('request', (r) => got.push(new URL(r.url()).pathname));
  try {
    // 底色用紫紅：沒畫到的地方一眼就看得出來
    await page.route('**/__host', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name=viewport content="width=device-width"><link rel=icon href="data:,"><body style="margin:0;background:#f0f">' }));
    // 繁體那一次，分包前兩次下載失敗
    if (api === 'tt') await page.addInitScript(douyin, { language });
    await page.goto(`${site.url}__host`);
    // 每 30 毫秒把畫面縮小看一次：全黑、透明、或整片同一個顏色都算空白
    await page.evaluate(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, o) { return get.call(this, kind, /webgl/.test(kind) ? { ...o, preserveDrawingBuffer: true } : o); };
      const small = document.createElement('canvas');
      [small.width, small.height] = [39, 84];
      const g = small.getContext('2d', { willReadFrequently: true });
      globalThis.__film = [];
      const t0 = performance.now();
      setInterval(() => {
        const c = document.querySelector('canvas');
        if (!c) return;
        g.clearRect(0, 0, 39, 84);
        g.drawImage(c, 0, 0, 39, 84);
        const d = g.getImageData(0, 0, 39, 84).data;
        const most = new Map();
        for (let i = 0; i < d.length; i += 4) {
          const k = `${d[i] >> 3},${d[i + 1] >> 3},${d[i + 2] >> 3},${d[i + 3] >> 3}`;
          most.set(k, (most.get(k) ?? 0) + 1);
        }
        const [color, n] = Array.from(most).sort((a, b) => b[1] - a[1])[0];
        const kind = color.endsWith(',0') ? '透明' : n / (39 * 84) > 0.998 ? `空白 ${color}` : '有畫面';
        const last = __film.at(-1);
        const t = Math.round(performance.now() - t0);
        if (last?.kind === kind) last.to = t;
        else __film.push({ kind, from: t, to: t });
      }, 30);
    });
    const t0 = Date.now();
    await page.evaluate(sandbox, { api, width, height, ratio, language, files, pack: language === 'zh_TW' ? 'flaky' : 'ok' });
    let n = 0;
    for (; n < 60; n++) {
      if (await page.evaluate(() => window.__trial?.phase === 'title')) break;
      if (process.env.FILM) await page.screenshot({ path: `${out}/film-${api}-${lang}-${String(n).padStart(2, '0')}.png` });
      else await page.waitForTimeout(80);
    }
    await page.waitForFunction(() => window.__trial?.phase === 'title', null, { timeout: 30000 });
    const ms = Date.now() - t0;
    const film = await page.evaluate(() => __film);
    // 還沒執行到第一個畫面之前，手機上是平台自己的載入畫面
    const at = film.findIndex((f) => f.kind === '有畫面');
    check(`${language}：第一個畫面之後沒有空白`, at >= 0 && film.slice(at).every((f) => f.kind === '有畫面'), { 毫秒: ms, 過程: film });
    check(`${language}：遊戲語言和載入畫面是${lang === 'hans' ? '簡體' : '繁體'}`, (await page.evaluate(() => window.__trial.lang)) === lang && got.some((p) => p.endsWith(`boot/title-${lang}.png`)) && !got.some((p) => p.includes('boot/title-') && !p.includes(lang)));
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/pack-${api}-${lang}-home.png` });
    // 遊戲在沙盒裡，把測試接口接出來就能用同一套操作
    await page.evaluate(() => { globalThis.__trial = window.__trial; });
    const { press, until } = await hands(page, 'chromium', true);
    if (language !== 'en') {
      await press('play');
      await until('brief');
      await page.waitForTimeout(500);
      await press('go');
      await until('playing');
      await page.waitForTimeout(600);
      const s = await page.evaluate(() => {
        const { sound } = window.__trial;
        return { played: sound.played, ctx: Boolean(sound.ctx), song: sound.song, tape: 'route' in (sound.music ?? {}), src: sound.music?.inner?.src ?? null };
      });
      if (api === 'tt') {
        check(`${language}：音樂用包裡的檔案播`, s.src === 'audio/battle.mp3' && s.played > 0 && (await page.evaluate(() => __ear.now().music)) === 1, s);
        await page.evaluate(() => window.__mini.fire('onHide'));
        await page.waitForTimeout(300);
        const off = await page.evaluate(() => __ear.now());
        await page.evaluate(() => window.__mini.fire('onShow'));
        await page.waitForTimeout(500);
        check(`${language}：切到背景停、回來恢復`, off.music + off.sfx === 0 && (await page.evaluate(() => __ear.now().music)) === 1, off);
      } else check(`${language}：音樂照樂譜即時演奏`, s.ctx && !s.tape && s.song === 'battle' && s.played > 0, s);
      // 頭目關
      await page.evaluate(() => {
        for (let i = 1; i < 10; i++) window.__trial.using.levels[`w1-${i}`] = { stars: [true, false, false], tries: 1, bestTime: 20 };
        window.__trial.startLevel('w1-10');
      });
      await page.waitForFunction(() => window.__trial.world.boss !== null && window.__trial.sound.song === 'boss', null, { timeout: 20000 });
      await page.waitForTimeout(800);
      check(`${language}：頭目關開得起來，換成頭目的音樂`, api === 'wx' || ((await page.evaluate(() => window.__trial.sound.music.inner.src)) === 'audio/boss.mp3' && (await page.evaluate(() => __ear.now().music)) === 1));
      await page.screenshot({ path: `${out}/pack-${api}-${lang}-boss.png` });
      await page.evaluate(() => {
        window.__trial.using.levels['w1-10'] = { stars: [true, false, false], tries: 1, bestTime: 20 };
        window.__trial.startLevel('w2-1');
      });
      await page.waitForFunction(() => window.__trial.level === 'w2-1' && window.__trial.sound.song === 'park', null, { timeout: 20000 });
      await page.waitForTimeout(800);
      check(`${language}：第二世界有自己的背景和音樂`, (await page.evaluate(() => window.__trial.scene)) === 'park' && (api === 'wx' || ((await page.evaluate(() => window.__trial.sound.music.inner.src)) === 'audio/park.mp3' && (await page.evaluate(() => __ear.now().music)) === 1)));
      await page.screenshot({ path: `${out}/pack-${api}-${lang}-park.png` });
      await page.evaluate(() => {
        for (let i = 1; i <= 10; i++) window.__trial.using.levels[`w2-${i}`] = { stars: [true, false, false], tries: 1, bestTime: 20 };
        window.__trial.startLevel('w3-1');
      });
      await page.waitForFunction(() => window.__trial.level === 'w3-1' && window.__trial.sound.song === 'deep', null, { timeout: 20000 });
      await page.waitForTimeout(800);
      check(`${language}：第三世界有自己的背景和音樂`, (await page.evaluate(() => window.__trial.scene)) === 'deep' && (api === 'wx' || ((await page.evaluate(() => window.__trial.sound.music.inner.src)) === 'audio/deep.mp3' && (await page.evaluate(() => __ear.now().music)) === 1)));
      await page.screenshot({ path: `${out}/pack-${api}-${lang}-deep.png` });
      await page.evaluate(() => {
        for (let i = 1; i <= 10; i++) window.__trial.using.levels[`w3-${i}`] = { stars: [true, false, false], tries: 1, bestTime: 20 };
        window.__trial.startLevel('w4-1');
      });
      await page.waitForFunction(() => window.__trial.level === 'w4-1' && window.__trial.sound.song === 'page', null, { timeout: 20000 });
      await page.waitForTimeout(800);
      check(`${language}：第四世界有自己的背景和音樂`, (await page.evaluate(() => window.__trial.scene)) === 'page' && (api === 'wx' || ((await page.evaluate(() => window.__trial.sound.music.inner.src)) === 'audio/page.mp3' && (await page.evaluate(() => __ear.now().music)) === 1)));
      await page.screenshot({ path: `${out}/pack-${api}-${lang}-page.png` });
      await page.evaluate(() => {
        for (let i = 1; i <= 10; i++) window.__trial.using.levels[`w4-${i}`] = { stars: [true, false, false], tries: 1, bestTime: 20 };
        window.__trial.startLevel('w5-1');
      });
      await page.waitForFunction(() => window.__trial.level === 'w5-1' && window.__trial.sound.song === 'tower', null, { timeout: 20000 });
      await page.waitForTimeout(800);
      check(`${language}：第五世界有自己的背景和音樂`, (await page.evaluate(() => window.__trial.scene)) === 'tower' && (api === 'wx' || ((await page.evaluate(() => window.__trial.sound.music.inner.src)) === 'audio/tower.mp3' && (await page.evaluate(() => __ear.now().music)) === 1)));
      await page.screenshot({ path: `${out}/pack-${api}-${lang}-tower.png` });
      // 抖音那邊前面已經切到背景再回來，停在暫停
      if (await page.evaluate(() => window.__trial.phase === 'playing')) await press('pause');
      await until('paused');
      // 挑戰模式：進得去、到第 4 波換成頭目和頭目的音樂、結束後有結算頁
      await page.evaluate(() => window.__trial.startEndless());
      await until('playing');
      await page.waitForTimeout(600);
      const first = await page.evaluate(() => ({ 波: window.__trial.world.wave, 歌: window.__trial.sound.song }));
      for (let i = 0; i < 3; i++) {
        await page.evaluate(() => Object.assign(window.__trial.world, { waveT: 0, enemies: [], enemyShots: [] }));
        await page.waitForFunction((n) => window.__trial.world.wave > n, i + 1, { timeout: 20000 });
      }
      await page.waitForFunction(() => window.__trial.world.boss !== null && window.__trial.sound.song === 'boss', null, { timeout: 20000 });
      check(`${language}：挑戰模式從第 1 波到頭目`, first.波 === 1 && first.歌 === 'battle' && (await page.evaluate(() => window.__trial.world.wave)) === 4, first);
      await page.screenshot({ path: `${out}/pack-${api}-${lang}-endless.png` });
      await page.evaluate(() => { const { player } = window.__trial.world; player.invuln = 0; player.hp = 0; window.__trial.world.over = true; });
      await until('results').then(() => check(`${language}：挑戰模式的結算頁`, true), () => check(`${language}：挑戰模式的結算頁`, false));
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${out}/pack-${api}-${lang}-results.png` });
    }
    check(`${language}：沒有錯誤`, problems.length === 0 && site.missing.length === 0, [...problems.slice(0, 5), ...site.missing]);
  } catch (e) {
    check(`${language}：跑完整段`, false, [String(e).slice(0, 300), ...problems.slice(0, 5)]);
  }
  await ctx.close();
}
if (api === 'tt') {
  // 真的解開音樂檔：長度對、有聲音、頭尾接得起來
  const page = await browser.newPage();
  await page.goto(`${site.url}game.json`);
  for (const [id, min] of [['title', 60], ['battle', 40], ['park', 40], ['deep', 40], ['page', 40], ['tower', 40], ['boss', 40], ['angler', 40], ['eraser', 40], ['cuckoo', 40]]) {
    const r = await page.evaluate(async (p) => {
      const b = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await (await fetch(p)).arrayBuffer());
      const d = b.getChannelData(0);
      return { 秒: b.duration, 響度: Math.sqrt(d.reduce((a, x) => a + x * x, 0) / d.length), 接縫: Math.abs(d[0] - d[d.length - 1]) };
    }, `/audio/${id}.mp3`);
    check(`${id}.mp3 解得開、有聲音`, r.秒 > min && r.響度 > 0.01 && r.接縫 < 0.1, r);
  }
}
await browser.close();
site.close();
console.log(`[${name}] 共 ${((Date.now() - T) / 1000).toFixed(0)} 秒`);
process.exit(failed ? 1 : 0);
