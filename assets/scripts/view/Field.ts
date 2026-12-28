import { Label, Mask, Node, Sprite } from 'cc';
import { popupOf, t } from '../lang/index';
import { Effects } from '../fx/effects';
import type { G } from '../fx/jelly';
import { boing, squash } from '../fx/jelly';
import { COLOR, FOE } from '../fx/palette';
import { HEAVY, SPAWN } from '../sim/config';
import { exitOpen } from '../sim/course';
import { ramSpeedNow } from '../sim/handling';
import type { Level } from '../sim/levels';
import { clamp, lerp } from '../sim/rules';
import type { Enemy, GameEvent, World } from '../sim/types';
import type { ArtName } from './art';
import { notch, alpha, box, C, color, group, has, panel, Pen, picture, Pool, say, stretch, swap, text } from './kit';

const DEG = 180 / Math.PI;
const TAU = Math.PI * 2;
const SHIP_SIZE = 1.12;
const VENTS = [[6, -17, -0.8], [6, 17, 0.8]] as const;
/** 碎片特效的名稱換成素材名稱 */
const BIT: Record<string, ArtName> = { 'seeker/wingA': 'foe-wing-a', 'seeker/wingB': 'foe-wing-b', 'bit/seeker': 'bit-foe', 'bit/eye': 'bit-eye', 'bit/fang': 'bit-fang', 'bit/hull': 'bit-hull', 'comet/2/ouch': 'ship-2-ouch', 'comet/gun': 'gun' };

/** 把畫布的旋轉和縮放記下來，換成一串巢狀節點：沿任意方向擠壓不能只靠一個節點 */
class Squash implements G {
  private turn = 0;
  private i = 0;
  constructor(private chain: Node[]) {}
  begin(): void {
    this.turn = this.i = 0;
  }
  rotate(a: number): void {
    this.turn += a;
  }
  scale(x: number, y: number): void {
    const n = this.chain[this.i++]!;
    n.angle = -this.turn * DEG;
    n.setScale(x, y, 1);
    this.turn = 0;
  }
  end(aim: number, size: number): void {
    this.rotate(aim);
    this.scale(size, size);
    // 沒用到的節點歸零
    while (this.i < this.chain.length) this.scale(1, 1);
  }
}

/** 一隻靶子：尾巴、兩片翅膀、身體，和 main 的 acting.ts 同樣的動作 */
class Foe {
  readonly root: Node;
  private tail: Node;
  private wings: [Node, Node];
  private body: Node;
  private hitT = 9;
  private flash = 0;
  private open = 0;
  id = -1;
  constructor(parent: Node) {
    this.root = group('foe', parent);
    this.tail = picture('foe-tail', this.root);
    this.wings = [picture('foe-wing-a', this.root), picture('foe-wing-b', this.root)];
    this.body = picture('foe-0-open', this.root);
  }
  /** 出怪預告裡的樣子：半張嘴、拍翅膀 */
  preview(x: number, y: number, s: number, a: number, time: number): void {
    this.id = -1;
    this.root.setPosition(x, -y);
    this.root.angle = 90;
    this.root.setScale(s, s, 1);
    alpha(this.root, a);
    this.beat(time * 12);
    swap(this.body, 'foe-1-open');
  }
  private beat(a: number): void {
    const flap = Math.sin(a) * 0.3;
    this.tail.setPosition(0, -Math.sin(a + 1) * 1.5);
    this.tail.angle = -Math.sin(a + 1) * 0.12 * DEG;
    this.wings[0].setPosition(-1, 2);
    this.wings[0].angle = -flap * DEG;
    this.wings[1].setPosition(-1, -2);
    this.wings[1].angle = flap * DEG;
    this.wings[1].setScale(1, -1, 1);
  }
  draw(e: Enemy, x: number, y: number, px: number, py: number, time: number, dt: number): void {
    if (this.id !== e.id) {
      this.id = e.id;
      this.hitT = 9;
      this.flash = this.open = 0;
    }
    this.hitT = e.flash > this.flash ? 0 : this.hitT + dt;
    this.flash = e.flash;
    const t = time + e.id * 1.7;
    const hit = this.hitT < 0.12;
    const dist = Math.hypot(px - x, py - y);
    const want = dist < 80 ? 0.5 + 0.5 * Math.sin(time * 26) : dist < 190 ? 1 : 0.32 + 0.3 * Math.sin(t * 3);
    this.open += (want - this.open) * (1 - Math.exp((dist < 80 ? -40 : -14) * dt));
    const along = 1 + Math.min(0.1, Math.hypot(e.vx, e.vy) / 2600);
    const born = e.age < 0.4 ? 1 - boing(e.age * 1.1) * 0.75 : 1;
    const hurt = boing(this.hitT) * 0.34;
    const shake = hit ? 1.6 : 0;
    this.root.setPosition(x + Math.sin(time * 61 + e.id) * shake, -(y + Math.cos(time * 53 + e.id) * shake));
    this.root.angle = -e.angle * DEG;
    this.root.setScale(born * along * (1 - hurt), (born / Math.sqrt(along)) * (1 + hurt * 0.8), 1);
    this.beat(t * 12);
    const jaw = this.open > 0.66 ? 2 : this.open > 0.25 ? 1 : 0;
    const blink = (time * (0.3 + (e.id % 5) * 0.03) + e.id * 0.617) % 1 < 0.035;
    swap(this.body, `foe-${jaw}-${hit ? 'hit' : blink ? 'blink' : 'open'}`);
  }
}

