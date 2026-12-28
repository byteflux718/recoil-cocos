import { assetManager, Color, Graphics, Label, Layers, Node, resources, Sprite, SpriteFrame, Tween, tween, UIOpacity, UITransform, v3, Vec3 } from 'cc';
import { LANGS, lang } from '../lang/index';
import { ART, type ArtName } from './art';

/** 建立節點的小工具。Cocos 的 y 軸朝上，遊戲規則的 y 軸朝下，換算都集中在這裡 */
const frames = new Map<string, SpriteFrame>();
let art: Promise<void> | null = null;
let ready = false;
let seen = 0;
let tell: (k: number) => void = () => {};
/** 圖片都好了沒 */
export const artReady = (): boolean => ready;
/** 進度有變、或載入畫面要用的圖好了，就呼叫 f */
export const onArt = (f: (k: number) => void): void => {
  tell = f;
  f(seen);
};
/** 讀全部的圖。叫幾次都只讀一次；失敗了下次再叫會重讀。first 是要先讀的，載入畫面馬上就要用 */
export function loadArt(first: readonly ArtName[]): Promise<void> {
  if (art) return art;
  // 小遊戲的圖都在包裡，不用怕同時讀太多；引擎原本一次只讀 12 個，四百多個小檔要排隊很久
  assetManager.downloader.maxConcurrency = Math.max(assetManager.downloader.maxConcurrency, 24);
  const load = new Promise<void>((done, fail) => {
    resources.load(first.map((n) => `art/${n}/spriteFrame`), SpriteFrame, (_, list) => {
      // 這幾張失敗沒關係，下面會再讀一次
      for (const f of list ?? []) if (f) frames.set(f.name, f);
      tell(seen);
    });
    resources.loadDir('art', SpriteFrame, (n, all) => {
      // 讀到一半總數會變多，進度只往前走
      seen = Math.max(seen, n / Math.max(1, all));
      tell(seen);
    }, (err, list) => {
      if (err) return fail(err);
      for (const f of list) frames.set(f.name, f);
      ready = true;
      done();
    });
  });
  art = load;
  load.catch(() => (art = null));
  return load;
}
export const has = (name: string): name is ArtName => frames.has(name);
export function frameOf(name: ArtName): SpriteFrame {
  const f = frames.get(name);
  if (!f) throw new Error(`no art: ${name}`);
  return f;
}

const colors = new Map<string, Color>();
export function color(hex: string): Color {
  let c = colors.get(hex);
  if (!c) colors.set(hex, (c = new Color().fromHEX(hex)));
  return c;
}
/** 介面的顏色，和 style.css 同一組 */
export const C = { out: '#160f2e', ink: '#fffdf6', dim: '#cdc4f2', deep: '#2a2163', pop: '#ffd23f', ship: '#38d3ff', shard: '#55f0a0', cover: '#1f1652' } as const;

export function group(name: string, parent: Node | null): Node {
  const n = new Node(name);
  n.layer = Layers.Enum.UI_2D;
  n.addComponent(UITransform);
  if (parent) parent.addChild(n);
  return n;
}
export const box = (n: Node): UITransform => n.getComponent(UITransform)!;
export function alpha(n: Node, a: number): void {
  (n.getComponent(UIOpacity) ?? n.addComponent(UIOpacity)).opacity = Math.round(a * 255);
}
/** 冷卻進度分成一百格，變了才重畫。用捨去：四捨五入的話，快好和好了會變成同一格，好了卻不重畫 */
export const notch = (k: number): number => Math.floor(k * 100);
/** 圖片節點：大小和定位點照素材表，所以位置直接用場地座標 */
export function picture(name: ArtName, parent: Node, tint?: string): Node {
  const n = group(name, parent);
  const s = n.addComponent(Sprite);
  s.sizeMode = Sprite.SizeMode.CUSTOM;
  s.trim = false;
  swap(n, name);
  if (tint) s.color = color(tint);
  return n;
}
const mix = new Color();
export function paint(n: Node, tint: string, a: number): void {
  mix.set(color(tint));
  mix.a = Math.round(a * 255);
  n.getComponent(Sprite)!.color = mix;
}
/** 換成另一張圖 */
export function swap(n: Node, name: ArtName): void {
  const s = n.getComponent(Sprite)!;
  const f = frameOf(name);
  if (s.spriteFrame === f) return;
  s.spriteFrame = f;
  const [x0, y0, x1, y1] = ART[name];
  const t = box(n);
  t.setContentSize(x1 - x0, y1 - y0);
  t.setAnchorPoint(-x0 / (x1 - x0), 1 + y0 / (y1 - y0));
}
/** 九宮格圖片：edge 是素材裡不拉長的邊寬。素材是 3 倍大，所以節點縮成三分之一 */
const BIG = 3;
export function panel(name: ArtName, parent: Node, edge: number, tint?: string): Node {
  const n = picture(name, parent, tint);
  const f = frameOf(name);
  f.insetLeft = f.insetRight = f.insetTop = f.insetBottom = edge * BIG;
  n.getComponent(Sprite)!.type = Sprite.Type.SLICED;
  box(n).setAnchorPoint(0.5, 0.5);
  n.setScale(1 / BIG, 1 / BIG, 1);
  return n;
}
export const stretch = (n: Node, w: number, h: number): void => box(n).setContentSize(w * BIG, h * BIG);

