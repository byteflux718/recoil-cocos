import { Label, Node } from 'cc';
import { goalOf, hintOf, nameOf, progressOf, t } from '../lang/index';
import type { LevelStatus } from '../sim/campaign';
import type { Level } from '../sim/levels';
import { clamp } from '../sim/rules';
import type { World } from '../sim/types';
import type { ArtName } from './art';
import { notch, alpha, Button, C, color, enter, group, paint, panel, Pen, picture, say, stretch, swap, text, tween, Tween, Words } from './kit';
import type { LevelLayout } from './layout';
import { clampMin, type Stage } from './stage';

/** 進度條：底框加一條會變長的 */
class Bar {
  readonly node: Node;
  private fill: Node;
  private room: number;
  private high: number;
  constructor(parent: Node, w: number, h: number, tint: string) {
    this.node = group('bar', parent);
    stretch(panel('bar', this.node, 10), w, h);
    this.fill = picture('white', this.node, tint);
    this.room = w - 4;
    this.high = h - 4;
    this.fill.setPosition(-this.room / 2, this.high / 2);
    this.set(0);
  }
  set(k: number): void {
    this.fill.setScale((this.room * clamp(k, 0, 1)) / 8, this.high / 8, 1);
  }
}

/** 遊戲中的資訊、開場文字、搖桿、重擊鈕。位置照 main 的 level-layout.ts 和 style.css */
export class Hud {
  readonly root: Node;
  private pips: Node[] = [];
  private pipAt: (i: number) => [number, number];
  private u: number;
  private stars: Node[];
  private time: Label;
  private goal: Label;
  private bar: Bar;
  private lv: Label | null = null;
  private xp: Bar | null = null;
  private banner: Node;
  private bannerT = 0;
  private bannerBox = { x: 0, y: 0, w: 0, h: 0 };
  private stick: Node;
  private knob: Node;
  private heavy: Pen;
  private heavyText: Label;
  private heavyKey = '';
  /** 重擊鈕現在畫的是不是「好了」的樣子 */
  lit = false;
  private at: LevelLayout;
  private shown = '';

