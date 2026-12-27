import { Color, Label, Layers, Node, resources, Sprite, SpriteFrame, UITransform } from 'cc';
import { ART, type ArtName } from './art';

/** 建立節點的小工具。Cocos 的 y 軸朝上，遊戲規則的 y 軸朝下，換算都集中在這裡 */
const frames = new Map<string, SpriteFrame>();
export const loadArt = (): Promise<void> =>
  new Promise((done, fail) => resources.loadDir('art', SpriteFrame, (err, list) => {
    if (err) return fail(err);
    for (const f of list) frames.set(f.name, f);
    done();
  }));

const colors = new Map<string, Color>();
export function color(hex: string): Color {
  let c = colors.get(hex);
  if (!c) colors.set(hex, (c = new Color().fromHEX(hex)));
  return c;
}

export function group(name: string, parent: Node | null): Node {
  const n = new Node(name);
  n.layer = Layers.Enum.UI_2D;
  n.addComponent(UITransform);
  if (parent) parent.addChild(n);
  return n;
}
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
/** 換成另一張圖 */
export function swap(n: Node, name: ArtName): void {
  const s = n.getComponent(Sprite)!;
  const f = frames.get(name) ?? null;
  if (!f) throw new Error(`沒有素材 ${name}`);
  if (s.spriteFrame === f) return;
  s.spriteFrame = f;
  const [x0, y0, x1, y1] = ART[name];
  const t = n.getComponent(UITransform)!;
  t.setContentSize(x1 - x0, y1 - y0);
  t.setAnchorPoint(-x0 / (x1 - x0), 1 + y0 / (y1 - y0));
}
/** 九宮格圖片：edge 是素材裡不拉長的邊寬。素材是 3 倍大，所以節點縮成三分之一 */
const BIG = 3;
export function panel(name: ArtName, parent: Node, edge: number): Node {
  const n = picture(name, parent);
  const f = frames.get(name)!;
  f.insetLeft = f.insetRight = f.insetTop = f.insetBottom = edge * BIG;
  n.getComponent(Sprite)!.type = Sprite.Type.SLICED;
  n.getComponent(UITransform)!.setAnchorPoint(0.5, 0.5);
  n.setScale(1 / BIG, 1 / BIG, 1);
  return n;
}
export const stretch = (n: Node, w: number, h: number): void => n.getComponent(UITransform)!.setContentSize(w * BIG, h * BIG);

/** 文字。先用兩倍大小畫再縮小，高解析度螢幕才清楚 */
const SHARP = 2;
export function text(value: string, size: number, parent: Node, o: { tint?: string; line?: number; ax?: number; width?: number } = {}): Label {
  const n = group('text', parent);
  const l = n.addComponent(Label);
  l.useSystemFont = true;
  l.fontFamily = '"PingFang TC", "Noto Sans TC", "Noto Sans CJK TC", "Microsoft JhengHei", system-ui, sans-serif';
  l.fontSize = size * SHARP;
  l.lineHeight = size * SHARP * 1.35;
  l.isBold = true;
  l.color = color(o.tint ?? '#fffdf6');
  if (o.line !== 0) {
    l.enableOutline = true;
    l.outlineColor = color('#160f2e');
    l.outlineWidth = (o.line ?? 2.4) * SHARP;
  }
  const t = n.getComponent(UITransform)!;
  if (o.width) {
    // 太長就換行，高度自動長
    l.overflow = Label.Overflow.RESIZE_HEIGHT;
    t.width = o.width * SHARP;
  }
  t.setAnchorPoint(o.ax ?? 0.5, 0.5);
  n.setScale(1 / SHARP, 1 / SHARP, 1);
  l.string = value;
  return l;
}
/** 內容真的變了才改字，因為每次改都要重畫文字貼圖 */
export function say(l: Label, value: string): void {
  if (l.string !== value) l.string = value;
}