/** 重複使用的一組圖片節點：場上有幾個就顯示幾個 */
export class Pool {
  private list: Node[] = [];
  private used = 0;
  private name: ArtName;
  private parent: Node;
  constructor(name: ArtName, parent: Node) {
    this.name = name;
    this.parent = parent;
  }
  begin(): void {
    this.used = 0;
  }
  next(): Node {
    let n = this.list[this.used];
    if (!n) this.list.push((n = picture(this.name, this.parent)));
    this.used++;
    if (!n.active) n.active = true;
    return n;
  }
  end(): void {
    for (let i = this.used; i < this.list.length; i++) if (this.list[i]!.active) this.list[i]!.active = false;
  }
}

/** 像畫布一樣畫線和填色，y 朝下。名稱和畫布相同的部分是給沿用過來的 Grid 用的 */
export class Pen {
  readonly node: Node;
  private g: Graphics;
  private c = C.ink as string;
  private a = 1;
  private w = 1;
  /** 這支筆所在的節點放大幾倍 */
  zoom = 1;
  /** 整張一起變淡。Cocos 的線條和填色不理會節點的透明度（UIOpacity），要自己乘 */
  fade = 1;
  constructor(parent: Node, name = 'pen') {
    this.node = group(name, parent);
    this.g = this.node.addComponent(Graphics);
    this.g.lineCap = Graphics.LineCap.ROUND;
    this.g.lineJoin = Graphics.LineJoin.ROUND;
  }
  clear(): void {
    this.g.clear();
  }
  set strokeStyle(c: string) { this.c = c; }
  set globalAlpha(a: number) { this.a = a; }
  set lineWidth(w: number) { this.w = w; }
  set lineCap(_: string) { /* 固定是圓頭 */ }
  beginPath(): void { /* 描完或填完就會自己換新的 */ }
  moveTo(x: number, y: number): this { this.g.moveTo(x, -y); return this; }
  lineTo(x: number, y: number): this { this.g.lineTo(x, -y); return this; }
  curveTo(a: number, b: number, c: number, d: number, x: number, y: number): this { this.g.bezierCurveTo(a, -b, c, -d, x, -y); return this; }
  circle(x: number, y: number, r: number): this { this.g.circle(x, -y, r); return this; }
  close(): this { this.g.close(); return this; }
  /** 一段弧，順時針從 a0 到 a1；拆成短線，不受 y 軸方向影響 */
  arc(x: number, y: number, r: number, a0: number, a1: number, join = false): this {
    const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * Math.sqrt(r)) / 0.9));
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      if (i || join) this.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      else this.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    return this;
  }
  /** 小圓點：邊數少，一次可以畫上千個 */
  dot(x: number, y: number, r: number): this {
    const n = r < 2 ? 6 : r < 5 ? 10 : 14;
    this.moveTo(x + r, y);
    for (let i = 1; i < n; i++) this.lineTo(x + r * Math.cos((i * 2 * Math.PI) / n), y + r * Math.sin((i * 2 * Math.PI) / n));
    return this.close();
  }
  /** 環的一段，從 r0 到 r1。半透明時各層不能疊在一起，所以用環拼，不用大圓蓋小圓 */
  band(r0: number, r1: number, a0 = 0, a1 = Math.PI * 2): this {
    return this.arc(0, 0, r1, a0, a1).arc(0, 0, r0, a1, a0, true).close();
  }
  /** 虛線圓：on、off 是每段的長度，at 是起點移了多少 */
  dashes(x: number, y: number, r: number, on: number, off: number, at: number): this {
    const n = Math.max(1, Math.round((2 * Math.PI * r) / (on + off)));
    const turn = (2 * Math.PI) / n;
    for (let i = 0; i < n; i++) this.arc(x, y, r, i * turn - at / r, i * turn - at / r + (turn * on) / (on + off));
    return this;
  }
  round(x: number, y: number, w: number, h: number, r: number): this {
    const q = Math.PI / 2;
    return this.arc(x + r, y + r, r, 2 * q, 3 * q).arc(x + w - r, y + r, r, 3 * q, 4 * q, true).arc(x + w - r, y + h - r, r, 0, q, true).arc(x + r, y + h - r, r, q, 2 * q, true).close();
  }
  /** 和 main 的 wire() 一樣：有墨線的線條。同一條路徑要描兩次，所以用函式畫 */
  wire(path: (p: this) => void, c: string, w: number, a = 1): this {
    path(this);
    this.stroke(C.out, w + 3.6, a);
    path(this);
    return this.stroke(c, w, a);
  }
  private ink(c: string, a: number): Color {
    mix.set(color(c));
    mix.a = Math.round(a * this.fade * 255);
    return mix;
  }
  stroke(c = this.c, w = this.w, a = this.a): this {
    // Cocos 的線往內柔邊，兩側各少半個像素。細線會因此變淡，所以補回來
    this.g.lineWidth = w + pixel / this.zoom;
    this.g.strokeColor = this.ink(c, a);
    this.g.stroke();
    return this;
  }
  fill(c: string, a = 1): this {
    this.g.fillColor = this.ink(c, a);
    this.g.fill();
    return this;
  }
}

