import { Node, UIOpacity } from 'cc';
import { LEVELS, type LevelRecord, type LevelResult } from '../sim/campaign';
import { MAX_LEVEL, isUpgrade, type CardId, type UpgradeId, type Upgrades } from '../sim/upgrades';
import { endOf, hintOf, starOf, t, titleOf } from '../lang/index';
import { alpha, Button, C, column, enter, gap, ghost, group, type Item, paint, panel, picture, primary, row, second, Still, stretch, tween, Tween, Words } from './kit';
import { clampMin, dim, toss, type Stage } from './stage';

/** 由上往下排，整組放在畫面正中間。回傳最上面的 y */
function stack(s: Stage, items: readonly Item[], space: number): void {
  const all = column(items, space);
  const { page } = s.room;
  all.at(page.left + (s.w - page.left - page.right - all.w) / 2, page.top + Math.max(4, (s.h - page.top - page.bottom - all.h) / 2));
}
const title = (value: string, size: number, parent: Node, tint: string, turn: number, line: number, lh?: number): Words => {
  const w = new Words(value, size, parent, { tint, line, lh });
  w.node.angle = turn;
  return w;
};
/** 目前擁有的強化：圖示加等級 */
function chips(u: Upgrades, parent: Node): Item {
  const list = (Object.keys(MAX_LEVEL) as UpgradeId[]).filter((id) => u[id] > 0).map((id) => {
    const n = group('chip', parent);
    stretch(panel('chip', n, 13), 30, 30);
    picture(`icon-${id}`, n).setScale(21 / 76, 21 / 76, 1);
    const box = new Still(n, 30, 30);
    return u[id] > 1 ? row([box, new Words(String(u[id]), 14, parent, { tint: C.shard })], 2, 'end') : box;
  });
  return row(list, 6);
}

export class Pause {
  readonly root: Node;
  constructor(parent: Node, s: Stage, u: Upgrades, tap: { resume(): void; again(): void; settings(): void; leave(): void }) {
    this.root = group('paused', parent);
    dim(this.root, s, 0.88);
    const body = group('body', this.root);
    const { flat } = s;
    const say = t().pause;
    const low = flat && s.h <= 350;
    const h2 = title(say.title, low ? 30 : 50, body, C.pop, 3, 5);
    const have = chips(u, body);
    const [sw, sh, fs] = [190, flat ? 44 : 52, flat ? 17 : 18];
    const list: Item[] = [
      primary('resume', say.resume, body, tap.resume, low ? 52 : flat ? 61 : 70), second('again', say.again, body, tap.again, fs, sw, sh), second('settings', say.settings, body, tap.settings, fs, sw, sh),
      ghost('map', say.map, body, tap.leave, flat ? 18 : 24, flat ? 9 : 12, flat ? 44 : 0),
    ];
    if (!s.touch) list.push(new Words(say.keys, 15, body, { tint: C.dim }));
    const head = low ? h2 : { ...column([h2, gap(1, 14)], 0) };
    stack(s, [head, ...(have.w > 0 ? [have] : []), ...list], low ? 5 : flat ? 7 : 14);
    enter(h2.node, 0, { k: 1.7, t: 0.26 });
    list.forEach((i, k) => i instanceof Button && enter(i.node, 0.04 + k * 0.04, { dy: 24, k: 0.85, t: 0.28 }));
  }
}

