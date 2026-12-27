import { Node, ScrollView, tween, UITransform, v2, v3 } from 'cc';
import { LEVELS, levelUnlocked, starCount, type CampaignProgress } from '../sim/campaign';
import type { Level } from '../sim/levels';
import type { ArtName } from './art';
import { box, Button, C, enter, group, ghost, paint, Pen, picture, Pool, Words } from './kit';
import { Night } from './Sky';
import { toss, type Stage } from './stage';

/** 地圖上的十關。第 3 關以後只有地圖本來就看得到的名稱和種類，沒有關卡內容 */
export const NODES: readonly Pick<Level, 'no' | 'name' | 'kind'>[] = [
  ...LEVELS,
  { no: 3, name: '煞車', kind: 'action' }, { no: 4, name: '撞牆轉彎', kind: 'puzzle' }, { no: 5, name: '逆風', kind: 'action' }, { no: 6, name: '拆出一條路', kind: 'action' },
  { no: 7, name: '一發當兩發', kind: 'puzzle' }, { no: 8, name: '推一把', kind: 'action' }, { no: 9, name: '隔牆開火', kind: 'action' }, { no: 10, name: '奇點', kind: 'boss' },
];
/** 接下來該玩的：第一個已解鎖但還沒過的；都過了就是最後一關 */
export const currentLevel = (p: CampaignProgress): Level => LEVELS.find((l) => !p[l.id]?.stars[0] && levelUnlocked(p, l)) ?? LEVELS[LEVELS.length - 1]!;

interface Spot { x: number; y: number }
/** 直向由上往下蛇行，橫向由左往右起伏；和 main 的 campaign-ui.ts 相同 */
function route(n: number, w: number, h: number, tall: boolean): { at: Spot[]; w: number; h: number } {
  if (tall) {
    const step = 118;
    const swing = Math.min(92, w / 2 - 78);
    return { at: Array.from({ length: n }, (_, i) => ({ x: w / 2 + swing * Math.sin(i * 1.25 - 0.9), y: 74 + i * step })), w, h: Math.max(h, 74 + (n - 1) * step + 96) };
  }
  const step = Math.max(116, Math.min(170, (w - 190) / Math.max(1, n - 1)));
  const wide = Math.max(w, step * (n - 1) + 190);
  const swing = Math.max(0, Math.min(110, (h - 190) / 2));
  const x0 = (wide - step * (n - 1)) / 2;
  return { at: Array.from({ length: n }, (_, i) => ({ x: x0 + i * step, y: h / 2 - 16 - swing * Math.sin(i * 1.15 + 0.5) })), w: wide, h };
}

export class WorldMap {
  readonly root: Node;
  private night: Night;
  private scroll: ScrollView;
  private you: Node;
  private youY = 0;

