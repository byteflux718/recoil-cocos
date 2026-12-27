import { EventMouse, EventTouch, Input, input, view } from 'cc';
import type { Input as Order } from './sim/types';

const DEAD_ZONE = 9;
const STICK = 64;

/**
 * 滑鼠：指哪打哪，按住左鍵連射。觸控：按下的地方是搖桿中心，往哪拖就往哪開槍。
 * 手感的數字和網頁版相同，事件改用 Cocos 的 input。座標一律換成左上角為原點的畫面單位。
 */
export class Controls {
  touch = false;
  mouse = { x: 0, y: 0, seen: false };
  stick: { id: number; ox: number; oy: number; x: number; y: number } | null = null;
  /** 這個位置要留給按鈕，不算開火 */
  blocked: (x: number, y: number) => boolean = () => false;
  private fire = false;
  private aim = 0;

  constructor() {
    input.on(Input.EventType.TOUCH_START, this.down, this);
    input.on(Input.EventType.TOUCH_MOVE, this.move, this);
    input.on(Input.EventType.TOUCH_END, this.up, this);
    input.on(Input.EventType.TOUCH_CANCEL, this.up, this);
    // 電腦上按滑鼠時，Cocos 會先送一個假的觸控，緊接著才送滑鼠事件；收到滑鼠就把假的觸控作廢
    input.on(Input.EventType.MOUSE_DOWN, this.press, this);
    input.on(Input.EventType.MOUSE_MOVE, this.point, this);
    input.on(Input.EventType.MOUSE_UP, this.lift, this);
  }

  private static at(e: EventTouch | EventMouse): { x: number; y: number } {
    const p = e.getUILocation();
    return { x: p.x, y: view.getVisibleSize().height - p.y };
  }

  private down(e: EventTouch): void {
    const { x, y } = Controls.at(e);
    this.touch = true;
    if (!this.stick && !this.blocked(x, y)) this.stick = { id: e.getID() ?? 0, ox: x, oy: y, x, y };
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
  private up(e: EventTouch): void {
    if (!this.stick || e.getID() !== this.stick.id) return;
    this.stick = null;
    this.fire = false;
  }

  private press(e: EventMouse): void {
    this.point(e);
    if (e.getButton() === EventMouse.BUTTON_LEFT) this.fire = !this.blocked(this.mouse.x, this.mouse.y);
  }
  private point(e: EventMouse): void {
    // 假的觸控可能已經改了開火狀態，以滑鼠按鍵為準
    if (this.stick) {
      this.stick = null;
      this.fire = e.getButton() === EventMouse.BUTTON_LEFT;
    }
    this.touch = false;
    this.mouse = { ...Controls.at(e), seen: true };
  }
  private lift(e: EventMouse): void {
    this.point(e);
    if (e.getButton() === EventMouse.BUTTON_LEFT) this.fire = false;
  }

  release(): void {
    this.fire = false;
    this.stick = null;
  }

  /** ship 是船在畫面上的位置 */
  read(ship: { x: number; y: number }): Order {
    if (!this.touch && this.mouse.seen) {
      const dx = this.mouse.x - ship.x;
      const dy = this.mouse.y - ship.y;
      if (dx * dx + dy * dy > 36) this.aim = Math.atan2(dy, dx);
    }
    return { aim: this.aim, fire: this.fire, heavy: false, cancel: false };
  }
}
