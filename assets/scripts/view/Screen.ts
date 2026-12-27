import { Label, Node, Sprite, UITransform } from 'cc';
import { goalText, starText, type LevelResult } from '../sim/campaign';
import type { Level } from '../sim/levels';
import type { World } from '../sim/types';
import type { LevelLayout } from './layout';
import { color, group, panel, picture, say, stretch, text } from './kit';

interface Box { x: number; y: number; w: number; h: number }
const inside = (b: Box, x: number, y: number): boolean => Math.abs(x - b.x) <= b.w / 2 && Math.abs(y - b.y) <= b.h / 2;

/** 一顆按鈕：九宮格底圖加文字。box 是在畫面上的位置（左上角為原點） */
class Button {
  readonly node: Node;
  readonly box: Box = { x: 0, y: 0, w: 0, h: 0 };
  private back: Node;
  constructor(parent: Node, gold: boolean, tap: () => void) {
    this.node = group('button', parent);
    this.back = panel(gold ? 'button-gold' : 'button', this.node, 17);
    this.node.on(Node.EventType.TOUCH_END, tap);
  }
  place(x: number, y: number, w: number, h: number): void {
    Object.assign(this.box, { x, y, w, h });
    this.node.setPosition(x, -y);
    this.node.getComponent(UITransform)!.setContentSize(w, h);
    stretch(this.back, w, h);
  }
}

/** 場地上方的資訊列，和開始、過關兩個畫面。所有位置都以畫面左上角為原點 */
export class Screen {
  private bar: Node;
  private time: Label;
  private gems: Label;
  private again: Button;
  private cover: Node;
  private shade: Node;
  private body: Node | null = null;
  private main: Button | null = null;
  private w = 0;
  private h = 0;
  private level: Level;
  private go: () => void;
  private show: (() => void) | null = null;

  constructor(parent: Node, level: Level, go: () => void) {
    this.level = level;
    this.go = go;
    this.bar = group('bar', parent);
    this.time = text('0:00', 17, this.bar, { ax: 0 });
    this.gems = text('', 17, this.bar);
    this.again = new Button(this.bar, false, go);
    picture('again', this.again.node).setPosition(0, 1);
    this.cover = group('cover', parent);
    this.shade = picture('white', this.cover);
    const dark = color('#1b1240').clone();
    dark.a = 205;
    this.shade.getComponent(Sprite)!.color = dark;
  }

  /** 這個位置是按鈕，不能當成開火 */
  covers(x: number, y: number): boolean {
    return inside(this.again.box, x, y);
  }

  resize(w: number, h: number, at: LevelLayout): void {
    this.w = w;
    this.h = h;
    const { field, unit, mode } = at;
    for (const l of [this.time, this.gems]) l.node.setScale(unit / 2, unit / 2, 1);
    if (mode === 'side') {
      // 手機橫向：資訊在場地左邊，按鈕在右邊
      const x = field.x / 2;
      this.time.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
      this.time.node.setPosition(x, -(field.y + 26));
      this.gems.node.setPosition(x, -(field.y + 58));
      this.again.place((field.x + field.w + w) / 2, field.y + 24, 40, 40);
    } else {
      const y = field.y - 4 - at.bar / 2;
      this.time.getComponent(UITransform)!.setAnchorPoint(0, 0.5);
      this.time.node.setPosition(Math.max(8, field.x + 6), -y);
      this.gems.node.setPosition(w / 2, -y);
      const size = at.bar - 2;
      this.again.place(Math.min(w - 4, field.x + field.w) - size / 2, y, size, size);
    }
    this.shade.setPosition(0, 0);
    this.shade.setScale(w / 8, h / 8, 1);
    this.show?.();
  }

  update(world: World): void {
    const c = world.course!;
    const need = c.level.goal.kind === 'exit' ? c.level.goal.need ?? 0 : 0;
    const s = Math.floor(c.t);
    say(this.time, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    say(this.gems, c.shards < need ? `碎片 ${c.shards}/${need}` : '出口開了');
  }

  hide(): void {
    this.show = null;
    this.cover.active = false;
    this.bar.active = true;
  }

  title(touch: boolean): void {
    this.open(() => {
      const { level } = this;
      this.stack([
        [this.word(`第 ${level.no} 關`, 20), 30],
        [this.word(level.name, 54, '#ffd23f', 5), 80],
        [this.word(goalText(level), 20), 34],
        [this.word(level.hint, 18, '#cdc4f2'), 34],
        [this.word(touch ? '按住螢幕拖曳就會開火' : '按住左鍵開火', 18, '#cdc4f2'), 48],
      ], '出發');
    });
  }
  won(r: LevelResult): void {
    this.open(() => {
      const { level } = this;
      const stars = group('stars', this.body);
      const gap = Math.min(120, this.room / 3);
      level.stars.forEach((s, i) => {
        const n = picture('star', stars, r.stars[i] ? '#ffd23f' : '#5c50a0');
        n.setPosition((i - 1) * gap, 18);
        text(starText(s, 'comet'), 12, stars, { width: gap - 2 }).node.setPosition((i - 1) * gap, -32);
      });
      this.stack([
        [this.word(`第 ${level.no} 關　${level.name}`, 20), 34],
        [this.word('過關！', 54, '#ffd23f', 5), 84],
        [stars, 116],
        [this.word(`花了 ${r.time.toFixed(1)} 秒，用了 ${r.shots} 發子彈`, 18), 48],
      ], '再玩一次');
    });
  }

  // ---------- 版面 ----------

  private open(make: () => void): void {
    this.show = () => {
      this.body?.destroy();
      this.body = group('body', this.cover);
      make();
    };
    this.cover.active = true;
    this.bar.active = false;
    this.show();
  }
  /** 整疊可能會放大，文字的寬度要先扣掉放大的部分 */
  private get room(): number {
    return Math.min(620, (this.w - 24) / Math.min(1.35, this.w / 340));
  }
  private word(value: string, size: number, tint?: string, line?: number): Node {
    return text(value, size, this.body!, { tint, line, width: this.room }).node;
  }
  /** 由上往下排，整疊置中；螢幕太矮就整疊縮小 */
  private stack(rows: readonly (readonly [Node, number])[], label: string): void {
    const tall = rows.reduce((n, [, h]) => n + h, 0) + 64;
    const k = Math.min(1.35, (this.h - 24) / tall, this.w / 340);
    const body = this.body!;
    body.setPosition(this.w / 2, -this.h / 2);
    body.setScale(k, k, 1);
    let y = tall / 2;
    for (const [n, h] of rows) {
      n.setPosition(0, y - h / 2);
      y -= h;
    }
    this.main = new Button(body, true, this.go);
    this.main.place(0, -(y - 32), 200, 60);
    text(label, 24, this.main.node, { tint: '#160f2e', line: 0 }).node.setPosition(0, 3);
  }
}
