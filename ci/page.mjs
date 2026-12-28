// 打包後修正 Cocos 產生的網頁
const guard = () => {
  // 沒有勾選 WebGL 2，Cocos 打包網頁版時還是會帶進來並優先使用。
  // 在 iPhone 模擬器裡，它第一次畫圖就讓瀏覽器的繪圖程序當掉；WebGL 1 正常，所以讓引擎以為沒有 WebGL 2
  globalThis.WebGL2RenderingContext = undefined;
  // 手機切到背景或記憶體不足時，瀏覽器可能中斷 WebGL。Cocos 不會恢復，畫面會一直空白，所以重新載入。
  // 事件不會往上傳，要用捕捉的方式聽；引擎第一次畫圖時就可能發生，所以要比引擎早執行
  document.addEventListener('webglcontextlost', () => {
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
 * 開啟時用哪一種語言。遊戲還沒載入，所以這裡重寫一份；規則和 assets/scripts/prefs.ts 相同，自動測試會比對。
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
/** 網頁的載入畫面。位置和顏色跟 view/Loading.ts 一樣；進度照已經收到的檔案大小算 */
const boot = (sizes, share) => {
  const box = document.getElementById('boot');
  const all = Object.values(sizes).reduce((a, b) => a + b, 0);
  const got = new Set();
  const fill = box.querySelector('i');
  const ship = box.querySelector('.ship');
  const show = () => {
    const k = share * Array.from(got).reduce((a, p) => a + sizes[p], 0) / all;
    fill.style.width = `${Math.max(16, 210 * k)}px`;
    ship.style.left = `${210 * k}px`;
  };
  const base = new URL('.', document.baseURI).href;
  const note = (list) => {
    for (const e of list) {
      const p = e.name.split(/[?#]/)[0].replace(base, '');
      if (p in sizes) got.add(p);
    }
    show();
  };
  try {
    new PerformanceObserver((l) => note(l.getEntries())).observe({ type: 'resource', buffered: true });
  } catch (e) { /* 舊的瀏覽器：進度條不動，其他照常 */ }
  show();
  // 引擎要開始畫圖時才收掉，中間不會露出空白
  addEventListener('recoil-ready', () => box.remove(), { once: true });
};
const CSS = `html,body,#GameDiv,#Cocos3dGameContainer,#GameCanvas{background:#2a2163}
#boot{position:fixed;inset:0;background:#2a2163;z-index:9;overflow:hidden}
#boot>div{position:absolute;left:50%;top:44%;width:0;height:0;transform:scale(min(calc(100vw / 390px),calc(100vh / 560px),1.6))}
#boot .title{position:absolute;left:-134px;top:-120px;width:268px;height:120px}
#boot .bar{position:absolute;left:-109px;top:50px;width:210px;height:16px;border:4px solid #160f2e;border-radius:12px;background:#4b4180}
#boot i{display:block;height:16px;width:16px;border-radius:8px;background:#ffd23f}
#boot .ship{position:absolute;top:-44px;left:0;width:48px;height:40.7px;margin-left:-24px}
#boot i,#boot .ship{transition:width .15s,left .15s}`;
export const fixPage = (html, sizes) => {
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
<!--own--><div id="boot"><div><img class="title" alt=""><div class="bar"><i></i><img class="ship" src="boot/ship.png" alt=""></div></div></div>
<script>(() => { const l = recoilLang(); document.documentElement.lang = l === 'hant' ? 'zh-Hant' : 'zh-Hans'; document.title = l === 'hant' ? '後座力' : '后坐力'; document.querySelector('#boot .title').src = 'boot/title-' + l + '.png'; })();
(${boot})(${JSON.stringify(sizes)}, 0.7)</script><!--/own-->`)
    .replace(/\/\*own\*\/.*?\/\*end\*\//g, '')
    .replace("System.import('./index.js')", "/*own*/System.import('cc').then((cc) => cc.game.onPostProjectInitDelegate.add(() => dispatchEvent(new Event('recoil-ready'))));/*end*/System.import('./index.js')");
  if (!out.includes('recoil-ready\'')) throw new Error('網頁的內容和預期不同');
  return out;
};
