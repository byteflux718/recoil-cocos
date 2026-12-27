// 瀏覽器測試共用：本機伺服器、開頁面、真的觸控和滑鼠、會打第 1 關的自動玩家。
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { chromium, devices, webkit } from 'playwright';

const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.wasm': 'application/wasm', '.ico': 'image/x-icon' };
export async function serve(dir) {
  const missing = [];
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    let file = join(dir, path);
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
export const launch = (engine) => (engine === 'webkit' ? webkit.launch() : chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }));

/** 開一頁，順便收集主控台錯誤和對外的請求 */
export async function open(browser, url, view, before) {
  const ctx = await browser.newContext({ locale: 'zh-TW', ...VIEWS[view] });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror ${e.message}`));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader/i.test(m.text()) && problems.push(`${m.type()} ${m.text().slice(0, 300)}`));
  page.on('request', (r) => !r.url().startsWith(new URL(url).origin) && !/^(data|blob):/.test(r.url()) && problems.push(`對外請求 ${r.url()}`));
  await before?.(page);
  await page.goto(`${url}#debug`);
  return { ctx, page, problems };
}

/**
 * 一根手指。Chromium 走 CDP，是瀏覽器真正的觸控輸入；WebKit 沒有這種介面，只能在網頁裡發出同樣內容的事件。
 */
export async function finger(page, engine) {
  if (engine === 'chromium') {
    const cdp = await page.context().newCDPSession(page);
    const send = (type) => (x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    return { down: send('touchStart'), move: send('touchMove'), up: send('touchEnd') };
  }
  const send = (type) => (x, y) => page.evaluate(([kind, px, py]) => {
    const el = document.getElementById('GameCanvas') ?? document.querySelector('canvas');
    const w = window;
    // 電腦版 WebKit 不給網頁建立 Touch，所以用一般事件帶上同樣的欄位
    const t = kind === 'touchend' ? w.lastTouch : { identifier: 7, target: el, clientX: px, clientY: py, pageX: px, pageY: py, screenX: px, screenY: py, force: 1 };
    w.lastTouch = t;
    const on = kind === 'touchend' ? [] : [t];
    el.dispatchEvent(Object.assign(new Event(kind, { bubbles: true, cancelable: true }), { changedTouches: [t], touches: on, targetTouches: on }));
  }, [type, x, y]);
  return { down: send('touchstart'), move: send('touchmove'), up: send('touchend') };
}

/** 第 1 關的路線：八個碎片，最後是出口 */
export const ROUTE = [[250, 80], [90, 470], [250, 470], [518, 470], [518, 90], [690, 120], [950, 90], [800, 470], [930, 440]];
/** 看船在哪、速度多少，決定往哪開槍。k 是走到第幾個點 */
export function steer(s, k, route = ROUTE) {
  const [tx, ty] = route[k];
  const dx = tx - s.x;
  const dy = ty - s.y;
  const d = Math.hypot(dx, dy) || 1;
  const v = Math.min(300, d * 1.9);
  const ax = (dx / d) * v - s.vx;
  const ay = (dy / d) * v - s.vy;
  return { fire: Math.hypot(ax, ay) > 45, aim: Math.atan2(-ay, -ax), near: d };
}
/** 滑鼠要放的位置：從船往 (dx, dy) 方向 120 像素；會超出畫面就靠近一點，不然瀏覽器收不到 */
export function point(at, dx, dy, width, height) {
  let r = 120;
  const out = (v, max) => v < 3 || v > max - 3;
  while (r > 12 && (out(at.x + dx * r, width) || out(at.y + dy * r, height))) r -= 4;
  return [Math.round(at.x + dx * r), Math.round(at.y + dy * r)];
}
