// 兩版對照用的時鐘。放進網頁裡執行，所以不能用到外面的東西
type W = any;
/**
 * 換掉時鐘：平常照真的畫面跑，切到手動之後一次前進一格，每格都是六十分之一秒。
 * 執行機沒有顯示卡，WebGL 每張圖要算很久：手動時只有最後一格真的畫；draw 是 false 時完全不畫。
 */
export const fakeClock = (draw: boolean): void => {
  const w = window as W;
  let on = draw;
  // 只拍一次的貼圖（洋流的水道）剛好碰到不畫的那幾格就會是空的，所以每張貼圖的前 60 次一定畫；黑暗每格都拍，之後照樣跳過
  let once = false;
  const times = new WeakMap<object, number>();
  for (const c of [w.WebGLRenderingContext, w.WebGL2RenderingContext]) if (c) {
    const bind = c.prototype.bindFramebuffer;
    c.prototype.bindFramebuffer = function (this: W, target: number, map: object | null) {
      const n = map ? (times.get(map) ?? 0) + 1 : 99;
      if (map) times.set(map, n);
      once = draw && n < 60;
      bind.call(this, target, map);
    };
    for (const k of ['drawElements', 'drawArrays']) {
      const f = c.prototype[k];
      c.prototype[k] = function (this: W, ...a: W[]) { if (on || once) f.apply(this, a); };
    }
  }
  // main 版用 2D 畫布，不畫的時候也一起關掉
  if (!draw) for (const k of ['fill', 'stroke', 'fillRect', 'drawImage', 'fillText', 'strokeText']) {
    const f = w.CanvasRenderingContext2D.prototype[k];
    w.CanvasRenderingContext2D.prototype[k] = function (this: W, ...a: W[]) { if (!hand) f.apply(this, a); };
  }
  const raf = w.requestAnimationFrame.bind(w);
  const real = performance.now.bind(performance);
  let now = 0;
  let last = real();
  let hand = false;
  let id = 0;
  let list = new Map<number, (t: number) => void>();
  // main 版的進場動畫是 CSS，也要跟著這個時鐘走
  const css = new Map<Animation, number>();
  const run = (ms: number) => {
    now += ms;
    const go = list;
    list = new Map();
    for (const f of go.values()) f(now);
    if (!hand) return;
    for (const a of document.getAnimations()) {
      const t = (css.get(a) ?? -ms) + ms;
      if (!css.has(a)) a.pause();
      css.set(a, t);
      const end = Number(a.effect!.getComputedTiming().endTime);
      if (t >= end) a.finish();
      else a.currentTime = t;
    }
  };
  const auto = () => {
    if (hand) return;
    const t = real();
    run(t - last);
    last = t;
    raf(auto);
  };
  raf(auto);
  performance.now = () => now;
  w.requestAnimationFrame = (f: (t: number) => void) => (list.set(++id, f), id);
  w.cancelAnimationFrame = (n: number) => list.delete(n);
  w.__hand = () => {
    hand = true;
    // 兩版的亂數從同一個種子開始，碎片和火花才會差不多
    let seed = 7;
    Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  };
  // 瀏覽器會把觸控移動留到下一個真的畫面才送出，等兩個畫面確定送到
  w.__settle = () => new Promise<void>((done) => raf(() => raf(() => done())));
  // 多一點點，Cocos 自己的 60 張限制才不會剛好跳過一格
  w.__frames = (n: number, show = n > 1) => {
    for (let i = 0; i < n; i++) {
      on = draw && show && i === n - 1;
      run(1000 / 60 + 0.001);
    }
    on = draw;
  };
};