/** 把世界畫成 Cocos 節點。只讀狀態和事件，不改規則；特效的計算和 main 是同一份（fx/effects.ts） */
export class Field {
  readonly root: Node;
  readonly fx = new Effects();
  private flip = false;
  private scale = 1;
  private x = 0;
  private y = 0;
  private dt = 0;
  /** 太空塵停下來就不用重畫 */
  private stir = 1;
  private lastAim = 0;
  /** 場上的東西不能畫出邊界，全部裝在遮罩裡 */
  private inside: Node;
  private level: Node;
  private walls: Node[] = [];
  private fire: Pen;
  private mines: Pool;
  private holes: Pool;
  private tips: Pen;
  private omens: Foe[] = [];
  private omenLayer: Node;
  private heavies: Pool;
  private seeks: Pool;
  private alarm: Pen;
  private aura: Pen;
  private tailGun: Node;
  private spark: Node;
  private w = 1;
  private h = 1;
  private exit: Node;
  private sign: Node;
  private dust: Pen;
  private trail: Pen;
  private rings: Pen;
  private sparks: Pen;
  private gems: Pool;
  private shots: Pool;
  private puffs: Pool;
  private bits: Node[] = [];
  private bitLayer: Node;
  private booms: Node[] = [];
  private boomLayer: Node;
  private foes: Foe[] = [];
  private foeLayer: Node;
  private shades: Node[];
  private frame: Node;
  private halo: Pen;
  private ship: Node;
  private squash: Squash;
  private body: Node;
  private gun: Node;
  private muzzle: Node;
  private vents: Node[];
  private words: Label[] = [];
  private wordLayer: Node;
  private guide: Node;
  private arrow: Pen;
  private labels!: [Label, Label];
  private cross: Pen;
  private dot: Node;

  constructor(parent: Node) {
    this.root = group('field', parent);
    const { root } = this;
    const inside = (this.inside = group('inside', root));
    box(inside).setAnchorPoint(0, 1);
    inside.addComponent(Mask).type = Mask.Type.GRAPHICS_RECT;
    const layer = (name: string) => group(name, inside);
    const over = (name: string) => group(name, root);
    this.dust = new Pen(inside, 'dust');
    this.level = layer('level');
    this.walls = [picture('wall-0', this.level), picture('wall-1', this.level)];
    this.exit = picture('exit-shut', this.level);
    this.sign = picture('lock', this.level);
    this.trail = new Pen(inside, 'trail');
    this.fire = new Pen(inside, 'fire');
    this.mines = new Pool('mine-0', layer('mines'));
    this.holes = new Pool('hole', layer('holes'));
    this.omenLayer = layer('omens');
    this.tips = new Pen(inside, 'tips');
    this.rings = new Pen(inside, 'rings');
    this.puffs = new Pool('puff-smoke', layer('puffs'));
    this.gems = new Pool('shard', layer('gems'));
    this.boomLayer = layer('booms');
    this.shots = new Pool('bolt', layer('shots'));
    this.heavies = new Pool('heavy', layer('heavies'));
    this.seeks = new Pool('seek', layer('seeks'));
    this.foeLayer = layer('foes');
    this.bitLayer = layer('bits');
    this.sparks = new Pen(inside, 'sparks');
    // 場地外面同一張背景，壓暗一點
    this.shades = [0, 1, 2, 3].map(() => picture('white', root, '#160f2e80'));
    this.frame = panel('frame', root, 15);
    this.alarm = new Pen(root, 'alarm');
    this.halo = new Pen(root, 'halo');
    this.ship = over('ship');
    const chain = [group('a', this.ship)];
    while (chain.length < 4) chain.push(group('b', chain[chain.length - 1]!));
    this.squash = new Squash(chain);
    const hull = chain[3]!;
    this.vents = VENTS.map(() => picture('flame-0', hull));
    this.muzzle = picture('flame-0', hull);
    this.tailGun = picture('gun', hull);
    this.tailGun.setPosition(-2, 0);
    this.tailGun.angle = 180;
    this.tailGun.setScale(0.86, 0.86, 1);
    this.gun = picture('gun', hull);
    this.body = picture('ship-0-calm', hull);
    this.spark = picture('spark', hull);
    this.spark.setPosition(34, 0);
    this.aura = new Pen(root, 'aura');
    this.wordLayer = over('words');
    this.guide = over('guide');
    this.arrow = new Pen(this.guide, 'arrow');
    this.relabel();
    this.cross = new Pen(root, 'cross');
    this.dot = picture('dot', this.cross.node);
    this.dot.setScale(0.3, 0.3, 1);
    this.aimMark();
  }

