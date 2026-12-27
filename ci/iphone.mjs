// 在雲端 Mac 的 iPhone 模擬器裡開網頁版，用觸控從頭打到過關，沿路截圖。用法：node ci/iphone.mjs <模擬器編號> <網頁版網址>
// 模擬器裡的 Safari 看不到主控台，也不能從外面操作，所以由這支腳本轉送網頁，順便加一小段回報和操作的程式。
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { ROUTE, steer } from './route.mjs';

const [, , phone, site] = process.argv;
mkdirSync('shots', { recursive: true });
const report = (ROUTE, steer) => {
  const send = (kind, value) => fetch('/report', { method: 'POST', body: JSON.stringify([kind, value]) }).catch(() => {}); // 模擬器忙的時候回報可能逾時，不是遊戲的錯
  addEventListener('error', (e) => send('錯誤', `${e.message} ${e.filename}:${e.lineno}`), true);
  addEventListener('unhandledrejection', (e) => send('錯誤', String(e.reason?.stack ?? e.reason)));
  for (const k of ['error', 'warn']) {
    const old = console[k];
    console[k] = (...a) => { send('錯誤', a.map(String).join(' ').slice(0, 500)); old.apply(console, a); };
  }
  const make = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, o) {
    const c = make.call(this, type, o);
    if (this.id === 'GameCanvas' && c && !globalThis.__gl) {
      globalThis.__gl = c;
      this.addEventListener('webglcontextlost', () => send('錯誤', 'WebGL 中斷'));
      send('建立', { type, UA: navigator.userAgent });
    }
    return c;
  };
  let frames = 0;
  const tick = () => { frames++; requestAnimationFrame(tick); };
  tick();
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    const w = globalThis.__trial?.world;
    send('狀態', { 階段: globalThis.__trial?.phase, 每秒張數: Math.round((frames * 1000) / (now - last)), 中斷: globalThis.__gl?.isContextLost(), 視窗: [innerWidth, innerHeight], 碎片: w?.course.shards, 結果: w?.course.result });
    frames = 0;
    last = now;
  }, 3000);
  // 真的 iPhone Safari 可以建立觸控事件
  const touch = (type, x, y) => {
    const c = document.getElementById('GameCanvas');
    const t = new Touch({ identifier: 7, target: c, clientX: x, clientY: y, pageX: x, pageY: y });
    const on = type === 'touchend' ? [] : [t];
    c.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, changedTouches: [t], touches: on, targetTouches: on }));
  };
  // 截完開始畫面，外面會把 go 設成 true
  const wait = setInterval(async () => {
    if (globalThis.__trial?.phase !== 'title' || (await fetch('/go').then((r) => r.text(), () => '')) !== 'yes') return;
    clearInterval(wait);
    const b = __trial.boxes().find((q) => q.name === 'button');
    touch('touchstart', b.x + b.w / 2, b.y + b.h / 2);
    touch('touchend', b.x + b.w / 2, b.y + b.h / 2);
    const [cx, cy] = [innerWidth / 2, innerHeight * 0.62];
    let held = false;
    const play = setInterval(() => {
      const { world: w, phase, layout } = __trial;
      if (phase === 'won') return clearInterval(play);
      if (phase !== 'playing') return;
      if (w.shards.length === 8) w.shards.forEach((s, i) => (s.i = i));
      const o = steer(w.player, w.shards[0]?.i ?? ROUTE.length - 1, ROUTE);
      const a = layout.flip ? Math.PI / 2 - o.aim : o.aim;
      if (o.fire) {
        if (!held) touch('touchstart', cx, cy);
        touch('touchmove', cx + Math.cos(a) * 44, cy + Math.sin(a) * 44);
      } else if (held) touch('touchend', cx, cy);
      held = o.fire;
    }, 16);
  }, 1000);
};
let now = {};
let go = false;
const errors = [];
const t0 = Date.now();
const say = (...a) => {
  const line = [`[${((Date.now() - t0) / 1000).toFixed(0)}s]`, ...a].join(' ');
  console.log(line);
  appendFileSync('shots/log.txt', `${line}\n`);
};
const server = createServer(async (req, res) => {
  if (req.url === '/go') return res.end(go ? 'yes' : 'no');
  if (req.url === '/report') {
    let body = '';
    for await (const d of req) body += d;
    const [kind, value] = JSON.parse(body);
    if (kind === '狀態') now = value;
    if (kind === '錯誤') errors.push(value);
    say(kind, JSON.stringify(value));
    return res.end();
  }
  const r = await fetch(new URL(`.${req.url}`, site));
  let data = Buffer.from(await r.arrayBuffer());
  if (req.url === '/') data = data.toString().replace('<head>', () => `<head><script>(${report})(${JSON.stringify(ROUTE)}, ${steer})</script>`);
  res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'text/plain' }).end(data);
});
await new Promise((ok) => server.listen(8123, '127.0.0.1', ok));
const sleep = (s) => new Promise((ok) => setTimeout(ok, s * 1000));
// 不能用同步版本，伺服器要同時回應
const sim = (...a) => new Promise((ok) => spawn('xcrun', ['simctl', ...a], { stdio: 'inherit' }).on('exit', ok));
const until = async (f, limit) => { for (let i = 0; i < limit && !f(); i++) await sleep(1); return f(); };
const shot = (name) => sim('io', phone, 'screenshot', `shots/${name}.png`);

// 剛開機時 Safari 很慢，第一次常常逾時，所以多試幾次
for (let i = 0; i < 5 && (await sim('openurl', phone, 'http://127.0.0.1:8123/#debug')); i++) await sleep(5);
const title = await until(() => now.階段 === 'title', 150);
await sleep(8);
await shot('iphone-start');
go = true;
await until(() => now.階段 === 'playing' && now.碎片 >= 2, 40);
await shot('iphone-play');
const won = await until(() => now.階段 === 'won', 60);
await sleep(4);
await shot('iphone-win');
say(title && won && !errors.length ? '通過' : '失敗', JSON.stringify({ 到開始畫面: title, 過關: won, 結果: now.結果, 錯誤: errors.slice(0, 5) }));
process.exit(title && won && !errors.length ? 0 : 1);
