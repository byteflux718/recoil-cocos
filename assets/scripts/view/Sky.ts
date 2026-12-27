import { Graphics, Mask, Node } from 'cc';
import type { ArtName } from './art';
import { group, paint, Pen, picture, Pool } from './kit';

/** 固定的假亂數，和 main 的 ink.ts 相同，星星才會在同樣的位置 */
const pick = (i: number, s: number): number => {
  const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
type Drift = readonly [x: number, y: number, speed: number, turn?: number];
interface Piece { art: ArtName; x: number; y: number; /** 越近移動越多 */ near: number; /** 自己慢慢飄多遠、多快、擺幾度 */ drift?: Drift }
interface Scene {
  base: string;
  stars: readonly [count: number, tint: string, seed: number];
  /** 漫畫網點：從多高開始、最大多大 */
  dots?: readonly [tint: string, from: number, max: number];
  pieces: readonly Piece[];
  banks: readonly (readonly [art: ArtName, y: number, near: number, tint: string])[];
}
/** 每一塊的位置照 main 的 scenery.ts（畫面寬高的比例），多了遠近 */
const SCENES = {
  isles: {
    base: '#2a2163', stars: [26, '#5c50a0', 1],
    pieces: [
      { art: 'moon', x: 0.86, y: 0.275, near: 0.5 }, { art: 'constellation', x: 0.2, y: 0.3, near: 0.4 },
      { art: 'isle-hut', x: 0.83, y: 0.47, near: 1.1, drift: [0, 3, 0.7] }, { art: 'isle-tree', x: 0.1, y: 0.58, near: 1.4, drift: [0, 3, 0.9] },
      { art: 'cloud-a', x: 0.12, y: 0.42, near: 1.2, drift: [14, 0, 0.16] }, { art: 'cloud-b', x: 0.6, y: 0.62, near: 1.6, drift: [18, 0, 0.13] },
    ],
    banks: [['bank-0', 0.8, 1.1, '#2f256b'], ['bank-1', 0.875, 1.6, '#352a76'], ['bank-2', 0.955, 2.2, '#3b3080']],
  },
  ringed: {
    base: '#152c55', stars: [30, '#436da8', 11], dots: ['#12284e', 0.5, 6],
    pieces: [
      { art: 'net', x: 0.7, y: 0.52, near: 0.4 }, { art: 'ringed', x: 0.16, y: 0.78, near: 0.9, drift: [0, 0, 0.3, 1.5] }, { art: 'planet', x: 0.4, y: 0.6, near: 0.6 },
      { art: 'station', x: 0.8, y: 0.23, near: 1.1, drift: [0, 4, 0.4, 2] }, { art: 'cloud-c', x: 0.93, y: 0.7, near: 1.5, drift: [14, 0, 0.15] }, { art: 'cloud-d', x: 0.2, y: 0.14, near: 1.3, drift: [16, 0, 0.12] },
    ],
    banks: [],
  },
} satisfies Record<string, Scene>;
export type SceneId = keyof typeof SCENES;
/** 雲海素材寬 900，左邊從 -20 開始 */
const STRIP = 900;

/** 一個場景：天空、星星、每座島、每層雲各自是一個節點，遠近不同，移動的多寡也不同 */
class Layers {
  readonly root: Node;
  private base: Node;
  private far: Node;
  private stars: Pool;
  private dots: Pool;
  private net: Pen | null;
  private pieces: Node[];
  private banks: { node: Node; fill: Node; strips: Node[] }[];
  private w = 1;
  private h = 1;
  private u = 1;

  private scene: Scene;

  constructor(parent: Node, scene: Scene) {
    this.scene = scene;
    this.root = group('scene', parent);
    this.base = picture('white', this.root, scene.base);
    this.far = group('far', this.root);
    this.net = scene.dots ? new Pen(this.far, 'net') : null;
    this.dots = new Pool('dot', group('dots', this.far));
    this.stars = new Pool('glint', group('stars', this.far));
    this.pieces = scene.pieces.map((p) => picture(p.art, this.root));
    this.banks = scene.banks.map(([art, , , tint]) => {
      const node = group('bank', this.root);
      const fill = picture('white', node, tint);
      return { node, fill, strips: [0, 1].map(() => picture(art, node)) };
    });
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    const { scene } = this;
    const u = (this.u = Math.max(0.9, Math.min(2, Math.sqrt((w * h) / (390 * 844)))));
    this.base.setPosition(-40, 40);
    this.base.setScale((w + 80) / 8, (h + 80) / 8, 1);
    this.dots.begin();
    this.stars.begin();
    const k = Math.sqrt(u);
    const [count, tint, seed] = scene.stars;
    for (let i = 0; i < count * u; i++) {
      const n = (i % 3 ? this.dots : this.stars).next();
      n.setPosition(pick(i, seed) * w, -pick(i, seed + 1) * h);
      n.angle = i % 3 ? 0 : 20 - pick(i, seed + 2) * 40;
      const s = i % 3 ? ((i % 3 === 1 ? 1.3 : 0.8) * k) / 8 : k * (i % 2 ? 1.3 : 0.85);
      n.setScale(s, s, 1);
      paint(n, tint, 1);
    }
    this.dots.end();
    this.stars.end();
    if (this.net && scene.dots) {
      const [ink, from, max] = scene.dots;
      const sx = 15 * u;
      const sy = 13 * u;
      this.net.clear();
      for (let y = 0; y * sy < h + sy; y++) {
        const r = max * u * ((y * sy) / h - from);
        if (r < 0.35) continue;
        for (let x = 0; x * sx < w + sx; x++) this.net.dot(x * sx + (y % 2) * sx * 0.5, y * sy, r);
      }
      this.net.fill(ink);
    }
    for (const n of this.pieces) n.setScale(u, u, 1);
    this.banks.forEach(({ fill, strips }) => {
      strips.forEach((n, i) => {
        // 畫面很寬時，第二段翻過來接在後面
        n.setScale(i ? -u : u, u, 1);
        n.setPosition(i ? -20 + 20 * u + STRIP * 2 * u : -20 + 20 * u, 0);
        n.active = !i || w + 60 > STRIP * u;
      });
      fill.setPosition(-60, -30 * u);
      fill.setScale((w + 120) / 8, (h + 60) / 8, 1);
    });
  }

  draw(x: number, y: number, kickX: number, kickY: number, time: number): void {
    const { w, h, u, scene } = this;
    const dx = (0.5 - x / w) * 18;
    const dy = (0.5 - y / h) * 18;
    this.far.setPosition(dx * 0.3 + kickX * 0.4, -(dy * 0.3 + kickY * 0.4));
    scene.pieces.forEach((p, i) => {
      const [ax, ay, speed, turn = 0] = p.drift ?? [0, 0, 0];
      const s = Math.sin(time * speed + i);
      const n = this.pieces[i]!;
      n.setPosition(w * p.x + dx * p.near + kickX * 0.6 + ax * s * u, -(h * p.y + dy * p.near * 0.8 + kickY * 0.6 + ay * s * u));
      if (turn) n.angle = turn * s;
    });
    scene.banks.forEach(([, fy, near], i) => {
      const sway = Math.sin(time * (0.22 + i * 0.05) + i * 1.7) * (2 + i * 2);
      this.banks[i]!.node.setPosition(dx * near * 0.7 + kickX * 0.6 + sway * u, -(h * fy + dy * near * 0.5 + kickY * 0.6 + Math.sin(time * 0.5 + i * 2) * 1.5 * u));
    });
  }
}

/** 首頁和關卡的背景。用到哪個場景才建立哪個 */
/** 換景要多久，和 main 一樣 */
const WIPE = 0.5;
export class Sky {
  readonly root: Node;
  private made = new Map<SceneId, Layers>();
  private now: Layers | null = null;
  private w = 1;
  private h = 1;
  /** 換景：新的背景放在這個遮罩裡，斜邊由左往右擦過去 */
  private curtain: Node;
  private edge: Graphics;
  private old: Layers | null = null;
  private wiped = 0;
  private last = 0;
  constructor(parent: Node) {
    this.root = group('sky', parent);
    this.curtain = group('curtain', this.root);
    const mask = this.curtain.addComponent(Mask);
    mask.type = Mask.Type.GRAPHICS_STENCIL;
    this.edge = mask.subComp as Graphics;
    this.curtain.active = false;
  }
  /** 目前是不是正在換景，測試用 */
  get wiping(): boolean {
    return this.old !== null;
  }
  private settle(): void {
    if (!this.old) return;
    this.old.root.active = false;
    this.old = null;
    this.now!.root.setParent(this.root);
    this.curtain.active = false;
  }
  private wipe(): void {
    const { w, h, edge } = this;
    const lean = h * 0.35;
    const x = -20 + (this.wiped / WIPE) * (w + lean + 40);
    edge.clear();
    edge.moveTo(-lean - 60, 20);
    edge.lineTo(x, 20);
    edge.lineTo(x - lean, -h - 20);
    edge.lineTo(-lean - 60, -h - 20);
    edge.close();
    edge.fill();
  }
  show(id: SceneId, wipe = false): void {
    this.settle();
    let s = this.made.get(id);
    if (!s) {
      this.made.set(id, (s = new Layers(this.root, SCENES[id])));
      s.resize(this.w, this.h);
    }
    if (this.now === s) return;
    s.root.active = true;
    if (this.now && wipe) {
      this.old = this.now;
      this.wiped = 0;
      this.curtain.active = true;
      this.curtain.setSiblingIndex(this.root.children.length - 1);
      s.root.setParent(this.curtain);
      this.now = s;
      this.wipe();
      return;
    }
    if (this.now) this.now.root.active = false;
    this.now = s;
  }
  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    for (const s of this.made.values()) s.resize(w, h);
  }
  /** (x, y) 是船在畫面上的位置，往反方向移；kick 是震動；time 讓雲慢慢飄 */
  draw(x: number, y: number, kickX: number, kickY: number, time: number): void {
    this.now?.draw(x, y, kickX, kickY, time);
    const dt = Math.min(1 / 30, Math.max(0, time - this.last));
    this.last = time;
    if (!this.old) return;
    this.old.draw(x, y, kickX, kickY, time);
    this.wiped += dt;
    if (this.wiped >= WIPE) this.settle();
    else this.wipe();
  }
}

