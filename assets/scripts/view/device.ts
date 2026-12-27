import { sys } from 'cc';
import { mini } from '../sound/platform';
import type { Box, Edges } from './layout';

/**
 * 畫面四周要讓開多少：瀏海和圓角（安全區），還有微信、抖音右上角的膠囊按鈕。
 * 膠囊的位置問平台；拿不到或數字不合理就用常見的大小。
 */
interface Rect { left: number; top: number; right: number; bottom: number; width: number; height: number }
interface MiniMenu {
  getMenuButtonBoundingClientRect?(): Partial<Rect>;
  /** 抖音的名稱；兩個都試 */
  getMenuButtonLayout?(): Partial<Rect>;
}
const hash = typeof location === 'undefined' ? '' : location.hash ?? '';
/** 網頁測試用：#capsule=上,右,寬,高、#safe=上,右,下,左 */
const numbers = (name: string): number[] | null => {
  const m = new RegExp(`${name}=([\\d.,]+)`).exec(hash);
  return m ? m[1]!.split(',').map(Number) : null;
};
const fake = numbers('capsule');

function capsule(w: number, safeTop: number): Box | null {
  if (fake) return { x: w - fake[1]! - fake[2]!, y: fake[0]!, w: fake[2]!, h: fake[3]! };
  if (!mini) return null;
  const m = mini as MiniMenu;
  let r: Partial<Rect> | undefined;
  try {
    r = m.getMenuButtonBoundingClientRect?.() ?? m.getMenuButtonLayout?.();
  } catch {
    // 有的版本會丟錯，用預設值
  }
  const { left = 0, top = -1, width = 0, height = 0 } = r ?? {};
  const sane = width >= 40 && width <= 200 && height >= 16 && height <= 80 && top >= 0 && top < 160 && left > w * 0.3 && left + width <= w + 1;
  return sane ? { x: left, y: top, w: width, h: height } : { x: w - 97, y: Math.max(safeTop, 20) + 6, w: 87, h: 32 };
}

export interface Room {
  /** 整頁的介面要留的邊 */
  page: Edges;
  /** 關卡的版面要留的邊 */
  play: Edges;
  /** 右上角的按鈕：整頁介面的靜音鈕右上角、手機橫向關卡的按鈕上緣 */
  tools: { x: number; y: number };
  sideY: number;
  capsule: Box | null;
}
export function roomOf(w: number, h: number): Room {
  const area = sys.getSafeAreaRect();
  const s = numbers('safe');
  const safe: Edges = s ? { top: s[0]!, right: s[1]!, bottom: s[2]!, left: s[3]! }
    : { left: Math.max(0, area.x), right: Math.max(0, w - area.x - area.width), bottom: Math.max(0, area.y), top: Math.max(0, h - area.y - area.height) };
  const cap = capsule(w, safe.top);
  if (!cap) return { page: safe, play: safe, tools: { x: w - safe.right, y: safe.top }, sideY: safe.top + 8, capsule: null };
  const under = cap.y + cap.h;
  if (w > h && h <= 520) {
    // 手機橫向：高度寶貴，改成整個版面往左讓；按鈕放在膠囊下面
    const right = Math.max(safe.right, w - cap.x + 6);
    return { page: { ...safe, right: Math.max(safe.right, right - 62) }, play: { ...safe, right: Math.max(safe.right, right - 52) }, tools: { x: w - safe.right, y: under - 8 }, sideY: under + 8, capsule: cap };
  }
  const page = { ...safe, top: Math.max(safe.top, under + 4) };
  return { page, play: page, tools: { x: w - safe.right, y: page.top - 10 }, sideY: page.top + 8, capsule: cap };
}