// ---------- 文字和排版 ----------

/** 能排進版面的東西：知道自己多大，可以放到指定的左上角 */
export interface Item { w: number; h: number; at(x: number, y: number): void }

/** 同一個字在繁體和簡體字型裡寫法不同，所以跟著語言換 */
const font = (): string => `${LANGS[lang()].fonts}, system-ui, sans-serif`;
/** 先用幾倍大小畫再縮小，高解析度螢幕才清楚 */
let sharp = 2;
/** 一個實際的像素是幾個畫面單位 */
let pixel = 0.5;
export const setSharp = (dpr: number): void => {
  sharp = Math.max(2, Math.min(3, Math.ceil(dpr)));
  pixel = 1 / dpr;
};
export interface Style { tint?: string; line?: number; ax?: number; left?: boolean }
export function text(value: string, size: number, parent: Node, o: Style = {}): Label {
  const n = group('text', parent);
  const l = n.addComponent(Label);
  l.useSystemFont = true;
  l.fontFamily = font();
  l.fontSize = size * sharp;
  l.lineHeight = size * sharp * 1.4;
  l.isBold = true;
  if (o.left) l.horizontalAlign = Label.HorizontalAlign.LEFT;
  l.color = color(o.tint ?? C.ink);
  if (o.line !== 0) {
    l.enableOutline = true;
    l.outlineColor = color(C.out);
    l.outlineWidth = (o.line ?? 2.2) * sharp;
  }
  box(n).setAnchorPoint(o.ax ?? 0.5, 0.5);
  n.setScale(1 / sharp, 1 / sharp, 1);
  l.string = value;
  return l;
}
/** 內容真的變了才改字，因為每次改都要重畫文字貼圖 */
export function say(l: Label, value: string): void {
  if (l.string !== value) l.string = value;
}
/** 瀏覽器一行字的高度（Noto Sans CJK）；排版照這個算，位置才會和 main 一樣 */
export const lineOf = (size: number): number => Math.round(size * 1.16) + Math.round(size * 0.288);
/** 估計一段字多寬：中文一個字寬，數字和符號比較窄 */
const wide = (s: string, size: number): number => Array.from(s).reduce((n, c) => n + (c.charCodeAt(0) > 0x2e7f || c === '★' ? 1 : c === ' ' ? 0.23 : c === '：' ? 1 : 0.59), 0) * size;
/** 中文先在標點後面換行，不把詞切開；每行盡量一樣長。和 main 的 phrase() 加 text-wrap: balance 效果相同 */
export function wrap(value: string, size: number, max: number): string[] {
  const bits = value.match(/[^，。、：；！？）]+[，。、：；！？）]*|[，。、：；！？）]+/g) ?? [value];
  /** 行尾的標點只占半格，超出一點沒關係，總比掉到下一行開頭好 */
  const hang = (s: string): number => wide(s.replace(/[，。、：；！？）]$/, ''), size);
  const pack = (room: number): string[] => {
    const lines: string[] = [];
    for (const b of bits) {
      const last = lines[lines.length - 1];
      if (last !== undefined && wide(last + b, size) <= room) lines[lines.length - 1] = last + b;
      else if (hang(b) <= room) lines.push(b);
      else {
        // 一句比一行還長：在空白處斷（數字和後面的量詞不分開），沒有空白才斷字
        const glue = b.replace(/(\d) /g, '$1\u00a0');
        const words = glue.includes(' ') ? glue.split(' ') : b.match(/[^，。、：；！？）][，。、：；！？）]*|./g) ?? [b];
        const space = glue.includes(' ') ? ' ' : '';
        let line = '';
        for (const c of words) {
          const more = line ? line + space + c : c;
          if (line && hang(more) > room) {
            lines.push(line);
            line = c;
          } else line = more;
        }
        lines.push(line);
      }
    }
    return lines;
  };
  const rows = pack(max).length;
  let room = max;
  while (room > size * 2 && pack(room - size / 2).length === rows && bits.length > 1) room -= size / 2;
  return pack(room);
}
/** 一段文字，可以換行 */
export class Words implements Item {
  readonly node: Node;
  readonly label: Label;
  w: number;
  h: number;
  constructor(value: string, size: number, parent: Node, o: Style & { max?: number; lh?: number; turn?: number } = {}) {
    const lines = o.max ? wrap(value, size, o.max) : [value];
    this.label = text(lines.join('\n'), size, parent, { ...o, ax: 0.5 });
    const lh = o.lh ? o.lh * size : lineOf(size);
    this.label.lineHeight = lh * sharp;
    this.label.updateRenderData(true);
    this.node = this.label.node;
    // 貼圖比字大一點：左右各有描邊
    this.w = Math.max(...lines.map((s) => wide(s, size)));
    this.h = lines.length * lh;
    this.node.angle = o.turn ?? 0;
  }
  at(x: number, y: number): void {
    this.node.setPosition(x + this.w / 2, -(y + this.h / 2));
  }
}
/** 一個節點，原點在正中央 */
export class Still implements Item {
  constructor(readonly node: Node, public w: number, public h: number) {}
  at(x: number, y: number): void {
    this.node.setPosition(x + this.w / 2, -(y + this.h / 2));
  }
}
export const gap = (w: number, h: number): Item => ({ w, h, at() {} });
type Align = 'start' | 'center' | 'end';
const ease = (a: Align, room: number): number => (a === 'start' ? 0 : a === 'end' ? room : room / 2);
/** 由上往下排 */
export function column(items: readonly Item[], space: number, align: Align = 'center', w = Math.max(...items.map((i) => i.w))): Item {
  const h = items.reduce((n, i) => n + i.h, 0) + space * (items.length - 1);
  return { w, h, at(x, y) {
    for (const i of items) {
      i.at(x + ease(align, w - i.w), y);
      y += i.h + space;
    }
  } };
}
/** 由左往右排 */
export function row(items: readonly Item[], space: number, align: Align = 'center', h = Math.max(...items.map((i) => i.h))): Item {
  const w = items.reduce((n, i) => n + i.w, 0) + space * (items.length - 1);
  return { w, h, at(x, y) {
    for (const i of items) {
      i.at(x, y + ease(align, h - i.h));
      x += i.w + space;
    }
  } };
}