/** 升級三選一。卡片剛出現的瞬間不能選，避免正在開火時誤點 */
export class Pick {
  readonly root: Node;
  private cards: Node[] = [];
  constructor(parent: Node, s: Stage, offer: readonly CardId[], have: Upgrades, level: number, more: number, tap: (i: number) => void) {
    this.root = group('pick', parent);
    dim(this.root, s, 0.77);
    const body = group('body', this.root);
    const { narrow, flat, w } = s;
    const short = narrow && s.h <= 620;
    const say = t().pick;
    const rest = `${say.tell}${more ? say.more(more) : ''}`;
    const up = title(say.up(level), short ? 30 : flat ? 28 : 40, body, C.shard, 2, flat ? 4 : 5, 1.2);
    const tell = new Words(rest, short ? 20 : 26, body);
    const head = flat ? row([up, tell], 8) : column([up, tell], 0);
    const total = narrow ? w - (short ? 24 : 40) : Math.min(flat ? w - s.room.page.left - s.room.page.right - 48 : 900, w - 40);
    const space = short ? 8 : flat || narrow ? 12 : 18;
    const cw = narrow ? total : (total - space * 2) / 3;
    const make = offer.map((id, i) => this.card(body, id, i, have, cw, s, short, tap));
    const ch = Math.max(...make.map((c) => c.h));
    const deck = narrow ? column(make.map((c) => c.b), space) : row(make.map((c) => { c.b.size(cw, ch); c.lay(ch); return c.b; }), space);
    if (narrow) for (const c of make) c.lay(c.h);
    const items: Item[] = [head, deck];
    if (!s.touch) items.push(new Words(say.keys, 15, body, { tint: C.dim }));
    stack(s, items, short ? 10 : flat ? 14 : 22);
    enter(up.node, 0, { k: 2, t: 0.3 });
    // 三張卡像發牌一樣飛進來；0.5 秒內還不能選
    make.forEach((c, i) => {
      const n = c.b.node;
      const to = n.position.clone();
      const turn = (i - 1) * -8;
      n.setPosition(to.x + (narrow ? 0 : (1 - i) * 60), to.y - 160);
      n.angle = turn;
      tween(n).delay(0.03 + i * 0.05).to(0.32, { position: to, angle: 0 }, { easing: 'backOut' }).start();
      alpha(n, 0.55);
      this.cards.push(n);
    });
  }
  private card(parent: Node, id: CardId, i: number, have: Upgrades, w: number, s: Stage, short: boolean, tap: (i: number) => void): { b: Button; h: number; lay(h: number): void } {
    const { narrow, flat } = s;
    const c = t().cards[id];
    const b = new Button(`card${i + 1}`, parent, 'card', w, 100, () => tap(i));
    const size = short ? 54 : narrow ? 66 : flat ? 56 : 76;
    const icon = picture(`icon-${id}`, b.face);
    icon.setScale(size / 76, size / 76, 1);
    const box = new Still(icon, size - (narrow ? 8 : 12), size - 12);
    const px = short ? 10 : narrow ? 14 : flat ? 8 : 16;
    const max = (narrow ? w - px * 2 - box.w - (short ? 12 : 18) : w - px * 2) - 8;
    const lv = isUpgrade(id) && have[id] > 0 ? [new Words(t().pick.level(have[id] + 1), 15, b.face, { tint: C.shard })] : [];
    const name = row([new Words(c.name, short ? 20 : 23, b.face), ...lv], 8);
    const g = new Words(c.gain, short ? 15 : 17, b.face, { max, lh: short ? 1.3 : 1.4 });
    const d = new Words(c.cost, short ? 15 : 16, b.face, { max, lh: short ? 1.3 : 1.4, tint: '#ffc9b0' });
    const words = column([name, g, d], short ? 2 : narrow || flat ? 5 : 8, narrow ? 'start' : 'center');
    const all = narrow ? row([box, words], short ? 12 : 18) : column([box, words], flat ? 10 : 16);
    const [top, low] = short ? [9, 13] : narrow ? [14, 18] : flat ? [12, 16] : [26, 26];
    const h = all.h + top + low + 8;
    b.size(w, h);
    if (!s.touch) {
      const kbd = new Words(String(i + 1), 16, b.face, { tint: C.dim });
      const old = b.size.bind(b);
      b.size = (bw, bh) => {
        old(bw, bh);
        kbd.at(-bw / 2 + 18, -bh / 2 + 14);
      };
      b.size(w, h);
    }
    return { b, h, lay: (bh) => all.at(narrow ? -w / 2 + px + 4 : -all.w / 2, -bh / 2 + 4 + top) };
  }
  arm(): void {
    for (const n of this.cards) alpha(n, 1);
  }
  /** 選中的那張放大，其他淡掉 */
  taken(i: number, done: () => void): void {
    Button.locked = true;
    this.cards.forEach((n, k) => {
      Tween.stopAllByTarget(n);
      if (k === i) tween(n).to(0.12, { scale: n.scale.clone().set(1.08, 1.08, 1) }, { easing: 'quadOut' }).start();
      else tween(n.getComponent(UIOpacity)!).to(0.1, { opacity: 0 }).start();
    });
    tween(this.root).delay(0.12).call(() => {
      Button.locked = false;
      done();
    }).start();
  }
}

/** 三顆星一顆一顆亮起來的時間 */
export const LIGHT = [0.45, 0.9, 1.35];
export const seconds = (n: number): string => (n < 60 ? t().verdict.seconds(n.toFixed(1)) : `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`);