  /** 場地左上角在畫面的哪裡。直向時 x、y 對調：先轉 90 度再翻面，和網頁版的做法得到同一個畫面 */
  place(x: number, y: number, scale: number, flip: boolean, w: number, h: number): void {
    Object.assign(this, { x, y, scale, flip, w, h });
    box(this.inside).setContentSize(w, h);
    this.root.setScale(scale, flip ? -scale : scale, 1);
    for (const p of [this.dust, this.trail, this.fire, this.tips, this.rings, this.sparks, this.alarm, this.halo, this.aura, this.arrow, this.cross]) p.zoom = scale;
    this.haloKey = '';
    this.root.angle = flip ? -90 : 0;
    ([[-900, -900, w + 1800, 900], [-900, h, w + 1800, 900], [-900, 0, 900, h], [w, 0, 900, h]] as const).forEach(([a, b, c, d], i) => {
      this.shades[i]!.setPosition(a, -b);
      this.shades[i]!.setScale(c / 8, d / 8, 1);
    });
    // 框的素材比場地大一圈描邊
    this.frame.setPosition(w / 2, -h / 2);
    stretch(this.frame, w + 9, h + 9);
    this.stir = 1;
  }
  /** 語言換了：首頁兩個標示的字要跟著換。字型也不同，所以整個重做 */
  relabel(): void {
    for (const l of this.labels ?? []) l.node.destroy();
    this.labels = [text(t().home.shipSide, 18, this.guide, { tint: C.shard, line: 3 }), text(t().home.shotSide, 18, this.guide, { tint: '#4fd9ff', line: 3 })];
    for (const l of this.words) l.node.destroy();
    this.words = [];
  }
  /** 換場地。首頁的示範沒有關卡 */
  reset(w: number, h: number, level: Level | null): void {
    this.fx.reset(w, h);
    // 黃框和外面壓暗的部分是關卡的界線，首頁的示範鋪滿整個畫面，沒有界線
    this.frame.active = level !== null;
    for (const n of this.shades) n.active = level !== null;
    const exit = level?.goal.kind === 'exit';
    // 牆的素材只有第 1 關的
    for (const n of this.walls) n.active = !!level?.blocks.length;
    this.exit.active = this.sign.active = exit;
    this.level.active = level !== null;
    this.guide.active = false;
    this.lastAim = 0;
    this.stir = 1;
    this.haloKey = '';
  }
  toScreen(x: number, y: number): { x: number; y: number } {
    return { x: this.x + (this.flip ? y : x) * this.scale, y: this.y + (this.flip ? x : y) * this.scale };
  }
  /** 不能跟著場地翻轉的東西（碎片、鎖、文字）：場地翻轉的那個變換做兩次就回到原樣 */
  private upright(n: Node, sx = 1, sy = 1): void {
    n.angle = this.flip ? -90 : 0;
    n.setScale(sx, this.flip ? -sy : sy, 1);
  }
  consume(events: GameEvent[]): void {
    if (events.length) this.stir = 2.5;
    this.fx.consume(events);
  }
  update(dt: number, world: World): void {
    this.dt = dt;
    this.stir -= dt;
    this.fx.update(dt, world);
  }

