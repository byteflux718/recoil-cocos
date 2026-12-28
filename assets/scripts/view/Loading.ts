import { Node } from 'cc';
import { LANGS, lang } from '../lang/index';
import { C, group, has, Pen, picture } from './kit';

/**
 * 載入圖片時的畫面：遊戲名稱、進度條、沿著進度條飛的小船。
 * 引擎還沒好之前，同樣的畫面由 platform/boot/first-screen.js（小遊戲）和 ci/page.mjs（網頁）畫，位置和顏色要一樣。
 * 那一段走到 START，剩下的在這裡走完。
 */
export const START = 0.7;
const BAR = { w: 210, h: 16 };
export class Loading {
  readonly root: Node;
  private body: Node;
  private bar: Pen;
  private ship: Node | null = null;
  private k = 0;
  constructor(parent: Node, w: number, h: number) {
    this.root = group('loading', parent);
    this.root.setPosition(-w / 2, h / 2);
    this.body = group('body', this.root);
    const k = Math.min(w / 390, h / 560, 1.6);
    this.body.setPosition(w / 2, -h * 0.44);
    this.body.setScale(k, k, 1);
    this.bar = new Pen(this.body, 'bar');
    this.bar.zoom = k;
    this.set(0);
  }
  /** 標題和船也是圖片，最先載入，好了就放上來 */
  pieces(): void {
    if (this.ship || !LANGS[lang()].logo.every(has) || !has('hull')) return;
    const size = 76;
    ([[-1, 5, 0], [0, -3.5, 0.05], [1, 3, -0.03]] as const).forEach(([at, turn, drop], i) => {
      const n = picture(LANGS[lang()].logo[i]!, this.body);
      n.setPosition(at * 1.084 * size, 60 - drop * size);
      n.angle = turn;
      n.setScale(size / 100, size / 100, 1);
    });
    this.ship = picture('hull', this.body);
    this.ship.setScale(48 / 66, 48 / 66, 1);
    this.set(this.k);
  }
  /** 這一段的進度，0 到 1 */
  set(part: number): void {
    this.k = Math.max(this.k, Math.min(1, part));
    const k = START + (1 - START) * this.k;
    const { w, h } = BAR;
    const x = -w / 2;
    const y = 62 - h / 2;
    this.bar.clear();
    this.bar.round(x - 4, y - 4, w + 8, h + 8, h / 2 + 4).fill(C.out);
    this.bar.round(x, y, w, h, h / 2).fill('#4b4180');
    this.bar.round(x, y, Math.max(h, w * k), h, h / 2).fill(C.pop);
    this.ship?.setPosition(x + w * k, -(y - 24));
  }
}