export class Verdict {
  readonly root: Node;
  private stars: { spot: Node; em: Node | null; on: Node }[] = [];
  private s: Stage;
  private win: boolean;
  constructor(parent: Node, s: Stage, r: LevelResult, fresh: readonly boolean[], rec: LevelRecord, next: boolean, tap: { main(): void; again(): void; map(): void }) {
    this.root = group('verdict', parent);
    this.s = s;
    this.win = r.win;
    dim(this.root, s, 0.88);
    const body = group('body', this.root);
    const { narrow, flat, w, h } = s;
    const say = t().verdict;
    const l = LEVELS.find((q) => q.id === r.level)!;
    const small = flat ? 16 : 19;
    const name = new Words(titleOf(l), small, body);
    const big = flat ? 46 : clampMin(56, Math.min(w, h) * 0.13, 92);
    const head = title(r.win ? say.win : say.lose, big, body, r.win ? C.pop : C.dim, 3, flat ? 5 : 7, 1.1);

    // 三顆大星星，中間那顆高一點
    const [lw, bw, bh, lift, fs, space] = w <= 350 ? [92, 78, 74, 14, 15, 0] : narrow ? [112, 92, 88, 14, 16, 4] : flat ? (r.win ? [150, 78, 74, 6, 15, 12] : [150, 62, 59, 6, 15, 12]) : [132, 104, 100, 14, 16, 12];
    const under = flat ? 2 : 5;
    const list = group('stars', body);
    const cells = l.stars.map((c, i) => {
      const spot = group('spot', list);
      const x = (i - 1) * (lw + space);
      const top = i === 1 ? -lift : 0;
      const had = !r.stars[i] && rec.stars[i]!;
      const k = Math.min(bw, bh) / 100;
      spot.setPosition(x, -(top + bh / 2));
      spot.angle = i === 0 ? 9 : i === 2 ? -9 : 0;
      const off = picture(had ? 'star-big-on' : 'star-big-off', spot);
      off.setScale(k, k, 1);
      // 這次沒拿到、但以前拿過的：半亮
      if (had) paint(off, '#9c9ddb', 1);
      const on = picture('star-big-on', spot);
      on.setScale(k, k, 1);
      on.active = false;
      const why = new Words(starOf(c, r.ship), fs, list, { max: lw, lh: 1.3 });
      why.at(x - why.w / 2, top + bh + under);
      const note = fresh[i] ? say.fresh : had ? say.had : '';
      const em = note ? new Words(note, 15, list, { tint: had ? C.dim : C.shard, lh: 1.3 }) : null;
      em?.at(x - em.w / 2, top + bh + under * 2 + why.h);
      if (em && !had) alpha(em.node, 0);
      this.stars.push({ spot, em: em?.node ?? null, on });
      return bh + under + why.h + (em ? under + 21 : 0) + top;
    });
    const wide = lw * 3 + space * 2;
    const high = Math.max(...cells) + 8;
    const box: Item = { w: wide, h: high, at: (x, y) => list.setPosition(x + wide / 2, -(y + 4)) };

    const best = rec.bestTime;
    const time = new Words(r.win ? `${say.time(seconds(r.time))}${best !== null && best < r.time ? say.best(seconds(best)) : say.first}` : hintOf(l), flat ? 16 : 18, body, { max: w - 40 });
    const main = primary('main', !r.win ? say.retry : next ? say.next : say.map, body, tap.main, flat ? 61 : 70);
    const [bs, bf] = flat ? [44, 17] : [52, 18];
    const again = r.win ? [second('again', say.again, body, tap.again, bf, flat ? 102 : 118, bs)] : [];
    const map = r.win && !next ? [] : [second('map', say.map, body, tap.map, bf, flat ? 85 : 100, bs)];
    const items: Item[] = [name, head];
    if (!r.win) items.push(new Words(endOf(r), flat ? 16 : 21, body));
    items.push(box, time, column([gap(1, 6), main], 0), row([...again, ...map], 12));
    if (!s.touch) items.push(new Words(r.win ? say.keysWin : say.keysLose, 15, body, { tint: C.dim }));
    stack(s, items, flat ? (r.win ? 5 : 3) : 12);

    // 進場：標題摔下來，按鈕彈上來。按鈕馬上就能按
    enter(head.node, 0, { k: 1.9, t: 0.32 });
    if (!r.win) tween(head.node).delay(0.34).by(0.05, { angle: 4 }).by(0.09, { angle: -8 }).by(0.09, { angle: 6 }).by(0.06, { angle: -2 }).start();
    [main, ...again, ...map].forEach((b, i) => enter(b.node, 0.1 + i * 0.05, { dy: 30, k: 0.8, t: 0.3 }));
  }
  /** 亮起第 i 顆星 */
  light(i: number): void {
    const { spot, em, on } = this.stars[i]!;
    on.active = true;
    const k = on.scale.x;
    on.setScale(k * 1.9, k * 1.9, 1);
    tween(on).to(0.187, { scale: on.scale.clone().set(k * 0.92, k * 0.92, 1) }, { easing: 'quadOut' }).to(0.153, { scale: on.scale.clone().set(k, k, 1) }, { easing: 'quadOut' }).start();
    const turn = spot.angle;
    tween(spot).delay(0.18).by(0.05, { angle: 5 }).by(0.09, { angle: -8 }).to(0.08, { angle: turn }).start();
    if (em) tween(em.getComponent(UIOpacity)!).to(0.15, { opacity: 255 }).start();
    toss(spot, 'glint', 0, 0, [C.pop, C.ink], { count: 7, speed: 300, size: 24, life: 0.55, fall: 260 });
    // 三顆全亮：撒紙花
    if (i === 2 && this.win && this.stars.every((q) => q.on.active)) {
      const { w } = this.s;
      toss(this.root, 'paper', w / 2, -30, [C.pop, C.ship, C.shard, '#ff62bd'], { count: 16, speed: 120, size: 13, life: 2.6, angle: -90, spread: 70, wide: w * 0.45, fall: 190 });
    }
  }
}