  /** alpha 是兩個模擬步之間的內插比例；cross 是滑鼠在場地上的位置。回傳船在畫面上的位置和震動，給背景用 */
  draw(world: World, a: number, time: number, cross: { x: number; y: number } | null): { x: number; y: number; kx: number; ky: number } {
    const { fx } = this;
    const s = fx.shake * fx.shake * 20;
    const sx = (Math.sin(time * 71) * s + fx.kickX) * this.scale;
    const sy = (Math.cos(time * 83) * s + fx.kickY) * this.scale;
    const [ox, oy] = this.flip ? [sy, sx] : [sx, sy];
    this.root.setPosition(this.x + ox, -(this.y + oy));

    if (this.stir > 0) {
      this.dust.clear();
      fx.grid.draw(this.dust as unknown as CanvasRenderingContext2D, '#a99fe0');
    }
    if (this.exit.active) this.drawExit(world, time);
    this.drawTrail();
    this.drawFire(world, time);
    this.drawOmens(world, time);
    this.drawRings();
    this.drawSmoke();
    this.drawGems(world, a, time);
    this.drawBooms();
    const sets = [this.shots, this.heavies, this.seeks];
    for (const q of sets) q.begin();
    for (const q of world.shots) {
      const n = (q.heavy ? this.heavies : q.homing ? this.seeks : this.shots).next();
      const k = q.heavy ? q.r / 11 : q.homing ? 1 : q.r / 5;
      n.setPosition(lerp(q.px, q.x, a), -lerp(q.py, q.y, a));
      n.angle = -Math.atan2(q.vy, q.vx) * DEG;
      n.setScale(k, q.heavy ? k * (1 + 0.08 * Math.sin(time * 60)) : k, 1);
    }
    for (const q of sets) q.end();
    const p = world.player;
    world.enemies.forEach((e, i) => {
      const f = (this.foes[i] ??= new Foe(this.foeLayer));
      f.root.active = true;
      f.draw(e, lerp(e.px, e.x, a), lerp(e.py, e.y, a), p.x, p.y, time, this.dt);
    });
    for (let i = world.enemies.length; i < this.foes.length; i++) {
      this.foes[i]!.root.active = false;
      this.foes[i]!.id = -1;
    }
    this.drawBits();
    this.drawSparks();
    this.drawAlarm(world, time);
    const x = lerp(p.px, p.x, a);
    const y = lerp(p.py, p.y, a);
    this.ship.active = this.halo.node.active = fx.shipVisible;
    if (fx.shipVisible) this.drawShip(world, x, y, time);
    this.drawAura(world, x, y, time);
    this.drawWords();
    if (world.demo) this.drawGuide(world);
    this.cross.node.active = cross !== null;
    if (cross) {
      this.cross.node.setPosition(cross.x, -cross.y);
      this.dot.getComponent(Sprite)!.color = color(p.heavyCd === 0 ? COLOR.pop : C.ink);
    }
    return { ...this.toScreen(x, y), kx: ox, ky: oy };
  }

