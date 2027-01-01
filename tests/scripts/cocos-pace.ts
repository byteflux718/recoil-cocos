// 每張畫面要多久：同一包裡的幾關，各按著開火、慢慢轉一圈，量「算」和「畫」的時間、一格送出幾次繪圖指令。
// 用法：node scripts/cocos-pace.ts <包> [關卡，逗號分開，預設 2-1,2-3,3-1,3-2,3-3；3-6@20 是從第 20 秒開始量] [尺寸] [幾格]
// 執行機沒有顯示卡，「畫」是用處理器畫的時間，比真的手機慢很多，只能拿來互相比較；像素比例固定 1。
import { levelsDone, rig } from './cocos-rig.ts';
import { idOf } from './cocos-codes.ts';
type W = any;
const [, , dir, which = '2-1,2-3,3-1,3-2,3-3', view = '390x844', count = '300'] = process.argv as unknown as string[];
const counter = `(() => { window.__draws = 0; for (const c of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) if (c) for (const k of ['drawElements', 'drawArrays']) { const f = c.prototype[k]; c.prototype[k] = function (...a) { window.__draws++; window.__gl = this; return f.apply(this, a); }; } })()`;
const g = await rig({ dir: dir!, engine: 'chromium', view, store: { gift: '1', progress: levelsDone(49) }, script: counter });
const f = g.f!;
for (let i = 0; i < 100 && !(await g.run(() => (window as W).__trial.more?.ready ?? true)); i++) {
  await g.frames(6);
  await new Promise((r) => setTimeout(r, 50));
}
interface Pace { calc: number[]; draw: number[]; calls: number }
const out: Record<string, Pace> = {};
for (const [id, skip] of which.split(',').map((q) => [idOf(q.split('@')[0]!), Number(q.split('@')[1] ?? 0)] as const)) {
  await g.run((l) => (window as W).__trial.startLevel(l), id);
  await g.until('playing', 60);
  // 先跳到第幾秒：水母、敵人都出來了才量。這段時間不畫，船也不會受傷；升級的卡片直接選第一張
  for (let s = 0; s < skip * 2; s++) {
    await g.run(() => { (window as W).__trial.world.player.invuln = 9; });
    await g.frames(30);
    if ((await g.run(() => (window as W).__trial.phase)) === 'picking') await g.press('card1', 40);
  }
  // 塗鴉本：先把線畫滿，每一段都不會變舊，量最壞的情況
  await g.run(() => {
    const c = (window as W).__trial.world.crayon;
    if (!c) return;
    const line = Array.from({ length: 130 }, (_, i) => ({ at: 'bar', x: 60 + (i % 44) * 20, y: 90 + Math.floor(i / 44) * 170, x1: 80 + (i % 44) * 20, y1: 90 + Math.floor(i / 44) * 170 + (i % 2) * 6, r: 5, life: 4, hard: true, line: 1, no: i }));
    for (const s of line) Object.defineProperty(s, 'age', { get: () => 1, set: () => {} });
    Object.defineProperty(c, 'strokes', { get: () => line, set: () => {} });
  });
  const r: Pace = { calc: [], draw: [], calls: 0 };
  out[id] = r;
  await f.down(g.width / 2, g.height / 2);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    await f.move(g.width / 2 + Math.cos(a) * 60, g.height / 2 + Math.sin(a) * 60);
    await g.settle();
    const q = await g.run((n) => {
      const w = window as W;
      const calc: number[] = [];
      const draw: number[] = [];
      let calls = 0;
      // 測試的時鐘是假的，這裡要真的時間
      const clock = () => Performance.prototype.now.call(performance);
      const px = new Uint8Array(4);
      for (let k = 0; k < n; k++) {
        w.__trial.world.player.invuln = 9;
        const t = clock();
        w.__frames(1, false);
        calc.push(clock() - t);
      }
      for (let k = 0; k < 3; k++) {
        const c = w.__draws;
        const t = clock();
        w.__frames(1, true);
        w.__gl.readPixels(0, 0, 1, 1, w.__gl.RGBA, w.__gl.UNSIGNED_BYTE, px);
        draw.push(clock() - t);
        calls += (w.__draws - c) / 3;
      }
      return { calc, draw, calls };
    }, Math.round(Number(count) / 10));
    r.calc.push(...q.calc);
    r.draw.push(...q.draw);
    r.calls += q.calls / 10;
  }
  await f.up(g.width / 2, g.height / 2);
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const at = (a: number[], k: number) => [...a].sort((x, y) => x - y)[Math.floor(a.length * k)]!;
for (const [id, { calc, draw, calls }] of Object.entries(out)) console.log(`${view} ${id}　算：平均 ${mean(calc).toFixed(2)} ms，95% ${at(calc, 0.95).toFixed(2)} ms　畫：中位 ${at(draw, 0.5).toFixed(1)} ms　一格 ${calls.toFixed(0)} 次`);
if (g.problems.length) console.log(g.problems.slice(0, 5));
await g.close();