  constructor(parent: Node, s: Stage, at: LevelLayout, level: Level) {
    this.root = group('hud', parent);
    this.at = at;
    const { root } = this;
    const { play } = s.room;
    const u = (this.u = at.unit);
    const side = at.mode === 'side';
    const put = (n: Node, x: number, y: number) => n.setPosition(x, -y);
    const label = (size: number, line = 2.2) => text('', size, root, { line });
    if (side) {
      const cx = play.left + 37;
      const x = (i: number) => cx + (i % 3 - 1) * 17;
      this.goal = label(14);
      put(this.goal.node, play.left + 36, play.top + 19.5);
      this.bar = new Bar(root, 64, 9, C.pop);
      put(this.bar.node, play.left + 36, play.top + 38);
      this.pipAt = (i) => [x(i), play.top + 77 + Math.floor(i / 3) * 14];
      this.stars = [0, 1, 2].map((i) => {
        const n = picture('star-on', root);
        put(n, cx + (i - 1) * 19, play.top + 117);
        n.setScale(18 / 27, 18 / 27, 1);
        return n;
      });
      this.time = label(14);
      put(this.time.node, cx, play.top + 138);
      if (level.upgrades) {
        this.lv = text('', 14, root, { line: 2.2, left: true, ax: 0 });
        put(this.lv.node, cx - 23, play.top + 162);
        this.xp = new Bar(root, 46, 9, C.shard);
        put(this.xp.node, cx, play.top + 178);
      }
    } else {
      const x0 = play.left + 9;
      const y0 = play.top;
      this.pipAt = (i) => [x0 + (6.5 + i * 15.4) * u, y0 + 8 * u];
      this.stars = [0, 1, 2].map((i) => {
        const n = picture('star-on', root);
        put(n, x0 + (9 + i * 19) * u - (u - 1) * i, y0 + 24 * u);
        n.setScale((18 / 27) * u, (18 / 27) * u, 1);
        return n;
      });
      this.time = label(14 * u);
      put(this.time.node, x0 + 76 * u, y0 + 24 * u);
      if (level.upgrades) {
        this.lv = text('', 14 * u, root, { line: 2.2, left: true, ax: 0 });
        put(this.lv.node, x0 + 101 * u, y0 + 11.5 * u);
        this.xp = new Bar(root, 46 * u, 9 * u, C.shard);
        put(this.xp.node, x0 + 124 * u, y0 + 26.5 * u);
      }
      const l = play.left + 175 * u;
      const r = s.w - play.right - (s.w >= 560 ? 175 : 52) * u;
      this.goal = label(15 * u);
      put(this.goal.node, (l + r) / 2, y0 + 11.5 * u);
      const bw = Math.min(r - l, 140 * u);
      this.bar = new Bar(root, bw, 9 * u, C.pop);
      put(this.bar.node, (l + r) / 2, y0 + 27.7 * u);
    }

    // 搖桿：手指按下的地方
    this.stick = group('stick', root);
    const ring = new Pen(this.stick, 'ring');
    ring.circle(0, 0, 61).fill(C.out, 0.31);
    ring.circle(0, 0, 65.5).stroke(C.out, 3, 0.63).circle(0, 0, 59.5).stroke(C.out, 3, 0.63).circle(0, 0, 62.5).stroke(C.ink, 3, 0.63);
    this.knob = picture('knob', this.stick);
    alpha(this.knob, 0.82);
    this.stick.active = false;
    this.heavy = new Pen(root, 'heavy');
    this.heavyText = text(t().play.heavy, 15, this.heavy.node, { tint: C.out, line: 0 });
    this.heavy.node.active = at.heavy !== null;
    if (at.heavy) this.heavy.node.setPosition(at.heavy.x, -at.heavy.y);
    this.banner = group('banner', root);
    this.banner.active = false;
  }

  /** 開場的字：關卡名、目標、提示、操作。位置避開船 */
  say(s: Stage, level: Level, how: string, seconds: number): void {
    const { field, flip } = this.at;
    const { start, w } = level;
    const mid = start[0] > w * 0.3;
    const y = field.y + field.h * (!flip ? (field.h < 300 ? 0.39 : 0.42) : mid ? 0.2 : 0.4);
    const [k0, k1] = flip ? [0, 1] : mid ? [0, start[0] / w - 0.07] : [0.2, 1];
    const x0 = field.x + field.w * k0;
    const x1 = field.x + field.w * k1;
    const size = s.w <= 350 ? 32 : clampMin(38, Math.min(s.w, s.h) * 0.08, 64);
    const gap = s.flat && s.h <= 350 ? 2 : 6;
    const max = x1 - x0 - 20;
    const { banner } = this;
    banner.destroyAllChildren();
    banner.removeAllChildren();
    const title = new Words(nameOf(level), size, banner, { tint: C.pop, line: 5, lh: 1.1 });
    const rest = [new Words(goalOf(level), 18, banner, { max }), new Words(hintOf(level), 17, banner, { max }), ...(how ? [new Words(how, 17, banner, { tint: C.ship, max })] : [])];
    const h = title.h + rest.reduce((n, i) => n + i.h + gap, 0);
    let top = -h / 2;
    title.at(-title.w / 2, top);
    title.node.angle = 3;
    top += title.h + gap;
    rest.forEach((i, k) => {
      i.at(-i.w / 2, top);
      top += i.h + gap;
      enter(i.node, 0.12 + k * 0.07, { dy: 12, t: 0.22, easing: 'quartOut' });
    });
    banner.setPosition((x0 + x1) / 2, -y);
    banner.active = true;
    Tween.stopAllByTarget(banner);
    alpha(banner, 1);
    // 名稱從大到小摔下來
    const n = title.node;
    const k = n.scale.x;
    n.setScale(k * 1.9, k * 1.9, 1);
    tween(n).to(0.176, { scale: n.scale.clone().set(k * 0.92, k * 0.92, 1) }, { easing: 'quadOut' }).to(0.144, { scale: n.scale.clone().set(k, k, 1) }, { easing: 'quadOut' }).start();
    const wide = Math.max(title.w, ...rest.map((i) => i.w));
    this.bannerBox = { x: (x0 + x1) / 2 - wide / 2, y: y - h / 2, w: wide, h };
    this.bannerT = seconds;
  }

