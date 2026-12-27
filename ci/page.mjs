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
      b.textContent = '畫面中斷了，點這裡重新開始';
      b.style.cssText = 'position:fixed;inset:0;margin:auto;width:280px;height:64px;font:bold 18px sans-serif;border:0;border-radius:16px;background:#ffd23f;color:#160f2e';
      b.onclick = () => { sessionStorage.removeItem(key); location.reload(); };
      document.body.append(b);
    } else if (document.visibilityState === 'visible') again();
    else document.addEventListener('visibilitychange', again, { once: true });
  }, true);
};
export const fixPage = (html) => html
  // 官方範本裡有瀏覽器不認得的 minimal-ui，會在主控台報錯
  .replace(',minimal-ui=true', '')
  .replace(/<title>.*?<\/title>/, '<title>後座力：反方向</title>')
  .replace(/<script id="guard">.*?<\/script>\n/s, '')
  .replace('</head>', () => `<script id="guard">(${guard})()</script>\n</head>`);