// ---------- 按鈕 ----------

/** 按鈕：碰到就壓扁，放開彈回來。字和底圖放在裡面那層，動畫才不會改到位置 */
export class Button implements Item {
  /** 換頁動畫播放時不收 */
  static locked = false;
  readonly node: Node;
  readonly face: Node;
  w = 0;
  h = 0;
  private back: Node | null;
  constructor(name: string, parent: Node, skin: ArtName | null, w: number, h: number, tap: () => void) {
    this.node = group(`button:${name}`, parent);
    this.face = group('face', this.node);
    this.back = skin && panel(skin, this.face, skin === 'pick-on' ? 23 : Math.floor((ART[skin][2] - ART[skin][0]) / 2) - 1);
    this.pad = skin === 'pick-on' ? 8 : 0;
    this.size(w, h);
    const { face } = this;
    const go = (sx: number, sy: number, y: number, t: number, easing: 'quadOut' | 'elasticOut') => {
      Tween.stopAllByTarget(face);
      tween(face).to(t, { scale: v3(sx, sy, 1), position: v3(0, y, 0) }, { easing }).start();
    };
    this.node.on(Node.EventType.TOUCH_START, () => !Button.locked && go(1.04, 0.92, -3, 0.06, 'quadOut'));
    this.node.on(Node.EventType.TOUCH_CANCEL, () => go(1, 1, 0, 0.4, 'elasticOut'));
    this.node.on(Node.EventType.TOUCH_END, () => {
      go(1, 1, 0, 0.45, 'elasticOut');
      if (!Button.locked) tap();
    });
    this.node.on(Node.EventType.MOUSE_ENTER, () => go(1.03, 1.03, 0, 0.12, 'quadOut'));
    this.node.on(Node.EventType.MOUSE_LEAVE, () => go(1, 1, 0, 0.2, 'quadOut'));
  }
  private pad: number;
  size(w: number, h: number): void {
    this.w = w;
    this.h = h;
    box(this.node).setContentSize(w, h);
    if (this.back) stretch(this.back, w + this.pad, h + this.pad);
  }
  /** 把內容放在按鈕正中間；dy 是往上移多少（下緣有一道陰影） */
  put(item: Item, dy = 0): this {
    item.at(-item.w / 2, -item.h / 2 - dy);
    return this;
  }
  at(x: number, y: number): void {
    this.node.setPosition(x + this.w / 2, -(y + this.h / 2));
  }
  holds(x: number, y: number): boolean {
    const p = this.node.position;
    return this.node.activeInHierarchy && Math.abs(x - p.x) <= this.w / 2 + 4 && Math.abs(y + p.y) <= this.h / 2 + 4;
  }
}
/** 字距拉開的字：Cocos 的系統字型不能設字距，所以一個字一個節點 */
export const spaced = (value: string, size: number, space: number, parent: Node, o: Style = {}): Item =>
  row(Array.from(value).map((c) => new Words(c, size, parent, o)), size * space);
