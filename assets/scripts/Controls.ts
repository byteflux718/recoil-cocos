import { EventMouse, EventTouch, Input, input, view } from 'cc';
import type { Input as Order } from './sim/types';

const DEAD_ZONE = 9;
const STICK = 64;
/** 放開時離中心這麼近就取消蓄力 */
const CANCEL = 16;

/**
 * 滑鼠：指哪打哪，左鍵連射、右鍵或空白鍵重擊。觸控：按下的地方是搖桿中心，往哪拖就往哪開槍；第二指或重擊鈕是重擊。
 * 手感的數字和 main 的 input.ts 相同，事件改用 Cocos 的 input。座標一律換成左上角為原點的畫面單位。
 */
export class Controls {
  touch = false;
  mouse = { x: 0, y: 0, seen: false };
  stick: { id: number; ox: number; oy: number; x: number; y: number } | null = null;
  /** 這個位置要留給按鈕，不算開火 */
  blocked: (x: number, y: number) => boolean = () => false;
  /** 重擊鈕的範圍 */
  onHeavy: (x: number, y: number) => boolean = () => false;
  private fire = false;
  private aim = 0;
  /** 目前壓著重擊的來源（滑鼠右鍵、空白鍵、各根手指） */
  private heavy = new Set<string>();
  /** 按下又放開比一個畫面還快時，仍保留一次 */
  private heavyTap = false;
  private cancel = false;

  constructor() {
    input.on(Input.EventType.TOUCH_START, this.down, this);
    input.on(Input.EventType.TOUCH_MOVE, this.move, this);
    input.on(Input.EventType.TOUCH_END, (e: EventTouch) => this.up(e, false));
    input.on(Input.EventType.TOUCH_CANCEL, (e: EventTouch) => this.up(e, true));
    // 電腦上按滑鼠時，Cocos 會先送一個假的觸控，緊接著才送滑鼠事件；收到滑鼠就把假的觸控作廢
    input.on(Input.EventType.MOUSE_DOWN, this.press, this);
    input.on(Input.EventType.MOUSE_MOVE, this.point, this);
    input.on(Input.EventType.MOUSE_UP, this.lift, this);
  }

  private static at(e: EventTouch | EventMouse): { x: number; y: number } {
    const p = e.getUILocation();
    return { x: p.x, y: view.getVisibleSize().height - p.y };
  }
  get busy(): boolean {
    return this.fire || this.heavy.size > 0 || this.heavyTap;
  }
  pressHeavy(source: string): void {
    this.heavy.add(source);
    this.heavyTap = true;
  }
  releaseHeavy(source: string): void {
    this.heavy.delete(source);
  }

  private down(e: EventTouch): void {
    const { x, y } = Controls.at(e);
    const id = e.getID() ?? 0;
    this.touch = true;
    if (this.blocked(x, y)) return;
    if (this.onHeavy(x, y) || (this.stick && this.stick.id !== id)) this.pressHeavy(`p${id}`);
    else this.stick = { id, ox: x, oy: y, x, y };
  }
  private move(e: EventTouch): void {
    const s = this.stick;
    if (!s) return;
    const t = e.getTouches().find((q) => q.getID() === s.id);
    if (!t) return;
    const p = t.getUILocation();
    s.x = p.x;
    s.y = view.getVisibleSize().height - p.y;
    const dx = s.x - s.ox;
    const dy = s.y - s.oy;
    const d = Math.hypot(dx, dy);
    if (d < DEAD_ZONE) return;
    this.aim = Math.atan2(dy, dx);
    this.fire = true;
    // 拖太遠時中心跟著走，反方向一拉就能立刻掉頭
    if (d > STICK) {
      s.ox = s.x - (dx / d) * STICK;
      s.oy = s.y - (dy / d) * STICK;
    }
  }
  private up(e: EventTouch, aborted: boolean): void {
    const id = e.getID() ?? 0;
    if (this.stick?.id === id) {
      const { ox, oy, x, y } = this.stick;
      this.cancel = aborted || Math.hypot(x - ox, y - oy) < CANCEL;
      this.stick = null;
      this.fire = false;
    }
    this.releaseHeavy(`p${id}`);
  }

  private press(e: EventMouse): void {
    this.point(e);
    const free = !this.blocked(this.mouse.x, this.mouse.y);
    if (e.getButton() === EventMouse.BUTTON_LEFT) this.fire = free;
    if (e.getButton() === EventMouse.BUTTON_RIGHT && free) this.pressHeavy('mouse');
  }
  private point(e: EventMouse): void {
    // 假的觸控可能已經改了開火狀態，以滑鼠按鍵為準
    if (this.stick || Array.from(this.heavy).some((k) => k[0] === 'p')) {
      this.stick = null;
      this.fire = e.getButton() === EventMouse.BUTTON_LEFT;
      for (const k of Array.from(this.heavy)) if (k[0] === 'p') this.heavy.delete(k);
      if (!this.heavy.size) this.heavyTap = false;
    }
    this.mouse = { ...Controls.at(e), seen: true };
    this.touch = false;
  }
  private lift(e: EventMouse): void {
    this.point(e);
    if (e.getButton() === EventMouse.BUTTON_LEFT) this.fire = false;
    if (e.getButton() === EventMouse.BUTTON_RIGHT) this.releaseHeavy('mouse');
  }

  /** 暫停、死亡、失去焦點時放開所有按鍵 */
  release(): void {
    this.fire = false;
    this.stick = null;
    this.heavy.clear();
    this.heavyTap = this.cancel = false;
  }
  /** 選卡時放掉重擊，但保留正按著的連射，選完能接著打 */
  dropHeavy(): void {
    this.heavy.clear();
    this.heavyTap = this.cancel = false;
  }

  /** ship 是船在畫面上的位置 */
  read(ship: { x: number; y: number }): Order {
    if (!this.touch && this.mouse.seen) {
      const dx = this.mouse.x - ship.x;
      const dy = this.mouse.y - ship.y;
      // 游標幾乎疊在船上時方向會亂跳，沿用上一個方向
      if (dx * dx + dy * dy > 36) this.aim = Math.atan2(dy, dx);
    }
    return { aim: this.aim, fire: this.fire, heavy: this.heavy.size > 0 || this.heavyTap, cancel: this.cancel };
  }
  /** 模擬至少跑過一步後呼叫，清掉短按的保留 */
  consumed(): void {
    this.heavyTap = this.cancel = false;
  }
}
