// 假的抖音聲音環境。只有官方文件列出來的東西：音量（gain）只能改 value，沒有排程用的方法，
// 沒有壓縮、濾波、左右聲道。平台給的物件不能加東西。每一段聲音都記下來，測試就能問「現在聽得到什麼」。
// 這是模擬，不是真的抖音。
/** 整個函式會送進網頁執行，不能用外面的東西 */
export function douyin(o = {}) {
  const { gain = 'ok', loop = 'ok', inner = 'ok', ctx = 'ok', locked = false, volume = 'ok', decode = 'ok', language = 'zh_CN', storage = 'ok', suspend = true, song = 6, pack = 'ok' } = o;
  // 音樂在分包裡，下載好之前讀不到。pack：ok 馬上好、late 三秒、flaky 前兩次失敗、gone 永遠失敗、none 舊版平台（整包，沒有這個功能）
  let here = pack === 'none';
  const asked = [];
  const missing = (p) => !here && String(p).startsWith('audio/');
  const born = performance.now();
  const now = () => (performance.now() - born) / 1000;
  const live = new Set();
  const log = [];
  // locked：要碰幾次畫面才准出聲
  const touch = { yes: !locked, n: 0 };
  addEventListener('touchend', () => { if (++touch.n >= Number(locked)) touch.yes = true; }, true);
  const firm = (x) => Object.preventExtensions(x);

  // ---------- 進階聲音介面 ----------
  const quiet = (n) => {
    // 音量節點沒作用時，關到 0 也照樣聽得到
    for (let q = n; q; q = q.to) if (gain === 'ok' && q.gain && !(q.gain.value > 0)) return true;
    return false;
  };
  const makeContext = () => {
    let halted = false;
    let base = 0;
    let since = now();
    const run = () => touch.yes && !halted;
    const clock = () => (run() ? base + now() - since : base);
    const node = (more) => {
      const inside = { to: null };
      return [inside, { connect(n) { if (!n || !('__in' in n)) throw new TypeError('connect 只收平台自己的節點'); inside.to = n.__in; return n; }, disconnect() { inside.to = null; }, get __in() { return inside; }, ...more }];
    };
    const c = {
      get currentTime() { return clock(); },
      sampleRate: 44100,
      destination: firm({ __in: { to: null } }),
      createGain() {
        const g = firm({ value: 1 });
        const [inside, n] = node({ gain: g });
        inside.gain = g;
        return firm(n);
      },
      createBuffer(channels, length, sampleRate) {
        const d = Array.from({ length: channels }, () => new Float32Array(length));
        return firm({ length, sampleRate, duration: length / sampleRate, numberOfChannels: channels, getChannelData: (i) => d[i] });
      },
      createBufferSource() {
        const [inside, n] = node({ buffer: null, loop: false, onended: null });
        let s = null;
        n.start = (when = 0) => {
          if (!Number.isFinite(when)) throw new TypeError('start 的時間不是數字');
          if (s) throw new Error('同一段聲音不能播兩次');
          s = { born: performance.now(), what: n.buffer.duration > 3 ? 'music' : 'sfx', by: 'ctx', wait: Math.max(0, when - clock()), left: n.buffer.duration, quiet: () => quiet(inside.to), run, live: () => run() && s.wait <= 0 };
          log.push([now(), 'ctx', s.what]);
          live.add(s);
          s.done = () => {
            if (n.loop && loop === 'ok') { s.left += n.buffer.duration; return; }
            live.delete(s);
            n.onended?.();
          };
        };
        n.stop = () => {
          if (!s) throw new Error('還沒播就停');
          live.delete(s);
        };
        return firm(n);
      },
    };
    const made = () => c.createBuffer(2, 44100 * song, 44100);
    if (decode === 'promise') c.decodeAudioData = () => new Promise((done) => setTimeout(() => done(made()), 30));
    else if (decode !== 'none') c.decodeAudioData = (data, done, fail) => setTimeout(() => (decode === 'ok' ? done(made()) : fail(new Error('解不開'))), 30);
    if (suspend) {
      c.suspend = () => { base = clock(); halted = true; };
      c.resume = () => { base = clock(); since = now(); halted = false; };
    }
    const wake = setInterval(() => { if (touch.yes) { since = now(); clearInterval(wake); } }, 5);
    if (touch.yes) clearInterval(wake);
    return firm(c);
  };

  // ---------- 一般播放介面 ----------
  const players = [];
  const makeInner = () => {
    if (inner === 'throws') throw new Error('createInnerAudioContext:fail');
    const on = {};
    const hear = (name) => (f) => (on[name] ??= []).push(f);
    const tell = (name, v) => setTimeout(() => (on[name] ?? []).forEach((f) => f(v)), 0);
    let src = '';
    let s = null;
    const a = {
      autoplay: false, loop: false, obeyMuteSwitch: true,
      get src() { return src; },
      set src(v) { src = v; if (inner === 'error' || missing(v)) tell('Error', { errCode: 10001, errMsg: '系統錯誤' }); else tell('Canplay'); },
      get paused() { return s === null; },
      get duration() { return song; },
      get currentTime() { return s ? song - s.left : 0; },
      play() {
        if (inner === 'error' || missing(src)) return tell('Error', { errCode: 10001, errMsg: '系統錯誤' });
        // 有的手機沒有任何回報，就是不出聲
        if (inner === 'dumb' || !touch.yes || s) return;
        s = { born: performance.now(), what: 'music', by: 'inner', src, left: song, quiet: () => volume === 'ok' && a.__v === 0, live: () => true, run: () => true };
        log.push([now(), 'inner', src]);
        live.add(s);
        s.done = () => {
          if (a.loop && loop === 'ok') { s.left += song; return; }
          live.delete(s);
          s = null;
          tell('Ended');
        };
        tell('Play');
      },
      pause() { if (s) { live.delete(s); s = null; tell('Pause'); } },
      stop() { if (s) { live.delete(s); s = null; tell('Stop'); } },
      seek() {},
      destroy() { a.stop(); },
      __v: 1,
      get volume() { return a.__v; },
      set volume(v) { if (volume === 'throws') throw new Error('volume 是唯讀'); if (volume === 'ok') a.__v = v; },
    };
    for (const k of ['Canplay', 'Play', 'Pause', 'Stop', 'Ended', 'Error', 'TimeUpdate', 'Waiting', 'Seeked', 'Seeking']) a[`on${k}`] = hear(k);
    players.push(a);
    return firm(a);
  };
  let last = performance.now();
  setInterval(() => {
    const t = performance.now();
    const dt = (t - last) / 1000;
    last = t;
    for (const s of live) {
      if (!s.run()) continue;
      // 這一輪才開始的，不能把開始之前的時間也算進去
      const d = Math.min(dt, (t - s.born) / 1000);
      if (s.wait > 0) s.wait -= d;
      else if ((s.left -= d) <= 0) s.done();
    }
  }, 15);

  // ---------- tt ----------
  const files = new Map();
  const shared = ctx === 'ok' ? makeContext() : null;
  globalThis.tt = {
    getSystemInfoSync: () => ({ platform: 'android', system: 'Android 14', SDKVersion: '3.40.0', appName: 'Douyin', version: '30.0.0', language, brand: 'test', model: 'sim' }),
    getMenuButtonLayout: () => ({ left: innerWidth - 97, top: 26, right: innerWidth - 10, bottom: 58, width: 87, height: 32 }),
    getAudioContext: () => { if (ctx === 'throws') throw new Error('getAudioContext:fail'); return shared; },
    createInnerAudioContext: makeInner,
    getFileSystemManager: () => ({
      readFile: ({ filePath, success, fail }) => (missing(filePath) ? Promise.reject(new Error('no such file')) : fetch(filePath)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((data) => success({ data }), (e) => fail?.({ errMsg: String(e) })),
    }),
    getStorageSync: (k) => { if (storage === 'throws') throw new Error('getStorageSync:fail'); return files.get(k) ?? globalThis.localStorage.getItem(`tt.${k}`) ?? ''; },
    setStorageSync: (k, v) => { if (storage === 'throws') throw new Error('setStorageSync:fail'); globalThis.localStorage.setItem(`tt.${k}`, v); },
    vibrateShort() {}, vibrateLong() {},
  };
  // 真的抖音包在沙盒裡跑時，下載由 sandbox.mjs 管，好了會來通知
  globalThis.__packs = (name) => { if (name === 'audio') here = true; };
  if (pack !== 'none') globalThis.tt.loadSubpackage = ({ name, success, fail }) => {
    // 這裡只看音樂，圖的分包馬上就好
    if (name === 'more') return void setTimeout(() => success?.({ errMsg: 'loadSubpackage:ok' }), 20);
    asked.push([now(), name]);
    const bad = name !== 'audio' || pack === 'gone' || (pack === 'flaky' && asked.length < 3);
    setTimeout(() => {
      if (bad) return fail?.({ errMsg: 'loadSubpackage:fail' });
      here = true;
      success?.({ errMsg: 'loadSubpackage:ok' });
    }, pack === 'late' ? 3000 : 60);
    return { onProgressUpdate() {} };
  };
  if (inner === 'none') delete globalThis.tt.createInnerAudioContext;
  if (ctx === 'none') delete globalThis.tt.getAudioContext;
  // 小遊戲裡沒有瀏覽器自己的聲音介面
  globalThis.AudioContext = globalThis.webkitAudioContext = undefined;
  globalThis.__ear = {
    /** 現在真的聽得到的：音樂、音效各幾段 */
    now: () => {
      const n = { music: 0, sfx: 0 };
      for (const s of live) if (s.live() && !s.quiet()) n[s.what]++;
      return n;
    },
    log, live, players, asked,
  };
}
