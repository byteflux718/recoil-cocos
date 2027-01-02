// 瀏覽器測試共用：本機伺服器、開頁面、真的觸控和滑鼠、會打第 1 關的自動玩家。
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { chromium, devices, webkit } from 'playwright';

export { fight, lesson, steer } from './route.mjs';

const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.wasm': 'application/wasm', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg' };
/** more：這裡找不到的檔案改到那裡找 */
export async function serve(dir, more) {
  const missing = [];
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    let file = join(dir, path);
    if (more && !existsSync(file) && existsSync(join(more, path))) {
      res.writeHead(200, { 'content-type': TYPE[extname(path)] ?? 'application/octet-stream' });
      createReadStream(join(more, path)).pipe(res);
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!file.startsWith(normalize(dir)) || !existsSync(file)) {
      if (path !== '/favicon.ico') missing.push(path);
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPE[extname(file)] ?? 'application/octet-stream', 'content-length': statSync(file).size });
    createReadStream(file).pipe(res);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}/`, missing, close: () => server.close() };
}

const phone = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
export const VIEWS = {
  '367x646': { ...phone, viewport: { width: 367, height: 646 } },
  '390x844': { ...phone, viewport: { width: 390, height: 844 } },
  '844x390': { ...phone, viewport: { width: 844, height: 390 } },
  desktop: { viewport: { width: 1440, height: 900 } },
  // 帶手機的瀏覽器身分：Cocos 會因此走另一段程式
  iphone: devices['iPhone 15'],
  android: devices['Pixel 7'],
};
// 三種手機尺寸各放一顆假的膠囊按鈕和瀏海，數字照常見的手機；367x646 順便測只有基本聲音節點的平台
export const EXTRA = {
  '390x844': '&capsule=51,7,87,32&safe=47,0,34,0',
  '844x390': '&capsule=8,54,87,32&safe=0,47,21,47',
  '367x646': '&capsule=26,7,87,32&safe=20,0,0,0&audio=plain',
};
export const launch = (engine) => (engine === 'webkit' ? webkit.launch() : chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }));

/** 開一頁，順便收集主控台錯誤和對外的請求 */
export async function open(browser, url, view, before, extra = '', locale = 'zh-TW') {
  // 沒有顯示卡的電腦用 DPR=1 才跑得動
  const ctx = await browser.newContext({ locale, ...VIEWS[view], ...(process.env.DPR ? { deviceScaleFactor: Number(process.env.DPR) } : {}) });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror ${e.message}`));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text()) && problems.push(`${m.type()} ${m.text().slice(0, 300)}`));
  page.on('request', (r) => !r.url().startsWith(new URL(url).origin) && !/^(data|blob):/.test(r.url()) && problems.push(`對外請求 ${r.url()}`));
  await before?.(page);
  if (process.env.FAST) await swift(page);
  await page.goto(`${url}#debug${extra}`);
  return { ctx, page, problems };
}

/**
 * FAST=1：遊戲時間自己一格一格走，等待變成走幾格，只在截圖時才畫。沒有顯示卡的電腦快很多，也不會來不及反應。
 * 看真的時間（開啟速度、聲音）的測試不能用。
 */
async function swift(page) {
  const { fakeClock } = await import('../../scripts/cocos-clock.ts');
  await page.addInitScript(fakeClock, true);
  const real = { wait: page.waitForFunction.bind(page), sleep: page.waitForTimeout.bind(page), shot: page.screenshot.bind(page) };
  /** 到首頁之前照真的時間走 */
  const ready = () => page.evaluate(() => {
    if (globalThis.__trial?.phase === undefined || globalThis.__trial.phase === 'loading') return false;
    if (!globalThis.__swift) globalThis.__hand();
    return (globalThis.__swift = true);
  }).catch(() => false);
  const frames = (n, show = false) => page.evaluate(([k, s]) => globalThis.__frames(k, s), [n, show]);
  page.settle = async () => { if (await ready()) await page.evaluate(() => globalThis.__settle()); };
  page.waitForTimeout = async (ms) => { if (!(await ready())) return real.sleep(ms); await frames(Math.ceil(ms / 16)); if (ms >= 60) await real.sleep(Math.min(ms, 80)); };
  page.screenshot = async (o) => { if (await ready()) await frames(1, true); return real.shot(o); };
  page.waitForFunction = async (fn, arg, { timeout = 30000 } = {}) => {
    const end = Date.now() + timeout;
    for (let n = 0; ; n += 30) {
      const swift = await ready();
      // 走一格看一次，一趟最多三十格。重新載入的途中不能執行，等一下再試
      const v = await page.evaluate(([src, a, k]) => {
        const f = (0, eval)(`(${src})`);
        for (let i = 0; ; i++) {
          const got = f(a);
          if (got || i >= k) return got;
          globalThis.__frames(1);
        }
      }, [String(fn), arg, swift ? 30 : 0]).catch((e) => { if (/Execution context|navigation/i.test(e.message)) return null; throw e; });
      if (v) {
        await ready();
        return { jsonValue: async () => v };
      }
      if (Date.now() > end || (swift && n > timeout / 16)) throw new Error(`等太久：${fn}`);
      if (!swift) await real.sleep(100);
    }
  };
}

