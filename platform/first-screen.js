// 小遊戲開啟後的第一個畫面：遊戲名稱、進度條、沿著進度條飛的小船。
// 這時引擎還沒載入，所以直接用 WebGL 畫。打包後由 ci/dress.mjs 放進微信和抖音的包。
// 介面（start、setProgress、end）和 Cocos 內建的那一個相同。進度是真的：每做完一步才往前走。
// 這裡出任何錯都只是少了畫面，不能擋住遊戲開啟。
/*PICK*/
const VS = `attribute vec4 a; varying vec2 v; void main() { gl_Position = vec4(a.xy, 0.0, 1.0); v = a.zw; }`;
// r 小於 0 是貼圖，否則是圓角長方形
const FS = `precision mediump float; varying vec2 v; uniform sampler2D t; uniform vec4 c; uniform vec2 s; uniform float r;
void main() {
  if (r < 0.0) { gl_FragColor = texture2D(t, v); return; }
  vec2 q = abs((v - 0.5) * s) - s * 0.5 + r;
  float d = length(max(q, 0.0)) - r;
  gl_FragColor = vec4(c.rgb, c.a * clamp(0.5 - d, 0.0, 1.0));
}`;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).concat(1);
const BASE = rgb('#2a2163');
const OUT = rgb('#160f2e');
const TRACK = rgb('#4b4180');
const GOLD = rgb('#ffd23f');
/** 這個畫面走到七成，剩下的（讀圖片）由遊戲裡的 view/Loading.ts 接著走 */
const SHARE = 0.7;

let gl = null;
let program = null;
let buffer = null;
let title = null;
let ship = null;
let at = 0;
let raf = 0;
let after = [];

function language() {
  const api = typeof tt !== 'undefined' ? tt : wx;
  let kept = '';
  let system = '';
  try { kept = api.getStorageSync('recoil.prefs'); } catch (e) { /* 沒存過 */ }
  try { system = api.getSystemInfoSync().language; } catch (e) { /* 問不到 */ }
  return pick(kept, system, 'hans');
}
function shader(type, text) {
  const s = gl.createShader(type);
  gl.shaderSource(s, text);
  gl.compileShader(s);
  gl.attachShader(program, s);
  gl.deleteShader(s);
}
function load(src) {
  return new Promise((done) => {
    const img = new Image();
    img.onload = () => {
      try {
        const tex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        done(tex);
      } catch (e) { done(null); }
    };
    img.onerror = () => done(null);
    img.src = src;
  });
}
/** 以中心和寬高畫一塊，單位是畫布的像素 */
function box(x, y, w, h, tex, tint, r) {
  const { width: W, height: H } = canvas;
  const x0 = ((x - w / 2) / W) * 2 - 1, x1 = ((x + w / 2) / W) * 2 - 1, y0 = 1 - ((y - h / 2) / H) * 2, y1 = 1 - ((y + h / 2) / H) * 2;
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([x0, y0, 0, 0, x1, y0, 1, 0, x0, y1, 0, 1, x1, y1, 1, 1]), gl.STREAM_DRAW);
  const u = (n) => gl.getUniformLocation(program, n);
  if (tex) gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.uniform1i(u('t'), 0);
  gl.uniform4fv(u('c'), tint || BASE);
  gl.uniform2f(u('s'), w, h);
  gl.uniform1f(u('r'), tex ? -1 : r);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
function draw() {
  const { width: W, height: H } = canvas;
  const k = Math.min(W / 390, H / 560);
  gl.viewport(0, 0, W, H);
  gl.clearColor(BASE[0], BASE[1], BASE[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const a = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 0, 0);
  gl.activeTexture(gl.TEXTURE0);
  // 位置和 view/Loading.ts 一樣
  const cx = W / 2, cy = H * 0.44, w = 210 * k, h = 16 * k, y = cy + 62 * k;
  if (title) box(cx, cy - 60 * k, 268 * k, 120 * k, title);
  box(cx, y, w + 8 * k, h + 8 * k, null, OUT, h / 2 + 4 * k);
  box(cx, y, w, h, null, TRACK, h / 2);
  const go = Math.max(h, w * at);
  box(cx - w / 2 + go / 2, y, go, h, null, GOLD, h / 2);
  if (ship) box(cx - w / 2 + w * at, y - 32 * k, 48 * k, (48 * 56 * k) / 66, ship);
  gl.disableVertexAttribArray(a);
}
function tick() {
  raf = requestAnimationFrame(() => {
    try { draw(); } catch (e) { gl = null; }
    const list = after;
    after = [];
    list.forEach((f) => f());
    if (gl) tick();
  });
}
/** 等這個進度畫出來再往下走。畫不出來也不能卡住 */
function setProgress(v) {
  at = v * SHARE;
  if (!gl) return Promise.resolve();
  return new Promise((done) => {
    after.push(done);
    setTimeout(done, 250);
  });
}
function start(alpha, antialias, webgl2) {
  try {
    // 和引擎要的設定相同：之後引擎拿到的是同一個
    const options = { alpha: alpha === 'true', antialias: antialias !== 'false', depth: true, stencil: true, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'default', failIfMajorPerformanceCaveat: false };
    if (webgl2 === 'true') gl = window.canvas.getContext('webgl2', options);
    window.WebGL2RenderingContext = Boolean(gl);
    gl = gl || window.canvas.getContext('webgl', options);
    if (!gl) return Promise.resolve();
    program = gl.createProgram();
    shader(gl.VERTEX_SHADER, VS);
    shader(gl.FRAGMENT_SHADER, FS);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    buffer = gl.createBuffer();
    tick();
    const wait = new Promise((done) => setTimeout(done, 1500));
    return Promise.race([wait, Promise.all([
      load(`boot/title-${language()}.png`).then((t) => (title = t)), load('boot/ship.png').then((t) => (ship = t)),
    ])]).then(() => setProgress(0.05));
  } catch (e) {
    console.warn('first-screen', e);
    gl = null;
    return Promise.resolve();
  }
}
/** 交給引擎：最後一格留在畫面上，自己用過的東西全部還原 */
function end() {
  return setProgress(1).then(() => {
    cancelAnimationFrame(raf);
    if (!gl) return;
    try {
      gl.useProgram(null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.disable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ZERO);
      if (title) gl.deleteTexture(title);
      if (ship) gl.deleteTexture(ship);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    } catch (e) { /* 還原失敗也讓遊戲繼續 */ }
    gl = null;
  });
}
module.exports = { start, end, setProgress };