/** 按鈕的 id 是給自動測試找的，不會顯示，和語言無關；label 才是畫面上的字 */
export function primary(id: string, label: string, parent: Node, tap: () => void, h = 70, w = 220): Button {
  const b = new Button(id, parent, 'btn-gold', w, h, tap);
  return b.put(spaced(label, 23, 0.06, b.face, { tint: C.out, line: 0 }), 2);
}
export function second(id: string, label: string, parent: Node, tap: () => void, size: number, w: number, h: number): Button {
  const b = new Button(id, parent, 'btn', w, h, tap);
  // 有的語言字比較多，放不下就縮小一點
  const room = w - 18;
  const words = new Words(label, size, b.face);
  if (words.w <= room) return b.put(words, 2);
  words.node.destroy();
  return b.put(new Words(label, (size * room) / words.w, b.face), 2);
}
/** 只有字的按鈕 */
export function ghost(id: string, label: string, parent: Node, tap: () => void, px = 24, py = 12, h = 0): Button {
  const b = new Button(id, parent, null, 1, 1, tap);
  const words = new Words(label, 17, b.face);
  b.size(words.w + px * 2, Math.max(h, words.h + py * 2));
  return b.put(words);
}

// ---------- 動畫 ----------

const from = new Vec3();
/** 進場：從 (dx,dy) 和 k 倍大小移到原位 */
export function enter(n: Node, wait: number, o: { dx?: number; dy?: number; k?: number; t?: number; easing?: 'backOut' | 'quartOut' | 'bounceOut' } = {}): void {
  const { dx = 0, dy = 0, k = 1, t = 0.32, easing = 'backOut' } = o;
  const to = n.position.clone();
  const size = n.scale.clone();
  n.setPosition(from.set(to.x + dx, to.y - dy, 0));
  n.setScale(size.x * k, size.y * k, 1);
  const fade = n.getComponent(UIOpacity) ?? n.addComponent(UIOpacity);
  fade.opacity = 0;
  tween(fade).delay(wait).to(Math.min(0.14, t), { opacity: 255 }).start();
  tween(n).delay(wait).to(t, { position: to, scale: size }, { easing }).start();
}
export { tween, Tween };