/**
 * 一根手指。Chromium 走 CDP，是瀏覽器真正的觸控輸入；WebKit 沒有這種介面，只能在網頁裡發出同樣內容的事件。
 */
export async function finger(page, engine) {
  if (engine === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    const send = (type) => (x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: /End|Cancel/.test(type) ? [] : [{ x, y, id: 1 }] });
    return { down: send('touchStart'), move: send('touchMove'), up: send('touchEnd'), cancel: send('touchCancel') };
  }
  const send = (type) => (x, y) => page.evaluate(([kind, px, py]) => {
    const el = document.getElementById('GameCanvas') ?? document.querySelector('canvas');
    const w = window;
    // 電腦版 WebKit 不給網頁建立 Touch，所以用一般事件帶上同樣的欄位
    const over = kind === 'touchend' || kind === 'touchcancel';
    const t = over ? w.lastTouch : { identifier: 7, target: el, clientX: px, clientY: py, pageX: px, pageY: py, screenX: px, screenY: py, force: 1 };
    w.lastTouch = t;
    const on = over ? [] : [t];
    el.dispatchEvent(Object.assign(new Event(kind, { bubbles: true, cancelable: true }), { changedTouches: [t], touches: on, targetTouches: on }));
  }, [type, x, y]);
  return { down: send('touchstart'), move: send('touchmove'), up: send('touchend'), cancel: send('touchcancel') };
}

/** 照按鈕的代號操作遊戲。代號和語言無關，見 view/kit.ts 的 Button */
export async function hands(page, engine, touch, fail = async () => {}) {
  const f = touch ? await finger(page, engine) : null;
  /** 失敗時說清楚卡在哪裡 */
  const state = () => page.evaluate(() => JSON.stringify([__trial.phase, __trial.phaseT, __trial.busy, __trial.level, __trial.world.t, __trial.world.offer, __trial.world.over, ...__trial.boxes().filter((q) => q.name === 'button').map((q) => q.text)]));
  const tap = async (x, y) => {
    if (f) {
      await f.down(x, y);
      await f.up(x, y);
    } else await page.mouse.click(x, y);
    await page.settle?.();
  };
  const button = async (id) => {
    // 進場動畫開始前是透明的，等它出現
    const find = (t) => __trial.boxes().filter((q) => q.name === 'button' && q.text === t && q.w > 0).at(-1);
    const b = await page.waitForFunction(find, id, { timeout: 30000 }).catch(() => null);
    if (!b) {
      await fail('missing').catch(() => {});
      throw new Error(`找不到按鈕「${id}」：${await state()}`);
    }
    return b.jsonValue();
  };
  const press = async (id) => {
    const b = await button(id);
    await tap(b.x + b.w / 2, b.y + b.h / 2);
  };
  const until = (p) => page.waitForFunction((x) => __trial.phase === x && !__trial.busy, p, { timeout: 30000 }).catch(async () => {
    await fail('stuck').catch(() => {});
    throw new Error(`等不到「${p}」：${await state()}`);
  });
  /** 從首頁走到第 n 世界的世界頁 */
  const toMap = async (n = 1) => {
    await press('worlds');
    await until('worlds');
    await page.waitForTimeout(500);
    await press(`world${n}`);
    await until('map');
  };
  return { f, tap, button, press, until, toMap, state };
}