  private drawExit(world: World, time: number): void {
    const c = world.course!;
    const { goal } = c.level;
    if (goal.kind !== 'exit') return;
    const open = exitOpen(world) || c.outro > 0 || c.result?.win === true;
    swap(this.exit, open ? 'exit-open' : 'exit-shut');
    swap(this.sign, open ? 'flag' : 'lock');
    this.exit.setPosition(goal.x, -goal.y);
    this.exit.angle = open ? -time * 0.5 * DEG : 0;
    const hop = open ? Math.abs(Math.sin(time * 4)) * 4 : 0;
    // 旗子往畫面的上方跳
    this.sign.setPosition(goal.x - (this.flip ? hop : 0), -(goal.y - (this.flip ? 0 : hop)));
    this.upright(this.sign);
  }
  /** 尾焰和地雷。火是一團團疊在一起：先全部描邊、再塗色、最後白芯，看起來連成一片 */
  private drawFire(world: World, time: number): void {
    const { fire } = this;
    fire.clear();
    if (world.flames.length) {
      const list = world.flames.map((f, i) => {
        const k = f.life / world.gun.flameLife;
        return [f.x + Math.sin(time * 13 + i) * 2, f.y + Math.cos(time * 11 + i) * 2, 3 + 12 * Math.sqrt(k), 0.7 * k] as const;
      });
      for (const [c, grow] of [[C.out, 2.8], [COLOR.flame, 0], [C.ink, -1]] as const) {
        let any = false;
        for (const [x, y, r, core] of list) {
          const q = grow < 0 ? r * core : r + grow;
          if (q < 0.6) continue;
          fire.circle(x, y, q);
          any = true;
        }
        if (any) fire.fill(c);
      }
    }
    this.mines.begin();
    for (const m of world.mines) {
      fire.wire((p) => p.dashes(m.x, m.y, world.gun.mineR, 12, 11, -time * 24), COLOR.flame, 2.4, 0.7);
      // 快引爆時睜眼、一脹一縮
      const soon = m.t < 0.5;
      const s = 1.05 + (soon ? 0.16 : 0.04) * Math.sin(time * (soon ? 34 : 7));
      const n = this.mines.next();
      swap(n, soon ? 'mine-1' : 'mine-0');
      n.setPosition(m.x, -m.y);
      this.upright(n, s, s);
    }
    this.mines.end();
  }
  /** 出怪預告：帶刺的洞越開越大，裡面看得到要出來的是誰，四個箭頭往內收 */
  private drawOmens(world: World, time: number): void {
    const { tips } = this;
    tips.clear();
    this.holes.begin();
    world.warnings.forEach((m, i) => {
      const k = clamp(1 - m.t / SPAWN.warn, 0, 1);
      const n = this.holes.next();
      n.setPosition(m.x, -m.y);
      n.angle = -time * 1.4 * DEG;
      n.setScale(0.3 + 0.7 * k, 0.3 + 0.7 * k, 1);
      const f = (this.omens[i] ??= new Foe(this.omenLayer));
      f.root.active = true;
      f.preview(m.x, m.y, lerp(0.3, 0.86, k) * (1 + 0.05 * Math.sin(time * 18)), 0.45 + 0.55 * k, time);
      const r = lerp(66, 40, k);
      const arrows = () => {
        for (let j = 0; j < 4; j++) {
          const a = time * 1.6 + (j * TAU) / 4;
          tips.moveTo(m.x + Math.cos(a) * r, m.y + Math.sin(a) * r)
            .lineTo(m.x + Math.cos(a - 0.16) * (r + 14), m.y + Math.sin(a - 0.16) * (r + 14))
            .lineTo(m.x + Math.cos(a + 0.16) * (r + 14), m.y + Math.sin(a + 0.16) * (r + 14)).close();
        }
      };
      arrows();
      tips.stroke(C.out, 5, 1);
      arrows();
      tips.fill(FOE[m.kind][0]);
    });
    this.holes.end();
    for (let i = world.warnings.length; i < this.omens.length; i++) this.omens[i]!.root.active = false;
  }
  /** 受擊時框閃白、四角跳出紅色三角；只剩一格血時框變紅、一直脈動 */
  private drawAlarm(world: World, time: number): void {
    const { alarm, w, h } = this;
    const { hurtFlash } = this.fx;
    const last = world.player.hp === 1 && !world.demo && !world.over;
    const red = Math.max(last ? 0.55 : 0, hurtFlash);
    alarm.clear();
    if (red <= 0) return;
    const beat = last ? 1.5 + 1.5 * Math.sin(time * 6) : 0;
    if (last || hurtFlash > 0.4) {
      alarm.round(0, 0, w, h, 6).stroke(C.out, 9 + beat * 2, 1);
      alarm.round(0, 0, w, h, 6).stroke(hurtFlash > 0.4 ? C.ink : COLOR.threat, 3.4 + beat, 1);
    }
    const d = 60 * red + beat * 3;
    for (const [x, y, dx, dy] of [[0, 0, 1, 1], [w, 0, -1, 1], [w, h, -1, -1], [0, h, 1, -1]] as const) {
      alarm.moveTo(x, y).lineTo(x + dx * d, y).lineTo(x + dx * d * 0.28, y + dy * d * 0.28).lineTo(x, y + dy * d).close();
    }
    alarm.fill(COLOR.threat, 0.7);
  }
  /** 蓄力圈、護盾、衝撞裝甲的衝擊波 */
  private drawAura(world: World, x: number, y: number, time: number): void {
    const { aura } = this;
    const p = world.player;
    aura.clear();
    if (world.demo || !this.fx.shipVisible) return;
    if (p.charging) aura.wire((q) => q.circle(x, y, lerp(66, 36, p.charge)), p.charge >= 1 ? COLOR.pop : C.ink, 2.4 + p.charge * 3);
    // 很久的無敵才畫泡泡，受傷後的短暫無敵只閃爍
    if (p.invuln > 1.6) {
      const r = 31 * (1 + Math.sin(time * 7) * 0.03);
      aura.circle(x, y, r).fill(C.ship, 0.2);
      aura.wire((q) => q.dashes(x, y, r, 30, 9, -time * 40), C.ink, 3.4);
    }
    if (world.gun.ramDmg > 0 && Math.hypot(p.vx, p.vy) >= ramSpeedNow(world)) {
      const push = 1 + 0.06 * Math.sin(time * 40);
      const a = Math.atan2(p.vy, p.vx);
      const c = Math.cos(a) * push;
      const s = Math.sin(a) * push;
      const at = (u: number, v: number) => [x + u * c - v * s, y + u * s + v * c] as const;
      const bow = () => aura.moveTo(...at(8, -34)).curveTo(...at(34, -26), ...at(40, -10), ...at(42, 0)).curveTo(...at(40, 10), ...at(34, 26), ...at(8, 34))
        .curveTo(...at(24, 20), ...at(27, 10), ...at(27, 0)).curveTo(...at(27, -10), ...at(24, -20), ...at(8, -34)).close();
      bow().stroke(C.out, 6, 1);
      bow().fill(COLOR.pop);
    }
  }
  /** 尾跡：越來越細的色帶，一節一節接起來 */
  private drawTrail(): void {
    const { trail } = this;
    const t = this.fx.trail;
    trail.clear();
    if (t.length < 3) return;
    let old: number[] | null = null;
    for (let i = 1; i < t.length; i++) {
      const p = t[i - 1]!;
      const q = t[i]!;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < 0.4) continue;
      const k = (7.5 * q.life) / d;
      const now = [q.x + (q.y - p.y) * k, q.y - (q.x - p.x) * k, q.x - (q.y - p.y) * k, q.y + (q.x - p.x) * k];
      if (old) trail.moveTo(old[0]!, old[1]!).lineTo(now[0]!, now[1]!).lineTo(now[2]!, now[3]!).lineTo(old[2]!, old[3]!).close();
      old = now;
    }
    trail.fill(C.ship, 0.38);
  }
  /** 震波：墨線夾著一圈實色，越擴越細 */
  private drawRings(): void {
    const { rings } = this;
    rings.clear();
    for (const r of this.fx.rings) {
      const k = 1 - r.life / r.max;
      const w = r.width * (1 - k) ** 0.8;
      rings.circle(r.x, r.y, lerp(r.r, r.to, 1 - (1 - k) ** 3)).stroke(C.out, w + 3 * (1 - k), 1).stroke(r.color, w, 1);
    }
  }
  private drawSmoke(): void {
    this.puffs.begin();
    for (const q of this.fx.puffs) {
      const f = 1 - q.life / q.max;
      const k = (q.size / 20) * (f < 0.25 ? 0.4 + 2.4 * f : ((1 - f) / 0.75) ** 0.7);
      const n = this.puffs.next();
      swap(n, `puff-${q.tint as 'smoke' | 'steam' | 'dark' | 'blue'}`);
      n.setPosition(q.x, -q.y);
      n.angle = -(q.rot + f * 1.2) * DEG;
      n.setScale(k, k, 1);
    }
    this.puffs.end();
  }
  private drawGems(world: World, a: number, time: number): void {
    this.gems.begin();
    for (const s of world.shards) {
      if (s.life < 1.5 && Math.floor(s.life * 8) % 2 === 0) continue;
      const n = this.gems.next();
      const x = lerp(s.px, s.x, a);
      n.setPosition(x, -lerp(s.py, s.y, a));
      const turn = 0.55 + 0.45 * Math.abs(Math.cos(time * 3.4 + x * 0.01));
      this.upright(n, turn, 1.08 - turn * 0.08);
    }
    this.gems.end();
  }
  /** 漫畫爆炸：小亮點、炸到最大、中空的一圈往外散 */
  private drawBooms(): void {
    const list = this.fx.booms.filter((b) => b.wait <= 0);
    list.forEach((b, i) => {
      const n = (this.booms[i] ??= picture('boom-0', this.boomLayer));
      const f = 1 - b.life / b.max;
      const frame = f < 0.2 ? 0 : f < 0.56 ? 1 : 2;
      const k = (b.size / 46) * (frame === 0 ? 0.8 + f * 2.2 : frame === 1 ? 1.06 - Math.abs(f - 0.34) * 0.4 : 1.02 + (f - 0.56) * 0.5);
      n.active = true;
      const tint = b.tint as 'pop' | 'blue' | 'ash';
      swap(n, b.size > 85 ? `cloud-${frame}` : frame ? `boom-${frame}-${tint}` : 'boom-0');
      n.setPosition(b.x, -b.y);
      n.angle = -(b.rot + f * 0.5) * DEG;
      n.setScale(k, k, 1);
    });
    for (let i = list.length; i < this.booms.length; i++) this.booms[i]!.active = false;
  }
  private drawBits(): void {
    const list = this.fx.debris.filter((d) => BIT[d.art] && has(BIT[d.art]!));
    list.forEach((d, i) => {
      const name = BIT[d.art]!;
      const n = (this.bits[i] ??= picture(name, this.bitLayer));
      const k = d.scale * Math.min(1, (d.life / d.max) * 2.6);
      n.active = true;
      swap(n, name);
      n.setPosition(d.x, -d.y);
      n.angle = -d.rot * DEG;
      n.setScale(k, k, 1);
    });
    for (let i = list.length; i < this.bits.length; i++) this.bits[i]!.active = false;
  }
  /** 火花：頭粗尾尖的小三角，墨色打底，越飛越細 */
  private drawSparks(): void {
    const { sparks } = this;
    sparks.clear();
    const dart = (p: { x: number; y: number; vx: number; vy: number }, w: number, more: number) => {
      const v = Math.hypot(p.vx, p.vy) || 1;
      const ux = p.vx / v;
      const uy = p.vy / v;
      const back = v * 0.036 + 3 + more * 2;
      const x = p.x + ux * more;
      const y = p.y + uy * more;
      sparks.moveTo(x - uy * w, y + ux * w).lineTo(x + uy * w, y - ux * w).lineTo(x - ux * back, y - uy * back).close();
    };
    for (const [c, list] of this.fx.particles) {
      if (!list.length) continue;
      const size = (p: { life: number; max: number }) => 0.6 + 1.7 * (p.life / p.max);
      const big = list.filter((p) => size(p) > 1.5);
      for (const p of big) dart(p, size(p) + 1.7, 1.7);
      if (big.length) sparks.fill(C.out);
      for (const p of list) dart(p, size(p), 0);
      sparks.fill(c);
    }
  }
  private drawShip(world: World, x: number, y: number, time: number): void {
    const { fx } = this;
    const p = world.player;
    this.halo.node.active = !world.demo;
    if (!world.demo) {
      // 重擊的冷卻環：滿一圈就能用
      const ready = 1 - p.heavyCd / Math.max(HEAVY.cooldown, world.gun.heavyCd);
      const key = `${notch(ready)}`;
      if (this.haloKey !== key) {
        this.haloKey = key;
        this.halo.clear();
        this.halo.circle(0, 0, 36).stroke(C.out, 6, 1);
        if (ready >= 1) this.halo.circle(0, 0, 36).stroke(COLOR.ship, 3, 1);
        else if (ready > 0) this.halo.arc(0, 0, 36, -Math.PI / 2, -Math.PI / 2 + TAU * ready).stroke('#8f8bd0', 3, 1);
      }
      this.halo.node.setPosition(x, -y);
    }
    const hold = Math.max(p.charging ? p.charge : 0, p.wind);
    const swing = Math.atan2(Math.sin(p.aim - this.lastAim), Math.cos(p.aim - this.lastAim));
    this.lastAim = p.aim;
    if (Math.abs(swing) > 0.8) fx.jelly.poke(p.aim + Math.PI / 2, 0.16);
    const speed = Math.hypot(p.vx, p.vy);
    const kick = fx.muzzle * (1 + fx.muzzlePower * 5);
    // 蓄滿時發抖
    const [jx, jy] = hold > 0.6 ? [Math.sin(time * 90) * hold, Math.cos(time * 77) * hold] : [0, 0];
    this.ship.setPosition(x - Math.cos(p.aim) * kick + jx, -(y - Math.sin(p.aim) * kick + jy));
    this.squash.begin();
    fx.jelly.apply(this.squash, 1, Math.atan2(p.vy, p.vx), Math.min(0.13, speed / 4600));
    if (hold > 0) squash(this.squash, p.aim, 1 - 0.13 * hold, 1 + 0.1 * hold);
    this.squash.end(p.aim, SHIP_SIZE);
    alpha(this.ship, p.invuln > 0 && Math.floor(time * 16) % 2 === 0 ? 0.45 : 1);

    const wear = world.demo || p.hp >= p.maxHp ? 0 : p.hp === 1 ? 2 : 1;
    const face = fx.ouch > 0 ? 'ouch' : hold > 0.15 || fx.thrust > 0.55 ? 'fire' : (time * 0.29) % 1 < 0.035 ? 'blink' : wear === 2 ? 'worry' : 'calm';
    swap(this.body, `ship-${wear}-${face}` as ArtName);
    this.tailGun.active = world.gun.tail;
    // 蓄力時砲口聚出一顆星
    this.spark.active = hold > 0;
    if (hold > 0) {
      this.spark.angle = -time * 6 * DEG;
      this.spark.setScale(0.35 + hold * 0.7, 0.35 + hold * 0.7, 1);
    }
    const back = fx.muzzle * (4 + fx.muzzlePower * 8);
    this.gun.setPosition(-back, 0);
    const beat = `flame-${(Math.floor(time * 30) % 3) as 0 | 1 | 2}` as const;
    this.muzzle.active = fx.muzzle > 0.08;
    if (this.muzzle.active) {
      const k = (0.45 + 0.55 * fx.muzzle) * (1 + fx.muzzlePower * 0.7);
      swap(this.muzzle, beat);
      this.muzzle.setPosition(27 - back, 0);
      this.muzzle.setScale(k, 0.55 + 0.45 * k, 1);
    }
    this.vents.forEach((n, i) => {
      const [vx, vy, angle] = VENTS[i]!;
      n.active = fx.thrust > 0.05;
      if (!n.active) return;
      swap(n, beat);
      n.setPosition(vx, -vy);
      n.angle = -angle * DEG;
      n.setScale(0.62 * fx.thrust, 0.5 * Math.min(1, fx.thrust), 1);
    });
  }
  private haloKey = '';

  /** 得分：彈出來，最後縮掉 */
  private drawWords(): void {
    this.fx.popups.forEach((p, i) => {
      const l = (this.words[i] ??= text('', p.size, this.wordLayer, { line: 2.6 }));
      const s = Math.max(0, (1 - boing((p.max - p.life) * 1.3) * 0.6) * clamp(p.life * 7, 0, 1)) * (p.size / l.fontSize);
      l.node.active = true;
      say(l, popupOf(p.text));
      l.color = color(p.color);
      l.node.setPosition(p.x, -p.y);
      this.upright(l.node, s, s);
    });
    for (let i = this.fx.popups.length; i < this.words.length; i++) this.words[i]!.node.active = false;
  }
  /** 首頁：標出子彈方向和船的方向相反 */
  private drawGuide(world: World): void {
    const p = world.player;
    const speed = Math.hypot(p.vx, p.vy);
    const on = speed >= 90 && Math.cos(p.aim) * p.vx <= 0;
    this.guide.active = on;
    if (!on) return;
    const show = clamp((speed - 90) / 140, 0, 1);
    alpha(this.guide, show);
    this.arrow.fade = show;
    const a = Math.atan2(p.vy, p.vx);
    const at = (r: number, turn = a) => [p.x + Math.cos(turn) * r, p.y + Math.sin(turn) * r] as const;
    const [x1, y1] = at(94);
    this.arrow.clear();
    this.arrow.moveTo(...at(46)).lineTo(x1, y1)
      .moveTo(x1 - Math.cos(a - 0.7) * 16, y1 - Math.sin(a - 0.7) * 16).lineTo(x1, y1).lineTo(x1 - Math.cos(a + 0.7) * 16, y1 - Math.sin(a + 0.7) * 16)
      .stroke(C.out, 11, 1).stroke(C.shard, 5.5, 1);
    const put = (l: Label, x: number) => l.node.setPosition(clamp(x, 56, world.w - 56), -(p.y - 40));
    put(this.labels[0], p.x + Math.cos(a) * 72);
    put(this.labels[1], p.x + Math.cos(p.aim) * 84);
  }
  private aimMark(): void {
    const { cross } = this;
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4;
      cross.moveTo(Math.cos(a) * 9, Math.sin(a) * 9).lineTo(Math.cos(a) * 17, Math.sin(a) * 17);
    }
    cross.stroke(C.out, 7, 1).stroke(C.ink, 3.4, 1);
    cross.circle(0, 0, 2.4).stroke(C.out, 4, 1);
  }
}
