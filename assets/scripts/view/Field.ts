import { Color, Node, Sprite } from 'cc';
import { exitOpen } from '../sim/course';
import { clamp, lerp } from '../sim/rules';
import type { GameEvent, World } from '../sim/types';
import { color, group, picture, swap } from './kit';
import type { ArtName } from './art';

const mix = new Color();
const DEG = 180 / Math.PI;
const SHIP_SIZE = 1.12;
const VENTS = [[6, -17, -0.8], [6, 17, 0.8]] as const;

/** 重複使用的一組圖片節點：場上有幾個就顯示幾個 */
class Pool {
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
    n.active = true;
    return n;
  }
  end(): void {
    for (let i = this.used; i < this.list.length; i++) this.list[i]!.active = false;
  }
}

interface Bit { x: number; y: number; vx: number; vy: number; life: number; max: number; tint: string }
interface Ring { x: number; y: number; r: number; to: number; life: number; max: number; tint: string }
interface Puff { x: number; y: number; vx: number; vy: number; rot: number; life: number; max: number; size: number }

/** 把世界畫成 Cocos 節點。只讀狀態和事件，不改規則 */
export class Field {
  readonly root: Node;
  private flip = false;
  private ship: Node;
  private body: Node;
  private gun: Node;
  private muzzle: Node;
  private vents: Node[];
  private halo: Node;
  private exit: Node;
  private sign: Node;
  private gems: Pool;
  private shots: Pool;
  private bits: Pool;
  private rings: Pool;
  private puffs: Pool;
  private trail: Pool;
  private spark: Bit[] = [];
  private wave: Ring[] = [];
  private smoke: Puff[] = [];
  private path: { x: number; y: number; life: number }[] = [];
  private recoil = 0;
  private thrust = 0;
  private leak = 0;

  constructor(parent: Node, walls: number) {
    this.root = group('field', parent);
    const { root } = this;
    picture('dust', root);
    for (let i = 0; i < walls; i++) picture(`wall-${i}` as ArtName, root);
    this.exit = picture('exit-shut', root);
    this.sign = picture('lock', root);
    const layer = (name: string) => group(name, root);
    this.trail = new Pool('dot', layer('trail'));
    this.rings = new Pool('halo', layer('rings'));
    this.puffs = new Pool('puff', layer('puffs'));
    this.gems = new Pool('shard', layer('gems'));
    this.shots = new Pool('bolt', layer('shots'));
    this.bits = new Pool('dart', layer('bits'));
    this.halo = picture('ring', root, '#38d3ff');
    this.ship = group('ship', root);
    this.vents = VENTS.map(() => picture('flame-0', this.ship));
    this.muzzle = picture('flame-0', this.ship);
    this.gun = picture('gun', this.ship);
    this.body = picture('ship', this.ship);
  }

  /** 場地左上角在畫面的哪裡。直向時 x、y 對調：先轉 90 度再翻面，和網頁版的做法得到同一個畫面 */
  place(x: number, y: number, scale: number, flip: boolean): void {
    this.flip = flip;
    this.root.setPosition(x, y);
    this.root.setScale(scale, flip ? -scale : scale, 1);
    this.root.angle = flip ? -90 : 0;
  }
  /** 不能跟著場地翻轉的東西（碎片、鎖、旗子） */
  private upright(n: Node, sx = 1, sy = 1): void {
    // 場地翻轉的那個變換做兩次就回到原樣，所以再套一次即可
    n.angle = this.flip ? -90 : 0;
    n.setScale(sx, this.flip ? -sy : sy, 1);
  }

  reset(): void {
    this.spark = [];
    this.wave = [];
    this.smoke = [];
    this.path = [];
    this.recoil = this.thrust = 0;
  }

  // ---------- 特效 ----------

