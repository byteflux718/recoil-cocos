import { _decorator, Component, Label, Node, ResolutionPolicy, screen, sys, UITransform, view } from 'cc';
import { Controls } from './Controls';
import { LEVELS } from './sim/campaign';
import { STEP } from './sim/config';
import { clamp } from './sim/rules';
import type { World } from './sim/types';
import { createLevelWorld, step } from './sim/world';
import { Field } from './view/Field';
import { group, loadArt, panel, picture, stretch, swap } from './view/kit';
import { levelLayout, type LevelLayout } from './view/layout';
import { Screen } from './view/Screen';

const { ccclass } = _decorator;
type Phase = 'loading' | 'title' | 'playing' | 'won';
const level = LEVELS[0]!;

/** 唯一掛在場景上的元件：讀素材、建立畫面、跑主迴圈。規則全部在 sim/，這裡只負責時間和畫面切換 */
@ccclass('Main')
export class Main extends Component {
  private phase: Phase = 'loading';
  private world: World = createLevelWorld(level);
  private controls!: Controls;
  private field!: Field;
  private ui!: Screen;
  private sky!: Node;
  private frame!: Node;
  private top!: Node;
  private shades: Node[] = [];
  private at!: LevelLayout;
  private w = 0;
  private h = 0;
  private acc = 0;
  private phaseT = 0;
  private time = 0;
  /** 自動測試用：每一步的輸入 */
  private log: [number, number, number][] | null = null;

  start(): void {
    void loadArt().then(() => this.build());
  }

  private build(): void {
    this.controls = new Controls();
    // iPad 會自稱是電腦，所以也看主要的指標是不是手指
    this.controls.touch = sys.isMobile || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
    this.top = group('top', this.node);
    this.sky = picture('sky-tall', this.top);
    this.field = new Field(this.top, level.blocks.length);
    this.shades = [0, 1, 2, 3].map(() => picture('white', this.top, '#160f2e80'));
    this.frame = panel('frame', this.top, 15);
    this.ui = new Screen(this.top, level, () => this.begin());
    this.controls.blocked = (x, y) => this.phase !== 'playing' || this.ui.covers(x, y);
    this.resize();
    screen.on('window-resize', this.resize, this);
    screen.on('orientation-change', this.resize, this);
    this.hook();
    this.setPhase('title');
    this.ui.title(this.controls.touch);
  }

  /** 畫面單位等於 CSS 像素，版面計算才能和網頁版共用 */
  private resize(): void {
    const dpr = screen.devicePixelRatio;
    const { width, height } = screen.windowSize;
    this.w = width / dpr;
    this.h = height / dpr;
    const { w, h } = this;
    view.setDesignResolutionSize(w, h, ResolutionPolicy.EXACT_FIT);
    const safe = sys.getSafeAreaRect();
    const edges = { left: safe.x, right: Math.max(0, w - safe.x - safe.width), bottom: safe.y, top: Math.max(0, h - safe.y - safe.height) };
    this.at = levelLayout(level, w, h, edges, this.controls.touch);
    const { field, scale, flip } = this.at;
    this.top.setPosition(-w / 2, h / 2);

    // 背景蓋滿整個畫面，直向、橫向各用一張圖
    swap(this.sky, h > w ? 'sky-tall' : 'sky-wide');
    const s = this.sky.getComponent(UITransform)!;
    const k = Math.max(w / s.width, h / s.height);
    this.sky.setScale(k, k, 1);
    this.sky.setPosition((w - s.width * k) / 2, -(h - s.height * k) / 2);

    this.field.place(field.x, -field.y, scale, flip);
    // 場地外面壓暗
    const r = field.x + field.w;
    const b = field.y + field.h;
    ([[0, 0, w, field.y], [0, b, w, h - b], [0, field.y, field.x, field.h], [r, field.y, w - r, field.h]] as const).forEach(([x, y, a, c], i) => {
      const n = this.shades[i]!;
      n.setPosition(x, -y);
      n.setScale(Math.max(0, a) / 8, Math.max(0, c) / 8, 1);
    });
    // 框的素材外面多留了 8 單位給描邊
    this.frame.setPosition(field.x + field.w / 2, -(field.y + field.h / 2));
    this.frame.setScale(scale / 3, scale / 3, 1);
    stretch(this.frame, field.w / scale + 16, field.h / scale + 16);
    this.ui.resize(w, h, this.at);
  }

  private setPhase(p: Phase): void {
    this.phase = p;
    this.phaseT = 0;
  }
  private begin(): void {
    this.world = createLevelWorld(level);
    this.acc = 0;
    this.log?.splice(0);
    this.controls.release();
    this.field.reset();
    this.ui.hide();
    this.setPhase('playing');
  }

  private toScreen(x: number, y: number): { x: number; y: number } {
    const { field, scale, flip } = this.at;
    return { x: field.x + (flip ? y : x) * scale, y: field.y + (flip ? x : y) * scale };
  }

  update(gap: number): void {
    if (this.phase === 'loading') return;
    const dt = clamp(gap, 0, 0.1);
    this.time += dt;
    this.phaseT += dt;
    if (this.phase === 'playing') this.advance(dt);
    this.field.update(dt, this.world);
    this.field.draw(this.world, clamp(this.acc / STEP, 0, 1), this.time);
    this.ui.update(this.world);
  }

  private advance(dt: number): void {
    // 剛開始時緩緩加速，讓玩家有時間接手；和網頁版相同
    this.acc += dt * clamp(0.25 + this.phaseT * 1.6, 0, 1);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      const p = this.world.player;
      const order = this.controls.read(this.toScreen(p.x, p.y));
      if (this.at.flip) order.aim = Math.PI / 2 - order.aim;
      this.log?.push([1, order.aim, order.fire ? 1 : 0]);
      step(this.world, order, STEP);
      this.field.consume(this.world.events);
      const r = this.world.course!.result;
      if (r) {
        this.controls.release();
        this.setPhase('won');
        this.ui.won(r);
        break;
      }
    }
  }

  /** 網址加 #debug 才有：自動測試用來讀狀態，一般遊玩不會出現 */
  private hook(): void {
    if (typeof location === 'undefined' || !location.hash.includes('debug')) return;
    this.log = [];
    const self = this;
    Object.assign(globalThis, {
      __trial: {
        get phase() { return self.phase; },
        get world() { return self.world; },
        get layout() { return self.at; },
        get log() { return self.log; },
        toScreen: (x: number, y: number) => self.toScreen(x, y),
        /** 畫面上每段文字和按鈕的位置，檢查有沒有超出畫面或重疊 */
        boxes: () => {
          const out: { name: string; text: string; x: number; y: number; w: number; h: number }[] = [];
          const add = (n: Node, name: string, value: string) => {
            const b = n.getComponent(UITransform)!.getBoundingBoxToWorld();
            // 畫布節點永遠在畫面正中央
            const o = self.node.worldPosition;
            out.push({ name, text: value, x: b.x - o.x + self.w / 2, y: self.h / 2 - (b.y - o.y) - b.height, w: b.width, h: b.height });
          };
          self.node.walk((n) => {
            if (!n.activeInHierarchy) return;
            const l = n.getComponent(Label);
            if (l) add(n, 'text', l.string);
            else if (n.name === 'button') add(n, 'button', '');
          });
          return out;
        },
      },
    });
  }
}
