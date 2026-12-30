// 挑戰模式換波時會不會卡一下：每一波換背景的那幾格，引擎算了多久（不含畫圖）。用法：node scripts/cocos-hitch.ts <網頁版> <尺寸>
import { levelsDone, rig } from './cocos-rig.ts';
type W = any;
const [, , dir, view] = process.argv as unknown as string[];
const g = await rig({ dir: dir!, engine: 'chromium', view: view!, store: { progress: levelsDone(9) } });
await g.frames(30);
await g.press('endless');
await g.until('playing', 60);
const list = await g.run(() => {
  const w = window as W;
  const t = w.__trial;
  // 遊戲裡的 performance.now 是假的時鐘，Date 是真的
  const cost = (n: number): number[] => Array.from({ length: n }, () => { const a = Date.now(); w.__frames(1, false); return Date.now() - a; });
  t.world.player.invuln = 1e9;
  const out: string[] = [];
  const calm = cost(60);
  out.push(`平常每格 ${(calm.reduce((a, b) => a + b, 0) / 60).toFixed(1)} ms，最多 ${Math.max(...calm)}`);
  for (let k = 0; k < 10; k++) {
    const from = t.world.wave;
    Object.assign(t.world, { waveT: 0, enemies: [], enemyShots: [], boss: null });
    const all: number[] = [];
    // 一波至少有好幾秒，背景會趁這時候先準備
    const calm = Math.max(...cost(240));
    Object.assign(t.world, { waveT: 0, enemies: [], enemyShots: [], boss: null });
    while (t.world.wave === from && all.length < 400) all.push(...cost(1));
    all.push(...cost(40));
    out.push(`第 ${t.world.wave} 波 ${t.scene}：最久的三格 ${all.sort((a, b) => b - a).slice(0, 3).join('、')} ms；換波前準備時最久 ${calm} ms`);
  }
  return out;
}) as string[];
console.log(view, list.join('\n'));
await g.close();
