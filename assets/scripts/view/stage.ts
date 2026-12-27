import { Node, ParticleSystem2D, tween, Tween, v2 } from 'cc';
import type { Room } from './device';
import type { ArtName } from './art';
import { alpha, C, color, enter, frameOf, group, panel, picture, stretch, Words } from './kit';

/** 這個畫面多大、要留多少邊、屬於哪一種版面。分界和 style.css 的 @media 相同 */
export interface Stage {
  w: number;
  h: number;
  room: Room;
  touch: boolean;
  /** 手機直向 */
  narrow: boolean;
  /** 手機橫向 */
  flat: boolean;
}
export const stageOf = (w: number, h: number, room: Room, touch: boolean): Stage => ({ w, h, room, touch, narrow: w <= 520, flat: h <= 520 && w > h });
export const clampMin = (lo: number, v: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** 蓋住整個畫面的半透明底 */
export function dim(parent: Node, s: Stage, a: number): Node {
  const n = picture('white', parent, C.cover);
  n.setScale(s.w / 8, s.h / 8, 1);
  alpha(n, a);
  return n;
}

/** 畫面下方跳出來的一句話，過一下自己收掉 */
export class Toast {
  readonly root: Node;
  private left = 0;
  constructor(parent: Node) {
    this.root = group('toast', parent);
  }
  say(text: string, s: Stage, seconds = 1.8): void {
    this.root.destroyAllChildren();
    this.root.removeAllChildren();
    const size = s.flat ? 16 : 17;
    const face = group('note', this.root);
    const max = s.w - 28 - 44;
    const back = panel('note', face, 23);
    const words = new Words(text, size, face, { tint: C.pop, max });
    const w = words.w + 44;
    const h = words.h + 25;
    stretch(back, w, h);
    words.at(-words.w / 2, -words.h / 2 - 1.5);
    face.setPosition(s.w / 2, -(s.h - s.room.page.bottom - (s.flat ? 6 : 14) - h / 2));
    enter(face, 0, { dy: 26, k: 0.7, t: 0.28 });
    this.left = seconds;
  }
  update(dt: number): void {
    if (this.left <= 0 || (this.left -= dt) > 0) return;
    this.clear();
  }
  clear(): void {
    this.left = 0;
    this.root.destroyAllChildren();
    this.root.removeAllChildren();
  }
}

const BANKS: readonly (readonly [ArtName, string])[] = [['bank-0', '#2f256b'], ['bank-1', '#352a76'], ['bank-2', '#3b3080']];
/** 換頁：三層雲海漲上來蓋住畫面，換好之後退下去 */
export class Clouds {
  readonly root: Node;
  busy = false;
  private layers: Node[];
  private k = { v: 0 };
  private s: Stage | null = null;
  constructor(parent: Node) {
    this.root = group('clouds', parent);
    this.layers = BANKS.map(([art, tint]) => {
      const n = group('layer', this.root);
      picture('white', n, tint);
      picture(art, n);
      picture(art, n);
      return n;
    });
    this.root.active = false;
  }
  resize(s: Stage): void {
    this.s = s;
    for (const [i, n] of this.layers.entries()) {
      const k = Math.max(1, Math.min(2, s.w / 700));
      const [fill, a, b] = n.children as [Node, Node, Node];
      fill.setPosition(-60, -30 * k);
      fill.setScale((s.w + 120) / 8, (s.h + 200) / 8, 1);
      const shift = -i * 70 * k;
      a.setScale(k, k, 1);
      a.setPosition(shift, 0);
      b.setScale(-k, k, 1);
      b.setPosition(shift + 1760 * k, 0);
    }
  }
  /** 蓋滿的那一刻呼叫 swap */
  pass(swap: () => void): void {
    if (this.busy) return;
    this.busy = true;
    this.root.active = true;
    const { k } = this;
    k.v = 0;
    this.place();
    Tween.stopAllByTarget(k);
    const onUpdate = () => this.place();
    tween(k).to(0.3, { v: 1 }, { easing: 'quadIn', onUpdate }).call(swap).delay(0.05).call(() => (this.busy = false))
      .to(0.42, { v: 0 }, { easing: 'cubicInOut', onUpdate }).call(() => (this.root.active = false)).start();
  }
  private place(): void {
    const { h } = this.s!;
    // 遠的先到、近的後到，退的時候反過來
    this.layers.forEach((n, i) => {
      const far = 1 + (2 - i) * 0.22;
      n.setPosition(0, -(h + 70 - Math.min(1.12, this.k.v * far * 1.12) * (h + 150)));
    });
  }
}

/** 一把紙花或星星：只有過關這種時刻才用。tints 每種顏色一組 */
export function toss(parent: Node, art: ArtName, x: number, y: number, tints: readonly string[], o: { count: number; speed: number; size: number; life: number; angle?: number; spread?: number; wide?: number; fall?: number }): void {
  for (const tint of tints) {
    const n = group('toss', parent);
    n.setPosition(x, -y);
    const p = n.addComponent(ParticleSystem2D);
    p.custom = true;
    p.spriteFrame = frameOf(art);
    p.totalParticles = o.count;
    p.duration = 0.08;
    p.emissionRate = o.count / 0.08;
    p.life = o.life;
    p.lifeVar = o.life * 0.3;
    p.angle = o.angle ?? 90;
    p.angleVar = o.spread ?? 180;
    p.speed = o.speed;
    p.speedVar = o.speed * 0.45;
    p.gravity = v2(0, -(o.fall ?? 500));
    p.posVar = v2(o.wide ?? 0, 0);
    p.startSize = o.size;
    p.startSizeVar = o.size * 0.3;
    p.endSize = o.size * 0.5;
    p.endSizeVar = 0;
    p.startSpinVar = 180;
    p.endSpinVar = 720;
    p.startColor = color(tint);
    p.endColor = color(tint);
    p.startColorVar = p.endColorVar = color('#00000000');
    p.autoRemoveOnFinish = true;
    p.resetSystem();
  }
}