/** 整頁介面的底：平塗、小星星、下緣兩層雲海。位置照 style.css 的 .screen.solid */
export class Night {
  readonly root: Node;
  private base: Node;
  private stars: Pool;
  private sea: { node: Node; pool: Pool }[];
  private stand: Node;
  private h = 1;

  constructor(parent: Node) {
    this.root = group('night', parent);
    this.base = picture('white', this.root, '#2a2163');
    this.stand = group('stars', this.root);
    this.stars = new Pool('stars', this.stand);
    this.sea = (['sea-a', 'sea-b'] as const).map((name) => {
      const node = group(name, this.root);
      return { node, pool: new Pool(name, node) };
    });
  }
  resize(w: number, h: number): void {
    this.h = h;
    this.base.setScale(w / 8, h / 8, 1);
    this.stars.begin();
    const x0 = (w / 2 - 140) % 280 - 280;
    // 上下各多一排，地圖捲動時會跟著慢慢移
    for (let y = -260; y < h + 260; y += 260) for (let x = x0; x < w; x += 280) this.stars.next().setPosition(x, -y);
    this.stars.end();
    const s0 = (w / 2 - 240) % 480 - 480;
    for (const { pool } of this.sea) {
      pool.begin();
      for (let x = s0 - 480; x < w + 480; x += 480) pool.next().setPosition(x, 0);
      pool.end();
    }
  }
  /** (x, y) 是內容捲了多少 */
  draw(time: number, x = 0, y = 0): void {
    const loop = (v: number, n: number) => ((v % n) + n) % n;
    this.stand.setPosition(-loop(x * 0.12, 280), loop(y * 0.12, 260));
    this.sea.forEach(({ node }, i) => {
      const k = i ? 0.3 : 0.18;
      node.setPosition(-loop(x * k + time * (i ? 5 : 2.5), 480), -(this.h - 170 + Math.sin(time * 0.6 + i * 2) * 2));
    });
  }
}
