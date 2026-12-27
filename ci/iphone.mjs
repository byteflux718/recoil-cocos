// 在雲端 Mac 的 iPhone 模擬器裡開網頁版，把頁面的錯誤和狀態印出來並截圖。用法：node ci/iphone.mjs <模擬器編號> <網頁版網址>
// 模擬器裡的 Safari 看不到主控台，所以由這支腳本轉送網頁，順便加一小段回報程式。
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

const [, , phone, site] = process.argv;
mkdirSync('shots', { recursive: true });
const report = () => {
  const send = (kind, value) => fetch('/report', { method: 'POST', body: JSON.stringify([kind, value]) });
  addEventListener('error', (e) => send('錯誤', `${e.message} ${e.filename}:${e.lineno} ${e.target?.src ?? ''}`), true);
  addEventListener('unhandledrejection', (e) => send('錯誤', String(e.reason?.stack ?? e.reason)));
  for (const k of ['error', 'warn']) {
    const old = console[k];
    console[k] = (...a) => { send(k, a.map(String).join(' ').slice(0, 500)); old.apply(console, a); };
  }
  let frames = 0;
  const tick = () => { frames++; requestAnimationFrame(tick); };
  tick();
  const from = performance.now();
  let last = [0, from];
  setInterval(() => {
    const c = document.querySelector('canvas');
    const now = performance.now();
    send('狀態', { 秒: Math.round((now - from) / 1000), 每秒張數: +(((frames - last[0]) * 1000) / (now - last[1])).toFixed(1), 階段: globalThis.__trial?.phase, 畫布: c && [c.width, c.height, c.clientWidth, c.clientHeight], 視窗: [innerWidth, innerHeight, devicePixelRatio], 可見: document.visibilityState });
    last = [frames, now];
  }, 5000);
  // 直接從畫布取出內容：和螢幕截圖不同，就是顯示的問題，不是遊戲沒畫。要排在引擎畫完的同一格裡取
  setTimeout(function grab() {
    const c = document.getElementById('GameCanvas');
    requestAnimationFrame(() => Promise.resolve().then(() => {
      const t = document.createElement('canvas');
      [t.width, t.height] = [c.width / 2, c.height / 2];
      t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
      fetch('/canvas', { method: 'POST', body: t.toDataURL('image/png') });
    }));
    setTimeout(grab, 4000);
  }, 8000);
  const g = document.createElement('canvas').getContext('webgl');
  const d = g?.getExtension('WEBGL_debug_renderer_info');
  send('開頁', { WebGL: g && g.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : g.RENDERER), UA: navigator.userAgent });
};
let phase = '';
const t0 = Date.now();
const say = (...a) => {
  const line = [`[${((Date.now() - t0) / 1000).toFixed(0)}s]`, ...a].join(' ');
  console.log(line);
  appendFileSync('shots/log.txt', `${line}\n`);
};
// 對照：四塊畫布各用一種設定塗成綠色。這頁也看不到綠色，就是模擬器的 WebGL 不能顯示
const PLAIN = `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font:20px sans-serif">
<canvas id="z" width="80" height="40"></canvas> 2D<br><script>
document.getElementById('z').getContext('2d').fillStyle='green';document.getElementById('z').getContext('2d').fillRect(0,0,80,40);
for (const o of [{}, {antialias:false}, {preserveDrawingBuffer:true}, {alpha:false,antialias:false,stencil:true,depth:true}]) {
  const c=document.createElement('canvas');c.width=300;c.height=90;document.body.append(c,JSON.stringify(o),document.createElement('br'));
  const g=c.getContext('webgl',o);(function f(){g.clearColor(0,0.7,0,1);g.clear(g.COLOR_BUFFER_BIT);requestAnimationFrame(f)})();
}</script>`;
const server = createServer(async (req, res) => {
  if (req.url === '/report') {
    let body = '';
    for await (const d of req) body += d;
    const [kind, value] = JSON.parse(body);
    if (value?.階段) phase = value.階段;
    say(kind, JSON.stringify(value));
    return res.end();
  }
  if (req.url === '/canvas') {
    let body = '';
    for await (const d of req) body += d;
    writeFileSync('shots/canvas.png', Buffer.from(body.split(',')[1] ?? '', 'base64'));
    return res.end();
  }
  if (req.url === '/plain') return res.writeHead(200, { 'content-type': 'text/html' }).end(PLAIN);
  const r = await fetch(new URL(`.${req.url}`, site));
  let data = Buffer.from(await r.arrayBuffer());
  if (req.url === '/') data = data.toString().replace('<head>', `<head><script>(${report})()</script>`);
  res.writeHead(r.status, { 'content-type': r.headers.get('content-type') ?? 'text/plain' }).end(data);
});
await new Promise((ok) => server.listen(8123, '127.0.0.1', ok));
const sleep = (s) => new Promise((ok) => setTimeout(ok, s * 1000));
const sim = async (...a) => {
  // 不能用同步版本，伺服器要同時回應
  return new Promise((ok) => spawn('xcrun', ['simctl', ...a], { stdio: 'inherit' }).on('exit', ok));
};
for (let i = 0; i < 5 && (await sim('openurl', phone, 'http://127.0.0.1:8123/#debug')); i++) await sleep(5);
for (let i = 0; i < 24 && phase !== 'title'; i++) await sleep(5);
await sleep(12);
await sim('io', phone, 'screenshot', 'shots/iphone.png');
await sim('openurl', phone, 'http://127.0.0.1:8123/plain');
await sleep(8);
await sim('io', phone, 'screenshot', 'shots/plain.png');
say(phase === 'title' ? '到了開始畫面' : '沒有到開始畫面');
process.exit(phase === 'title' ? 0 : 1);