  /** 場上的東西：座標已經換成畫面 */
  update(dt: number, world: World, st: LevelStatus, stick: { ox: number; oy: number; x: number; y: number } | null, touch: boolean, playing: boolean, screen: (x: number, y: number) => { x: number; y: number }): void {
    const p = world.player;
    // 血量
    const key = `${p.hp}/${p.maxHp}`;
    if (this.shown !== key) {
      const lost = this.shown !== '' && p.hp < Number(this.shown.split('/')[0]);
      this.shown = key;
      for (let i = 0; i < p.maxHp; i++) {
        const n = (this.pips[i] ??= picture('pip', this.root));
        const [x, y] = this.pipAt(i);
        n.setPosition(x, -y);
        n.setScale(0.93 * this.u, 0.91 * this.u, 1);
        paint(n, i >= p.hp ? '#4b4180' : p.hp === 1 ? '#ff4a26' : C.ship, 1);
        if (lost && i === p.hp) {
          const back = n.scale.clone();
          n.setScale(back.x * 2, back.y * 2, 1);
          tween(n).to(0.3, { scale: back }, { easing: 'backOut' }).start();
        }
      }
    }
    st.stars.forEach((k, i) => swap(this.stars[i]!, k === 'lost' ? 'star-off' : 'star-on'));
    const sec = Math.floor(st.time);
    say(this.time, `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
    say(this.goal, progressOf(st.goal));
    this.bar.set(st.goal.done / st.goal.total);
    const g = world.growth;
    if (g && this.lv) {
      say(this.lv, t().play.level(g.level));
      this.xp!.set(g.xp / g.need);
    }
    this.stick.active = touch && playing && stick !== null;
    if (stick) {
      this.stick.setPosition(stick.ox, -stick.oy);
      this.knob.setPosition(stick.x - stick.ox, -(stick.y - stick.oy));
    }
    this.drawHeavy(world, touch && playing, screen);
    // 開場的字：擋到船或敵人就變淡
    if (this.bannerT > 0 && playing) {
      this.bannerT -= dt;
      const b = this.bannerBox;
      const { scale } = this.at;
      const over = (q: { x: number; y: number }, pad: number) => {
        const at = screen(q.x, q.y);
        const m = pad * scale;
        return at.x > b.x - m && at.x < b.x + b.w + m && at.y > b.y - m && at.y < b.y + b.h + m;
      };
      const hide = over(p, 46) || over({ x: p.x + p.vx * 0.3, y: p.y + p.vy * 0.3 }, 30) || world.enemies.some((e) => over(e, e.r + 10)) || world.warnings.some((m) => over(m, 34));
      alpha(this.banner, this.bannerT <= 0 ? 0 : (hide ? 0.28 : 1) * Math.min(1, this.bannerT / 0.2 + 0.0001));
      if (this.bannerT <= 0) this.banner.active = false;
    }
  }
  /** 重擊鈕現在畫成「好了」沒有；收起來時是 null。自動測試用 */
  get mark(): boolean | null {
    return this.heavy.node.active ? this.lit : null;
  }
  /** 不在玩的時候只留下成績，其他收起來 */
  rest(playing: boolean): void {
    this.banner.active = playing && this.bannerT > 0;
    if (!playing) this.stick.active = this.heavy.node.active = false;
  }
  private drawHeavy(world: World, show: boolean, screen: (x: number, y: number) => { x: number; y: number }): void {
    const h = this.at.heavy;
    this.heavy.node.active = show && h !== null;
    if (!show || !h) return;
    const p = world.player;
    const k = clamp(1 - p.heavyCd / world.gun.heavyCd, 0, 1);
    // 疊在場地上的：船或敵人在下面時幾乎全透明
    const under = (q: { x: number; y: number }) => {
      const at = screen(q.x, q.y);
      return Math.hypot(at.x - h.x, at.y - h.y) < h.size / 2 + 18;
    };
    const see = !h.over ? 0.92 : under(p) || world.enemies.some(under) ? 0.3 : 0.62;
    // 這裡只管字。main 是整顆鈕一起變淡，字底下的顏色不會透上來，所以字要濃一點才像
    alpha(this.heavy.node, 1 - (1 - see) ** 2);
    this.heavy.fade = see;
    const key = `${notch(k)}/${p.charging}/${see}`;
    if (key === this.heavyKey) return;
    // 冷卻好的那一刻跳一下
    if (k >= 1 && this.heavyKey && !this.lit) {
      const { node } = this.heavy;
      node.setScale(1.25, 1.25, 1);
      tween(node).to(0.35, { scale: node.scale.clone().set(1, 1, 1) }, { easing: 'elasticOut' }).start();
    }
    this.heavyKey = key;
    this.lit = k >= 1;
    const r = h.size / 2;
    const small = p.charging ? 0.88 : 1;
    this.heavy.clear();
    const top = -Math.PI / 2;
    const now = top + k * 2 * Math.PI;
    const inner = (r - 5) * small;
    this.heavy.band(r, r + 3).fill(C.out);
    if (k < 1) this.heavy.band(inner, r, now, top + 2 * Math.PI).fill('#4b4180');
    if (k > 0) this.heavy.band(inner, r, top, now).fill(C.ship);
    this.heavy.band((r - 8) * small, inner).fill(C.out);
    this.heavy.circle(0, 0, (r - 8) * small).fill(p.charging ? C.ink : k >= 1 ? C.pop : '#8172d8');
    this.heavyText.color = color(C.out);
  }
}

/** 右上角的按鈕：整頁介面只有靜音，遊戲中多一個暫停（小螢幕只剩暫停） */
export class Tools {
  readonly root: Node;
  private mute: Button | null = null;
  private pause: Button | null = null;
  private tap: { mute(): void; pause(): void };
  constructor(parent: Node, tap: { mute(): void; pause(): void }) {
    this.root = group('tools', parent);
    this.tap = tap;
  }
  place(s: Stage, at: LevelLayout | null, playing: boolean, muted: boolean): void {
    this.root.destroyAllChildren();
    this.root.removeAllChildren();
    this.mute = this.pause = null;
    const { room } = s;
    let size = 46;
    let x = room.tools.x - 16;
    let y = room.tools.y + 16;
    let space = 6;
    if (s.w <= 350) [size, x, space] = [44, room.tools.x - 8, 4];
    if (at?.mode === 'strip') [size, x, y] = [at.bar - 2, s.w - room.play.right - 6, room.play.top + 1];
    if (at?.mode === 'side') [size, x, y] = [44, s.w - room.play.right - 4, room.play.top + 8];
    const button = (name: string, icon: ArtName, f: () => void) => {
      const strip = at?.mode === 'strip';
      const b = new Button(name, this.root, strip ? 'tool-s' : 'tool', size, size, f);
      const n = picture(icon, b.face);
      const k = (size - (strip ? 16 : 25)) / 21;
      n.setScale(k, k, 1);
      x -= size;
      b.at(x, y);
      x -= space;
      return b;
    };
    if (at && playing) this.pause = button('pause', 'icon-pause', this.tap.pause);
    if (!at || !playing || at.unit > 1) this.mute = button('sound', muted ? 'icon-mute' : 'icon-sound', this.tap.mute);
  }
  /** 這個位置是按鈕，不算開火 */
  covers(x: number, y: number): boolean {
    return (this.mute?.holds(x, y) || this.pause?.holds(x, y)) ?? false;
  }
}