  constructor(parent: Node, s: Stage, p: CampaignProgress, focus: Level, fresh: string | null, tap: { home(): void; level(l: Level): void; locked(no: number): void }) {
    this.root = group('map', parent);
    const { root } = this;
    const { w, h, narrow, flat } = s;
    const { page } = s.room;
    const tall = h > w;
    this.night = new Night(root);
    this.night.resize(w, h);

    // 標題列
    const top = page.top + (narrow ? 100 : flat ? 52 : 69);
    const area = group('scroll', root);
    const count = NODES.reduce((n, l) => n + starCount(p[LEVELS[l.no - 1]?.id ?? '']), 0);
    const cover = group('cover', root);
    if (tall) {
      // 捲到標題下面時淡掉，不會像被切一刀
      const strip = picture('white', cover, C.deep);
      strip.setScale(w / 8, top / 8, 1);
      const fade = picture('fade', cover, C.deep);
      fade.setPosition(0, -top);
      fade.setScale(w / 8, 1, 1);
    }
    const back = ghost('‹ 主選單', root, tap.home, narrow ? 12 : flat ? 18 : 24, narrow ? 10 : flat ? 9 : 12, flat ? 44 : 0);
    back.at(page.left + 12, page.top + (flat ? 8 : 14));
    const title = new Words('第 1 世界　漂流帶', narrow ? 24 : flat ? 23 : 30, root, { line: 4 });
    const mid = page.top + (narrow ? 76.5 : flat ? 30 : 38.5);
    title.at(narrow ? page.left + 24 : (page.left + 12 + w - page.right - 76 - title.w) / 2, mid - title.h / 2);
    const stars = new Words(`★ ${count} / 30`, 21, root, { tint: C.pop });
    stars.at(w - page.right - (narrow ? 16 : 76) - stars.w, mid - stars.h / 2);

    // 地圖本身：Cocos 的捲動元件，放手會滑行，拉過頭會彈回來
    const { at, w: cw, h: ch } = route(NODES.length, w, h - top, tall);
    const view = area.getComponent(UITransform)!;
    view.setAnchorPoint(0, 1);
    view.setContentSize(w, h - top);
    area.setPosition(0, -top);
    const content = group('content', area);
    box(content).setAnchorPoint(0, 1);
    box(content).setContentSize(cw, ch);
    const sv = (this.scroll = area.addComponent(ScrollView));
    sv.content = content;
    sv.vertical = tall;
    sv.horizontal = !tall && cw > w;
    sv.brake = 0.7;
    sv.bounceDuration = 0.35;

    const here = currentLevel(p);
    const upTo = Math.max(1, LEVELS.findIndex((l) => !p[l.id]?.stars[0]) + 1 || LEVELS.length);
    this.path(content, at, tall, upTo);
    const list = NODES.map((l, i) => {
      const { x, y } = at[i]!;
      const level = LEVELS[i];
      const open = level !== undefined && levelUnlocked(p, level);
      const rec = level && p[level.id];
      const now = level === here;
      const boss = l.kind === 'boss';
      const size = flat ? (boss ? 88 : 72) : boss ? 104 : 84;
      const say = tall ? (x < w / 2 ? 'right' : 'left') : 'below';
      const b = new Button(`關卡${l.no}`, content, null, size, size, () => (open ? tap.level(level) : tap.locked(l.no)));
      b.node.setPosition(x, -y);
      const art: ArtName = now ? `orb-now-${i as 0 | 1}` : rec?.stars.some(Boolean) ? 'orb-done-0' : boss ? 'orb-boss' : `orb-${(i % 4) as 0 | 1 | 2 | 3}`;
      const orb = picture(art, b.face);
      orb.setScale(size / (boss ? 104 : 84), size / (boss ? 104 : 84), 1);
      if (open) new Words(String(l.no), 34, b.face, { line: 3.4 }).at(-10, -25);
      else picture('node-lock', b.face);
      // 名稱和三顆星
      const name = new Words(l.name, 18, b.node, { tint: open ? C.ink : '#a89ddb' });
      const r = size / 2;
      // 右邊的名稱對齊三顆星的中間
      const nx = say === 'right' ? r + 10 + Math.max(0, (60 - name.w) / 2) : say === 'left' ? -r - 10 - name.w : -name.w / 2;
      const ny = say === 'below' ? r + 2 : -24;
      name.at(nx, ny);
      if (open) for (let k = 0; k < 3; k++) {
        const on = rec?.stars[k] ?? false;
        const n = picture(on ? 'star-on' : 'star-off', b.node);
        n.setPosition((say === 'right' ? r + 10 : say === 'left' ? -r - 70 : -30) + 10 + k * 20, -(ny + 38));
        n.setScale(20 / 27, 20 / 27, 1);
        // 剛拿到的星星一顆一顆跳出來
        if (on && fresh === level?.id) {
          enter(n, 0.55 + k * 0.16, { k: 3.2, t: 0.34 });
          tween(n).delay(0.62 + k * 0.16).call(() => toss(b.node, 'glint', n.position.x, -n.position.y, [C.pop, C.ink], { count: 5, speed: 130, size: 13, life: 0.45, fall: 120 })).start();
        }
      }
      // 自己的船停在目前這一關旁邊，慢慢浮動
      if (now) {
        this.you = picture('hull', b.node);
        const k = flat && !tall ? 58 / 66 : 68 / 66;
        this.youY = say === 'below' ? r - (flat ? -30 : -34) - (flat ? 24.5 : 29) : r - 12 - 29;
        this.you.setPosition(say === 'right' ? -r - 66 + 34 : say === 'left' ? r + 66 - 34 : 0, this.youY);
        this.you.setScale(say === 'left' ? -k : k, k, 1);
      }
      return b;
    });
    this.you ??= group('you', content);
    // 每顆星球輪流冒出來
    const first = Math.max(0, LEVELS.indexOf(focus) - 2);
    list.forEach((b, i) => enter(b.node, 0.1 + Math.abs(i - first) * 0.035, { k: 0.3, t: 0.34 }));
    const to = at[LEVELS.indexOf(focus)]!;
    sv.scrollToOffset(v2(Math.max(0, Math.min(cw - w, to.x - w / 2)), Math.max(0, Math.min(ch - (h - top), to.y - (h - top) / 2))), 0);
  }

  /** 路線：一條寬的底，上面一顆顆圓點；走過的是白的 */
  private path(parent: Node, at: readonly Spot[], tall: boolean, upTo: number): void {
    const pen = new Pen(parent, 'road');
    const pool = new Pool('dot', group('dots', parent));
    const spots: Spot[] = [];
    let past = 0;
    pen.moveTo(at[0]!.x, at[0]!.y);
    for (let i = 1; i < at.length; i++) {
      const a = at[i - 1]!;
      const b = at[i]!;
      const [c, d] = tall ? [{ x: a.x, y: (a.y + b.y) / 2 }, { x: b.x, y: (a.y + b.y) / 2 }] : [{ x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }];
      pen.curveTo(c.x, c.y, d.x, d.y, b.x, b.y);
      for (let k = i === 1 ? 0 : 1; k <= 60; k++) {
        const t = k / 60;
        const m = 1 - t;
        const at3 = (p: number, q: number, r: number, s: number) => m * m * m * p + 3 * m * m * t * q + 3 * m * t * t * r + t * t * t * s;
        spots.push({ x: at3(a.x, c.x, d.x, b.x), y: at3(a.y, c.y, d.y, b.y) });
      }
      if (i === upTo - 1) past = spots.length;
    }
    pen.stroke(C.out, 17, 0.5);
    // 每隔 18 放一點
    pool.begin();
    let go = 0;
    spots.forEach((q, i) => {
      const p = spots[i - 1];
      if (p) go += Math.hypot(q.x - p.x, q.y - p.y);
      if (go < 18 && i) return;
      go = i ? go - 18 : 0;
      const n = pool.next();
      n.setPosition(q.x, -q.y);
      n.setScale(0.47, 0.47, 1);
      paint(n, i < past ? C.ink : '#6a5cb8', 1);
      if (i < past) enter(n, 0.25 + i * 0.004, { k: 0.1, t: 0.2 });
    });
    pool.end();
  }

  update(time: number): void {
    const o = this.scroll.getScrollOffset();
    this.night.draw(time, -o.x, o.y);
    const y = this.youY + 3 - 3 * Math.cos((time * 2 * Math.PI) / 1.8);
    this.you.setPosition(v3(this.you.position.x, y, 0));
  }
}
