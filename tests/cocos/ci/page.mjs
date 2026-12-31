// 打包後修正 Cocos 產生的網頁
const guard = () => {
  // 沒有勾選 WebGL 2，Cocos 打包網頁版時還是會帶進來並優先使用。
  // 在 iPhone 模擬器裡，它第一次畫圖就讓瀏覽器的繪圖程序當掉；WebGL 1 正常，所以讓引擎以為沒有 WebGL 2
  globalThis.WebGL2RenderingContext = undefined;
  // 手機切到背景或記憶體不足時，瀏覽器可能中斷 WebGL。Cocos 不會恢復，畫面會一直空白，所以重新載入。
  // 事件不會往上傳，要用捕捉的方式聽；引擎第一次畫圖時就可能發生，所以要比引擎早執行
  document.addEventListener('webglcontextlost', (e) => {
    // 載入畫面自己的畫布收掉時不算
    if (e.target.id === 'boot') return;
    const key = 'recoil.reload';
    const old = JSON.parse(sessionStorage.getItem(key) ?? '[]').filter((t) => Date.now() - t < 120000);
    const again = () => {
      sessionStorage.setItem(key, JSON.stringify([...old, Date.now()]));
      location.reload();
    };
    if (old.length >= 3) {
      // 一直失敗就不要無限重來
      const b = document.createElement('button');
      b.textContent = globalThis.recoilLang() === 'hant' ? '畫面中斷了，點這裡重新開始' : '画面中断了，点这里重新开始';
      b.style.cssText = 'position:fixed;inset:0;margin:auto;width:280px;height:64px;font:bold 18px sans-serif;border:0;border-radius:16px;background:#ffd23f;color:#160f2e';
      b.onclick = () => { sessionStorage.removeItem(key); location.reload(); };
      document.body.append(b);
    } else if (document.visibilityState === 'visible') again();
    else document.addEventListener('visibilitychange', again, { once: true });
  }, true);
};
/**
 * 開啟時用哪一種語言。遊戲還沒載入，所以這裡重寫一份；規則和 assets/scripts/save/store.ts 相同，自動測試會比對。
 * 會變成文字放進網頁和小遊戲的包，不能用外面的東西。
 */
export const pick = (kept, system, other) => {
  try {
    const l = JSON.parse(kept || '{}').lang;
    if (l === 'hant' || l === 'hans') return l;
  } catch (e) { /* 內容壞了就當作沒存過 */ }
  const s = String(system || '').toLowerCase().replace(/_/g, '-');
  // 先看寫明的文字，再看地區：zh-Hans-HK 是簡體
  if (/^zh.*hant/.test(s)) return 'hant';
  if (/^zh.*hans/.test(s)) return 'hans';
  if (/^zh.*-(tw|hk|mo)/.test(s)) return 'hant';
  if (/^zh.*-(cn|sg|my)/.test(s)) return 'hans';
  return other;
};
/** 網頁的載入畫面：蓋在最上面的另一塊畫布，內容由 platform/loader.js 畫；進度照已經收到的檔案大小算 */
const boot = (sizes, share, atlas, tips, world, titles, logo) => {
  const c = document.getElementById('boot');
  const lang = globalThis.recoilLang();
  let paint = '';
  try { paint = JSON.parse(localStorage.getItem('recoil.progress')).paints.comet; } catch (e) { /* 沒有存檔，或還沒選過 */ }
  const size = () => ({ w: innerWidth, h: innerHeight, dpr: Math.min(3, devicePixelRatio || 1) });
  const fit = () => {
    const { w, h, dpr } = size();
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  };
  fit();
  addEventListener('resize', fit);
  // eslint-disable-next-line no-undef
  const loader = createLoader({
    atlas, tips, lang, paint, shared: false, clear: true, world, title: titles[lang], logo, size, room: () => ({ top: 0, left: 0 }),
    gl: () => c.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false }),
    now: () => performance.now(), raf: (f) => requestAnimationFrame(f), image: () => new Image(),
    canvas: (w, h) => Object.assign(document.createElement('canvas'), { width: Math.ceil(w), height: Math.ceil(h) }),
    gone: () => {
      removeEventListener('resize', fit);
      c.remove();
    },
  });
  globalThis.recoilLoader = loader;
  const all = Object.values(sizes).reduce((a, b) => a + b, 0);
  const got = new Set();
  const base = new URL('.', document.baseURI).href;
  const note = (list) => {
    for (const e of list) {
      const p = e.name.split(/[?#]/)[0].replace(base, '');
      if (p in sizes) got.add(p);
    }
    loader.set(share * Array.from(got).reduce((a, p) => a + sizes[p], 0) / all);
  };
  void loader.start();
  try {
    new PerformanceObserver((l) => note(l.getEntries())).observe({ type: 'resource', buffered: true });
  } catch (e) { /* 舊的瀏覽器：前半段不會動，其他照常 */ }
};
const CSS = `html,body,#GameDiv,#Cocos3dGameContainer,#GameCanvas{background:#2a2163}
#boot{position:fixed;inset:0;width:100%;height:100%;z-index:9;pointer-events:none}`;
const slim = (js) => js.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*(?!own|end)[\s\S]*?\*\//g, '').replace(/^\s+/gm, '');
/** look：載入畫面要的程式、圖和文字，直接放在網頁裡，第一個畫面才會馬上出現 */
export const fixPage = (html, sizes, look) => {
  const own = /<!--own-->[\s\S]*?<!--\/own-->\n?/g;
  const out = html
    // 重做一次時先拿掉上次加的
    .replace(own, '').replace(/<script id="guard">.*?<\/script>\n/s, '')
    // 官方範本裡有瀏覽器不認得的 minimal-ui，會在主控台報錯
    .replace(',minimal-ui=true', '')
    .replace(/<title>.*?<\/title>/, '<title>後座力</title>')
    .replace('</head>', () => `<!--own--><style>${CSS}</style>
<script>globalThis.recoilLang = () => { let kept = ''; try { kept = localStorage.getItem('recoil.prefs'); } catch (e) {} return (${pick})(kept, (navigator.languages || []).find((l) => /^zh/i.test(l)) || navigator.language, 'hant'); };
(${guard})()</script><!--/own-->
</head>`)
    .replace('<body>', () => `<body>
<!--own--><canvas id="boot"></canvas>
<script>(() => { const l = recoilLang(); document.documentElement.lang = l === 'hant' ? 'zh-Hant' : 'zh-Hans'; document.title = l === 'hant' ? '後座力' : '后坐力'; })();
${slim(look.code)}
(${slim(String(boot))})(${[sizes, 0.7, look.atlas, look.tips, look.world, look.titles, look.logo].map((v) => JSON.stringify(v)).join(', ')})</script><!--/own-->`)
    .replace(/\/\*own\*\/.*?\/\*end\*\//g, '');
  if (!out.includes('id="boot"')) throw new Error('網頁的內容和預期不同');
  return out;
};
