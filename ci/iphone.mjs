// 在雲端 Mac 的 iPhone 模擬器裡開網頁版，把頁面的錯誤和狀態印出來並截圖。用法：node ci/iphone.mjs <模擬器編號> <網頁版網址>
// 模擬器裡的 Safari 看不到主控台，所以由這支腳本轉送網頁，順便加一小段回報程式。
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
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
  // 記下引擎用的繪圖設定、每一格的繪圖指令、錯誤碼，並直接讀出畫布的像素
  const make = HTMLCanvasElement.prototype.getContext;
  let gl;
  const count = {};
  const seen = new Set();
  const once = (kind, value) => { const k = kind + JSON.stringify(value); if (!seen.has(k) && seen.size < 60) { seen.add(k); send(kind, value); } };
  HTMLCanvasElement.prototype.getContext = function (type, o) {
    const c = make.call(this, type, o);
    if (this.id !== 'GameCanvas' || !/webgl/.test(type) || gl) return c;
    gl = c;
    send('建立 WebGL', { type, o, 實際: c?.getContextAttributes(), 尺寸: [this.width, this.height] });
    for (const e of ['webglcontextlost', 'webglcontextrestored', 'webglcontextcreationerror']) this.addEventListener(e, (x) => send('錯誤', `${e} ${x.statusMessage ?? ''}`));
    const after = { linkProgram: (p) => c.getProgramParameter(p, c.LINK_STATUS) || once('錯誤', `連結失敗 ${c.getProgramInfoLog(p)}`), compileShader: (p) => c.getShaderParameter(p, c.COMPILE_STATUS) || once('錯誤', `編譯失敗 ${c.getShaderInfoLog(p)}`) };
    for (const k of ['clear', 'drawElements', 'drawArrays', 'linkProgram', 'compileShader', 'texImage2D', 'texSubImage2D', 'bufferData', 'bufferSubData', 'bindFramebuffer', 'checkFramebufferStatus', 'viewport', 'scissor']) {
      const f = c[k];
      c[k] = function (...a) {
        const r = f.apply(c, a);
        count[k] = (count[k] ?? 0) + 1;
        after[k]?.(a[0]);
        const e = c.getError();
        if (e) once('錯誤', `${k} 之後 getError ${e} 參數 ${a.map((v) => (typeof v === 'number' ? v : v?.constructor?.name)).join(',')}`);
        if (/^(draw|clear)/.test(k)) once('繪圖', { k, a: k === 'clear' ? a : a.slice(0, 1), 目標: c.getParameter(c.FRAMEBUFFER_BINDING) ? '離屏' : '螢幕', 範圍: [...c.getParameter(c.VIEWPORT)], 剪裁: c.isEnabled(c.SCISSOR_TEST) && [...c.getParameter(c.SCISSOR_BOX)], 底色: [...c.getParameter(c.COLOR_CLEAR_VALUE)].map((v) => +v.toFixed(3)), 遮罩: c.getParameter(c.COLOR_WRITEMASK).join() });
        if (k === 'drawElements' || k === 'clear') {
          const p = new Uint8Array(4);
          c.readPixels(c.drawingBufferWidth >> 1, c.drawingBufferHeight >> 1, 1, 1, c.RGBA, c.UNSIGNED_BYTE, p);
          count[`中心像素 ${[...p]}`] = (count[`中心像素 ${[...p]}`] ?? 0) + 1;
        }
        return r;
      };
    }
    return c;
  };
  setInterval(() => {
    if (!gl) return;
    const css = getComputedStyle(gl.canvas);
    send('統計', { ...count, 遺失: gl.isContextLost(), 緩衝: [gl.drawingBufferWidth, gl.drawingBufferHeight], 樣式: [css.display, css.visibility, css.opacity, css.backgroundColor], 框: gl.canvas.getBoundingClientRect() });
    for (const k in count) delete count[k];
  }, 10000);
  const g = make.call(document.createElement('canvas'), 'webgl');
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
// 對照：五塊畫布各用一種設定塗成綠色。這頁也看不到綠色，就是模擬器的 WebGL 不能顯示
const PLAIN = `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font:20px sans-serif">
<canvas id="z" width="80" height="40"></canvas> 2D<br><script>
document.getElementById('z').getContext('2d').fillStyle='green';document.getElementById('z').getContext('2d').fillRect(0,0,80,40);
for (const o of [{}, {antialias:false}, {preserveDrawingBuffer:true}, {two:1,antialias:false}, {two:1,alpha:false,antialias:true,stencil:true,depth:true}]) {
  const c=document.createElement('canvas');c.width=300;c.height=60;document.body.append(c,JSON.stringify(o),document.createElement('br'));
  const g=c.getContext(o.two?'webgl2':'webgl',o);(function f(){g.clearColor(0,0.7,0,1);g.clear(g.COLOR_BUFFER_BIT);requestAnimationFrame(f)})();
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
await sleep(15);
await sim('io', phone, 'screenshot', 'shots/iphone.png');
await sim('openurl', phone, 'http://127.0.0.1:8123/plain');
await sleep(20);
await sim('io', phone, 'screenshot', 'shots/plain.png');
say(phase === 'title' ? '到了開始畫面' : '沒有到開始畫面');
process.exit(phase === 'title' ? 0 : 1);
