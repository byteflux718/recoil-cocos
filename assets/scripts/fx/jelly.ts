import { clamp } from '../sim/rules';

/** 只用到畫布的這兩個動作；Cocos 版把它們記下來，換成節點的旋轉和縮放 */
export interface G { rotate(a: number): void; scale(x: number, y: number): void }

/** 彈一下：t 是開始後幾秒，回傳 1 → 負 → 0 的阻尼振動 */
export const boing = (t: number): number => (t > 0.5 ? 0 : Math.exp(-11 * t) * Math.cos(27 * t));
/** 沿 a 方向伸縮，和物件本身的朝向無關：擠壓與拉伸都用它 */
export function squash(g: G, a: number, along: number, across: number): void {
  g.rotate(a);
  g.scale(along, across);
  g.rotate(-a);
}

/** 船的擠壓拉伸：開火、撞牆、急煞、急轉都推它一下，之後自己彈回來 */
export class Jelly {
  private a = 0;
  private k = 0;
  private t = 9;

  /** 沿 a 方向壓扁 k（負的是拉長）；比正在進行的小就忽略 */
  poke(a: number, k: number): void {
    if (Math.abs(k) < Math.abs(this.k * boing(this.t)) * 0.8) return;
    this.a = a;
    this.k = k;
    this.t = 0;
  }
  step(dt: number): void {
    this.t += dt;
  }
  reset(): void {
    this.t = 9;
  }
  /** 套用到畫布；run 是沿行進方向拉長的程度 */
  apply(g: G, soft: number, heading: number, run: number): void {
    const s = clamp(this.k * boing(this.t) * soft, -0.4, 0.4);
    if (run > 0.005) squash(g, heading, 1 + run * soft, 1 - run * soft * 0.6);
    if (Math.abs(s) > 0.004) squash(g, this.a, 1 - s, 1 + s * 0.8);
  }
}

