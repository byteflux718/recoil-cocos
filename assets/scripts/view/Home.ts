import { Node } from 'cc';
import { LANGS, lang, t } from '../lang/index';
import { Button, C, column, enter, group, picture, primary, row, second, Still, tween, Words } from './kit';
import type { Box } from './layout';
import { clampMin, type Stage } from './stage';

/** 首頁。位置照 index.html 和 style.css 的 #title */
export class Home {
  readonly root: Node;
  /** 船示範的範圍 */
  readonly show: Box;
  private logo: Node;
  private push = 0;

  constructor(parent: Node, s: Stage, now: string, tap: { map(): void; none(): void; settings(): void }) {
    this.root = group('home', parent);
    const { root } = this;
    const say = t().home;
    const { logo } = LANGS[lang()];
    const { w, h, narrow, flat } = s;
    const { page } = s.room;
    const low = h <= 350 && flat;
    const size = low ? 54 : flat ? 72 : w <= 350 ? 58 : clampMin(76, Math.min(w, h) * 0.15, 148);
    const line = size * 1.05;

    // 標題三個字各歪各的
    this.logo = group('logo', root);
    ([[-1, 5, 0], [0, -3.5, 0.05], [1, 3, -0.03]] as const).forEach(([at, turn, drop], i) => {
      const n = picture(logo[i]!, this.logo);
      n.setPosition(at * 1.084 * size, -drop * size);
      n.angle = turn;
      n.setScale(size / 100, size / 100, 1);
      enter(n, 0.05 + i * 0.08, { dy: -70, k: 1.25, t: 0.5, easing: 'bounceOut' });
    });
    const lead = new Words(say.lead, low ? 18 : clampMin(20, Math.min(w, h) * 0.03, 27), root, { line: 3 });

    const [bw, bh] = flat ? [290, 78.8] : [narrow ? Math.min(220, w - 48) : 300, 84.8];
    const space = flat ? 9 : 12;
    const play = primary('play', '', root, tap.map, bh, bw);
    play.put(column([new Words(say.play, 27, play.face, { tint: C.out, line: 0 }), new Words(now, 16, play.face, { tint: C.out, line: 0 })], -4), 1.5);
    const half = (bw - space) / 2;
    const [r1, r2, fs] = flat ? [44, 46, 17] : [52, 54, 18];
    const four = [
      second('endless', say.endless, root, tap.none, fs, half, r1), second('daily', say.daily, root, tap.none, fs, half, r1),
      new Button('ship', root, 'btn', half, r2, tap.none), second('settings', say.settings, root, tap.settings, fs, half, r2),
    ];
    const ship = four[2]!;
    const hull = picture('hull', ship.face);
    hull.setScale(42 / 66, 42 / 66, 1);
    ship.put(row([new Still(hull, 36, 36), new Words(say.ship, fs, ship.face)], 8), 2);
    const menu = [play, ...four];

    if (flat) {
      const top = page.top + (low ? 10 : 26);
      const left = page.left + 36;
      const gap = low ? 8 : 14;
      const head = line + (low ? 6 : 12) + lead.h;
      const foot = bh + (low ? 8 : 10) + r1 + space + r2;
      const spare = Math.max(0, (h - top - (low ? 8 : 20) - head - gap - foot) / 2);
      this.logo.setPosition(left + 1.584 * size - size * 0.042, -(top + line / 2));
      lead.at(left, top + line + (low ? 6 : 12));
      const y = top + head + gap + spare;
      this.menu(four, play, left, y, bw, low ? 8 : 10, space, r1);
      const avail = w - left - page.right - 24 - 20;
      const col = Math.max(w <= 700 ? 290 : 300, avail / 2.2);
      const x = left + col + 20;
      this.show = { x, y: page.top + 26, w: Math.max(80, w - page.right - 24 - x), h: h - page.top - 46 };
    } else {
      const top = page.top + h * 0.07;
      this.logo.setPosition(w / 2, -(top + line / 2));
      lead.at((w - lead.w) / 2, top + line + 12);
      let y = h - page.bottom - h * 0.05;
      // 操作說明：手機直向放不下，改在第 1 關教
      if (!narrow) {
        const pairs = s.touch ? say.touch : say.mouse;
        const keys = row(pairs.map(([a, b]) => row([new Words(a!, 16, root, { tint: C.pop }), new Words(b!, 16, root)], 9)), 30);
        y -= keys.h;
        keys.at((w - keys.w) / 2, y);
        y -= 20;
      }
      const all = bh + 12 + r1 + space + r2;
      y -= all;
      this.menu(four, play, (w - bw) / 2, y, bw, 12, space, r1);
      const from = top + line + 12 + lead.h;
      const wide = Math.min(760, w - 48);
      this.show = { x: (w - wide) / 2, y: from, w: wide, h: Math.max(130, y - from) };
    }
    enter(lead.node, 0.3, { dy: 14, t: 0.25, easing: 'quartOut' });
    menu.forEach((b, i) => enter(b.node, 0.2 + i * 0.05, { dy: 40, k: 0.8, t: 0.36 }));
    // 主要按鈕隔一陣子輕輕跳一下
    const { face } = play;
    face.name = 'face';
    tween(play.node).delay(2.4).repeatForever(tween(play.node).by(0.12, { angle: 1.4 }).by(0.2, { angle: -2.8 }).by(0.12, { angle: 1.4 }).delay(3.4)).start();
  }
  private menu(four: Button[], play: Button, x: number, y: number, w: number, gap: number, space: number, r1: number): void {
    play.at(x, y);
    const y1 = y + play.h + gap;
    const right = x + w - four[1]!.w;
    four[0]!.at(x, y1);
    four[1]!.at(right, y1);
    four[2]!.at(x, y1 + r1 + space);
    four[3]!.at(right, y1 + r1 + space);
  }

  /** 示範的船開槍，標題也跟著被往後推 */
  kick(aim: number): void {
    this.push -= Math.cos(aim) * 9;
  }
  update(dt: number): void {
    this.push *= Math.exp(-9 * dt);
    const p = this.logo.position;
    this.logo.setPosition(p.x + this.push - this.shown, p.y);
    this.shown = this.push;
  }
  private shown = 0;
}
