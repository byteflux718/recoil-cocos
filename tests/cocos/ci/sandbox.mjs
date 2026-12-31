// 在瀏覽器裡執行真正的微信、抖音包。平台給的東西（wx、tt）用假的，包裡的檔案一個都沒改。
// 用來確認：包真的開得起來、開啟時沒有空白、音樂檔的路徑對。假的環境不等於真的手機。
/** 整個函式會送進網頁執行，不能用外面的東西 */
export function sandbox({ api, width, height, ratio, language, files, store = {}, hash = '#debug', pack = 'ok' }) {
  const G = {};
  Object.assign(G, { GameGlobal: G, globalThis: G, global: G });
  // 手機上只有語言本身的東西，沒有網頁的 window、document
  const allowed = new Set(['Object', 'Array', 'Function', 'Math', 'JSON', 'Date', 'Promise', 'Symbol', 'Map', 'Set', 'WeakMap', 'WeakSet', 'WeakRef', 'Proxy', 'Reflect', 'String', 'Number', 'Boolean', 'BigInt', 'RegExp', 'Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'EvalError', 'URIError', 'AggregateError',
    'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI', 'escape', 'unescape', 'NaN', 'Infinity', 'Intl', 'console', 'ArrayBuffer', 'SharedArrayBuffer', 'DataView', 'Atomics',
    'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array']);
  const timers = ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame'];
  for (const k of timers) G[k] = window[k].bind(window);
  const scope = new Proxy(G, {
    has: (_, k) => typeof k === 'string' && !['require', 'module', 'exports', 'arguments'].includes(k),
    get: (_, k) => (k === Symbol.unscopables ? undefined : k in G ? G[k] : allowed.has(k) ? window[k] : undefined),
    set: (_, k, v) => { G[k] = v; return true; },
  });
  const read = (path, binary) => {
    // 快取資料夾一開始是空的
    if (path.startsWith('http://usr')) throw new Error(`沒有檔案 ${path}`);
    const r = new XMLHttpRequest();
    r.open('GET', path, false);
    if (binary) r.overrideMimeType('text/plain; charset=x-user-defined');
    r.send();
    if (r.status !== 200) throw new Error(`沒有檔案 ${path}`);
    return r.responseText;
  };
  const loaded = {};
  const requireFrom = (dir) => (name) => {
    const parts = (name.startsWith('.') ? `${dir}/${name}` : name).split('/');
    const out = [];
    for (const p of parts) if (p === '..') out.pop(); else if (p && p !== '.') out.push(p);
    let path = out.join('/');
    if (!path.endsWith('.js')) path += '.js';
    if (loaded[path]) return loaded[path].exports;
    const m = (loaded[path] = { exports: {} });
    const code = read(path);
    new Function('__scope', 'require', 'module', 'exports', `with (__scope) { (function () { ${code}\n}).call(undefined); }\n//# sourceURL=${path}`)(scope, requireFrom(path.split('/').slice(0, -1).join('/')), m, m.exports);
    // 讓遊戲打開測試用的接口
    if (path === 'web-adapter.js') G.location = { ...G.location, hash, href: 'game.js', search: '', protocol: 'https:' };
    return m.exports;
  };

  // ---------- 平台 ----------
  const main = document.createElement('canvas');
  main.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;touch-action:none';
  main.width = width;
  main.height = height;
  document.body.append(main);
  let first = true;
  const info = () => ({
    platform: 'android', system: 'Android 14', brand: 'test', model: 'sim', SDKVersion: api === 'wx' ? '3.5.0' : '3.40.0', version: '30.0.0', language, pixelRatio: ratio, devicePixelRatio: ratio,
    screenWidth: width, screenHeight: height, windowWidth: width, windowHeight: height, statusBarHeight: 20, safeArea: { left: 0, top: 20, right: width, bottom: height, width, height: height - 20 }, benchmarkLevel: 30,
  });
  const file = {
    readFile: ({ filePath, encoding, success, fail }) => fetch(filePath).then((r) => (r.ok ? (encoding ? r.text() : r.arrayBuffer()) : Promise.reject(new Error(`沒有檔案 ${filePath}`)))).then((data) => success?.({ data }), (e) => fail?.({ errMsg: String(e.message) })),
    readFileSync: (p, encoding) => (encoding ? read(p) : Uint8Array.from(read(p, true), (c) => c.charCodeAt(0) & 255).buffer),
    access: ({ path, success, fail }) => (files.includes(path) ? success?.({}) : fail?.({ errMsg: 'no such file' })),
    accessSync: (p) => { if (!files.includes(p)) throw new Error('no such file'); },
    mkdirSync() {}, writeFileSync() {}, writeFile: ({ success }) => success?.({}), unlinkSync() {}, rmdirSync() {}, readdirSync: () => [], statSync: () => ({ isDirectory: () => false }),
  };
  const kept = new Map(Object.entries(store));
  const on = {};
  const base = {
    createCanvas: () => { if (first) { first = false; return main; } return document.createElement('canvas'); },
    createImage: () => new Image(),
    getSystemInfoSync: info, getWindowInfo: info, getSystemInfo: ({ success }) => success?.(info()), getFileSystemManager: () => file,
    getMenuButtonBoundingClientRect: () => ({ left: width - 97, top: 26, right: width - 10, bottom: 58, width: 87, height: 32 }),
    getStorageSync: (k) => kept.get(k) ?? '', setStorageSync: (k, v) => kept.set(k, v), removeStorageSync: (k) => kept.delete(k), getStorageInfoSync: () => ({ keys: Array.from(kept.keys()) }), clearStorageSync: () => kept.clear(),
    env: { USER_DATA_PATH: 'http://usr' }, vibrateShort() {}, vibrateLong() {}, getLaunchOptionsSync: () => ({ query: {} }), createWebAudioContext: () => new AudioContext(),
    loadFont: () => null, getOpenDataContext: () => ({ postMessage() {}, canvas: document.createElement('canvas') }), setPreferredFramesPerSecond() {},
  };
  // 分包：下載好之前讀不到裡面的檔案。pack：ok 馬上好、late 十五秒（有進度）、flaky 前兩次失敗、gone 一直失敗、none 舊版平台（拿到整包，沒有這個功能）
  const here = new Set();
  const asked = [];
  const parts = (JSON.parse(read('game.json'))[api === 'wx' ? 'subpackages' : 'subPackages'] ?? []);
  const shut = (p) => pack !== 'none' && parts.some((q) => String(p).startsWith(q.root) && !here.has(q.name));
  const guard = (f, bad) => (o) => (shut(o.filePath ?? o.path) ? setTimeout(() => o.fail?.({ errMsg: bad }), 0) : f(o));
  file.readFile = guard(file.readFile, 'no such file');
  file.access = guard(file.access, 'no such file');
  if (pack !== 'none') base.loadSubpackage = ({ name, success, fail }) => {
    asked.push(name);
    const n = asked.filter((x) => x === name).length;
    const root = parts.find((p) => p.name === name)?.root;
    const mode = globalThis.__mini.pack ?? pack;
    const bad = !root || mode === 'gone' || (mode === 'flaky' && n < 3);
    const on = [];
    const wait = mode === 'late' ? 15000 : 60;
    for (let i = 1; !bad && i < 10; i++) setTimeout(() => on.forEach((f) => f({ progress: i * 10, totalBytesWritten: i * 1000, totalBytesExpectedToWrite: 10000 })), (wait * i) / 10);
    setTimeout(() => {
      if (bad) return fail?.({ errMsg: 'loadSubpackage:fail' });
      here.add(name);
      // 平台下載好會自己執行分包的入口
      requireFrom('')(`./${root}game.js`);
      globalThis.__packs?.(name);
      success?.({ errMsg: 'loadSubpackage:ok' });
    }, wait);
    return { onProgressUpdate: (f) => on.push(f) };
  };
  const sound = globalThis.tt ?? {};
  if (api === 'tt') {
    delete base.createWebAudioContext;
    delete base.getMenuButtonBoundingClientRect;
    base.getMenuButtonLayout = sound.getMenuButtonLayout;
    for (const k of ['getAudioContext', 'createInnerAudioContext']) if (sound[k]) base[k] = sound[k];
  }
  delete globalThis.tt;
  for (const k of ['Show', 'Hide', 'AppShow', 'AppHide', 'Error', 'UnhandledRejection', 'TouchStart', 'TouchMove', 'TouchEnd', 'TouchCancel', 'WindowResize', 'DeviceOrientationChange', 'AccelerometerChange', 'NetworkStatusChange', 'AudioInterruptionBegin', 'AudioInterruptionEnd', 'MemoryWarning', 'KeyboardInput', 'KeyboardConfirm', 'KeyboardComplete']) {
    base[`on${k}`] = (f) => (on[`on${k}`] ??= []).push(f);
    base[`off${k}`] = () => {};
  }
  const unknown = new Set();
  G[api] = new Proxy(base, {
    get: (t, k) => {
      if (k in t || typeof k !== 'string') return t[k];
      unknown.add(k);
      return undefined;
    },
  });
  if (api === 'tt') G.tt.getSystemInfoSync = info;
  for (const [dom, name] of [['touchstart', 'onTouchStart'], ['touchmove', 'onTouchMove'], ['touchend', 'onTouchEnd'], ['touchcancel', 'onTouchCancel']]) {
    main.addEventListener(dom, (e) => {
      e.preventDefault();
      const copy = (l) => Array.from(l).map((t) => ({ identifier: t.identifier, clientX: t.clientX, clientY: t.clientY, pageX: t.clientX, pageY: t.clientY, force: 1 }));
      for (const f of on[name] ?? []) f({ touches: copy(e.touches), changedTouches: copy(e.changedTouches), timeStamp: e.timeStamp });
    }, { passive: false });
  }
  Object.defineProperty(window, '__trial', { configurable: true, get: () => G.__trial });
  window.__mini = { unknown, kept, asked, here, fire: (name) => (on[name] ?? []).forEach((f) => f({})) };
  requireFrom('')('./game.js');
}