/**
 * 檢查目前這一頁：文字和按鈕不能超出畫面、被膠囊蓋住，文字不能互相重疊、不能超出按鈕，
 * 每個字都要在目前的語言表裡（漏翻的字會是另一種語言，或表裡沒有的）。回傳找到的問題。
 */
export const inspect = (page) => page.evaluate(() => {
  const bad = [];
  let all = __trial.boxes().filter((b) => b.w > 0);
  // 提示本來就會暫時蓋在按鈕上；場上飄起來的得分數字本來就會經過別的字，網頁版也是
  const words = all.filter((b) => b.name === 'text');
  all = all.filter((b) => b.layer !== 'toast' && !/^[+-]?\d+$/.test(b.layer === 'field' ? b.text : ''));
  // 整頁的介面蓋在遊戲資訊上面時，只看上面那一層
  if (all.some((b) => b.layer === 'pages')) all = all.filter((b) => b.layer !== 'hud-layer');
  // 圖鑑放大的那一張也是
  if (all.some((b) => b.layer === 'peek')) all = all.filter((b) => b.layer === 'peek');
  const hit = (a, b, pad) => a.x + pad < b.x + b.w && b.x + pad < a.x + a.w && a.y + pad < b.y + b.h && b.y + pad < a.y + a.h;
  const within = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
  const text = all.filter((b) => b.name === 'text');
  const keys = all.filter((b) => b.name === 'button');
  const capsule = __trial.room.capsule;
  const screen = { x: 0, y: 0, w: innerWidth, h: innerHeight };
  for (const b of all) {
    if (b.scroll) continue;
    if (!within(b, screen)) bad.push(`超出畫面：${b.text}`);
    if (capsule && hit(b, capsule, 1)) bad.push(`被膠囊蓋住：${b.text}`);
  }
  text.forEach((a, i) => {
    // 留 3 像素給描邊；跟著捲動的字會從標題列後面經過
    for (const b of text.slice(i + 1)) if (a.scroll === b.scroll && hit(a, b, 3)) bad.push(`重疊：${a.text}／${b.text}`);
    for (const b of keys) if (a.scroll === b.scroll && hit(a, b, 7) && !within(a, b)) bad.push(`蓋到按鈕：${a.text}／${b.text}`);
  });
  keys.forEach((a, i) => {
    for (const b of keys.slice(i + 1)) if (a.scroll === b.scroll && hit(a, b, 1)) bad.push(`按鈕重疊：${a.text}／${b.text}`);
  });
  for (const b of text) if (b.text.length > 1 && b.text !== '？？？' && b.text.split('\n').some((l) => /^[，。、：；！？）”」]/.test(l))) bad.push(`標點在一行的開頭：${b.text}`);
  if (!text.length) bad.push('畫面上沒有字');
  // 語言表裡出現過的字
  const known = new Set();
  const read = (v) => {
    if (typeof v === 'string') Array.from(v, (c) => known.add(c));
    else if (typeof v === 'function') [v(1, ''), v(1, 1)].forEach(read);
    else for (const x of Object.values(v)) read(x);
  };
  read(__trial.words[__trial.lang].table);
  for (const l of Object.values(__trial.words)) read(l.table.self);
  for (const b of words) {
    const odd = Array.from(b.text).filter((c) => /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef“”]/.test(c) && !known.has(c));
    // 管理員模式自己的字不在語言表裡，正式版才能完全拿掉；但也要是目前的語言
    const own = __trial.lang === 'hans' ? /^(管理员|全部关卡|直接过|下一阶|[开关]着$)/ : /^(管理員|全部關卡|直接過|下一階|[開關]著$)/;
    if (odd.length && !own.test(b.text)) bad.push(`不在語言表：${b.text}（${odd.join('')}）`);
  }
  return bad;
});

/** 滑鼠要放的位置：從船往 (dx, dy) 方向 120 像素；會超出畫面就靠近一點，不然瀏覽器收不到 */
export function point(at, dx, dy, width, height) {
  let r = 120;
  const out = (v, max) => v < 3 || v > max - 3;
  while (r > 12 && (out(at.x + dx * r, width) || out(at.y + dy * r, height))) r -= 4;
  return [Math.round(at.x + dx * r), Math.round(at.y + dy * r)];
}