  private burst(x: number, y: number, tint: string, n: number, speed: number, angle: number, spread: number, life: number): void {
    for (let i = 0; i < n && this.spark.length < 90; i++) {
      const a = angle + (Math.random() * 2 - 1) * spread;
      const v = speed * (0.25 + 0.75 * Math.random());
      const max = life * (0.5 + 0.5 * Math.random());
      this.spark.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, tint });
    }
  }
  consume(events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.type === 'shot') {
        this.recoil = 1;
        this.thrust = 0.8;
        this.burst(e.x, e.y, '#38d3ff', 2, 420, e.aim, 0.35, 0.16);
      } else if (e.type === 'shard') {
        this.burst(e.x, e.y, '#55f0a0', 8, 260, 0, Math.PI, 0.35);
        this.wave.push({ x: e.x, y: e.y, r: 8, to: 30, life: 0.25, max: 0.25, tint: '#55f0a0' });
      } else if (e.type === 'exitOpen' || e.type === 'goal') {
        this.burst(e.x, e.y, '#ffe26a', 26, 460, 0, Math.PI, 0.6);
        this.wave.push({ x: e.x, y: e.y, r: 30, to: e.type === 'goal' ? 260 : 120, life: 0.5, max: 0.5, tint: '#ffe26a' });
      } else if ((e.type === 'wall' || (e.type === 'block' && e.who === 'ship')) && e.speed > 120) {
        const k = Math.min(1, e.speed / 700);
        this.burst(e.x, e.y, '#38d3ff', Math.round(4 + 10 * k), 320 * k + 60, Math.atan2(e.ny, e.nx), 1.2, 0.35);
        for (let i = 0; k > 0.45 && i < 2; i++) {
          const a = Math.random() * 6.28;
          this.smoke.push({ x: e.x, y: e.y, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, rot: a, life: 0.3, max: 0.3, size: 9 });
        }
      } else if (e.type === 'shotWall' || (e.type === 'block' && e.who === 'shot')) {
        this.burst(e.x, e.y, '#38d3ff', 2, 180, e.type === 'block' ? Math.atan2(e.ny, e.nx) : 0, e.type === 'block' ? 1.1 : Math.PI, 0.2);
      }
    }
  }
  update(dt: number, world: World): void {
    const p = world.player;
    this.recoil *= Math.exp(-22 * dt);
    this.thrust *= Math.exp(-14 * dt);
    this.spark = this.spark.filter((b) => {
      const k = Math.exp(-3.2 * dt);
      b.vx *= k;
      b.vy *= k;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      return (b.life -= dt) > 0;
    });
    this.wave = this.wave.filter((r) => (r.life -= dt) > 0);
    this.smoke = this.smoke.filter((q) => {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      return (q.life -= dt) > 0;
    });
    this.path = this.path.filter((q) => (q.life -= dt * 2) > 0);
    this.leak += dt;
    if (this.leak > 0.016 && Math.hypot(p.vx, p.vy) > 40) {
      this.leak = 0;
      this.path.push({ x: p.x, y: p.y, life: 1 });
    }
  }

  // ---------- 每個畫面 ----------

  /** alpha 是兩個模擬步之間的內插比例 */
  draw(world: World, alpha: number, time: number): void {
    const p = world.player;
    const c = world.course!;
    const goal = c.level.goal;
    const open = exitOpen(world) || c.outro > 0 || c.result?.win === true;
    if (goal.kind === 'exit') {
      swap(this.exit, open ? 'exit-open' : 'exit-shut');
      swap(this.sign, open ? 'flag' : 'lock');
      this.sign.setPosition(goal.x, -goal.y);
      this.upright(this.sign);
    }

    this.trail.begin();
    for (const q of this.path) {
      const n = this.trail.next();
      n.setPosition(q.x, -q.y);
      n.setScale(q.life * 0.95, q.life * 0.95, 1);
      this.paint(n, '#38d3ff', 0.16);
    }
    this.trail.end();

    this.rings.begin();
    for (const r of this.wave) {
      const f = 1 - r.life / r.max;
      const k = lerp(r.r, r.to, 1 - (1 - f) ** 2) / 46;
      const n = this.rings.next();
      n.setPosition(r.x, -r.y);
      n.setScale(k, k, 1);
      this.paint(n, r.tint, 1 - f);
    }
    this.rings.end();

    this.puffs.begin();
    for (const q of this.smoke) {
      const f = 1 - q.life / q.max;
      const k = (q.size / 20) * (f < 0.25 ? 0.4 + 2.4 * f : ((1 - f) / 0.75) ** 0.7);
      const n = this.puffs.next();
      n.setPosition(q.x, -q.y);
      n.angle = -(q.rot + f * 1.2) * DEG;
      n.setScale(k, k, 1);
    }
    this.puffs.end();

    this.gems.begin();
    for (const s of world.shards) {
      const n = this.gems.next();
      const x = lerp(s.px, s.x, alpha);
      n.setPosition(x, -lerp(s.py, s.y, alpha));
      const turn = 0.55 + 0.45 * Math.abs(Math.cos(time * 3.4 + x * 0.01));
      this.upright(n, turn, 1.08 - turn * 0.08);
    }
    this.gems.end();

    this.shots.begin();
    for (const s of world.shots) {
      const n = this.shots.next();
      n.setPosition(lerp(s.px, s.x, alpha), -lerp(s.py, s.y, alpha));
      n.angle = -Math.atan2(s.vy, s.vx) * DEG;
      n.setScale(s.r / 5, s.r / 5, 1);
    }
    this.shots.end();

    this.bits.begin();
    for (const b of this.spark) {
      const n = this.bits.next();
      const v = Math.hypot(b.vx, b.vy);
      n.setPosition(b.x, -b.y);
      n.angle = -Math.atan2(b.vy, b.vx) * DEG;
      n.setScale((v * 0.036 + 3) / 14, 0.35 + 0.65 * (b.life / b.max), 1);
      this.paint(n, b.tint, 1);
    }
    this.bits.end();

    const x = lerp(p.px, p.x, alpha);
    const y = lerp(p.py, p.y, alpha);
    this.halo.setPosition(x, -y);
    this.ship.setPosition(x - Math.cos(p.aim) * this.recoil, -(y - Math.sin(p.aim) * this.recoil));
    this.ship.angle = -p.aim * DEG;
    this.ship.setScale(SHIP_SIZE, SHIP_SIZE, 1);
    swap(this.body, this.thrust > 0.55 ? 'ship-fire' : (time * 0.29) % 1 < 0.035 ? 'ship-blink' : 'ship');
    const back = this.recoil * 4;
    this.gun.setPosition(-back, 0);
    const beat = `flame-${Math.floor(time * 30) % 3}` as ArtName;
    this.muzzle.active = this.recoil > 0.08;
    if (this.muzzle.active) {
      const k = 0.45 + 0.55 * this.recoil;
      swap(this.muzzle, beat);
      this.muzzle.setPosition(27 - back, 0);
      this.muzzle.setScale(k, 0.55 + 0.45 * k, 1);
    }
    this.vents.forEach((n, i) => {
      const [vx, vy, a] = VENTS[i]!;
      n.active = this.thrust > 0.05;
      if (!n.active) return;
      swap(n, beat);
      n.setPosition(vx, -vy);
      n.angle = -a * DEG;
      n.setScale(0.62 * this.thrust, 0.5 * clamp(this.thrust, 0, 1), 1);
    });
  }

  private paint(n: Node, tint: string, alpha: number): void {
    mix.set(color(tint));
    mix.a = Math.round(alpha * 255);
    n.getComponent(Sprite)!.color = mix;
  }
}
