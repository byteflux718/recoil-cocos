// 會打第 1、2 關的自動玩家。不依賴任何套件
/** 看船在哪、速度多少，決定往哪開槍，飛到 [tx, ty] */
export function steer(s, [tx, ty]) {
  const dx = tx - s.x;
  const dy = ty - s.y;
  const d = Math.hypot(dx, dy) || 1;
  const v = Math.min(300, d * 1.9);
  const ax = (dx / d) * v - s.vx;
  const ay = (dy / d) * v - s.vy;
  return { fire: Math.hypot(ax, ay) > 45, aim: Math.atan2(-ay, -ax), near: d };
}
/** 第 1 關的兩道牆：[x, 缺口的 y, 船在缺口的高度了嗎]。最後一段兩道都收掉了 */
const WALLS = [[348, 430, (y) => y > 330], [688, 130, (y) => y < 230]];
/** 第 1 關：碎片的順序就是路線的順序，撿完去出口。會繞牆：電腦慢的時候船可能漂回牆的另一邊，直直飛過去會一直頂著牆 */
export function lesson(s) {
  const to = s.gems[0] ?? s.exit;
  // 先處理離船比較近的那道牆
  const walls = s.part > 2 ? [] : to[0] < s.x ? [...WALLS].reverse() : WALLS;
  const wall = walls.find(([x]) => (s.x - x) * (to[0] - x) < 0);
  if (!wall || wall[2](s.y)) return steer(s, to);
  return steer(s, [wall[0] + (s.x < wall[0] ? -75 : 75), wall[1]]);
}
/** 第 2 關：打最近的敵人，被貼近時重擊。s.foes 是 [x, y, vx, vy]；有給 s.gems（[x, y]）時，敵人還遠就先去撿碎片 */
export function fight(s) {
  let best = null;
  let near = Infinity;
  let close = 0;
  for (const [x, y, vx, vy] of s.foes) {
    const d = Math.hypot(x - s.x, y - s.y);
    if (d < 130) close++;
    if (d < near) {
      near = d;
      const lead = Math.min(0.35, d / 700);
      best = Math.atan2(y + vy * lead - s.y, x + vx * lead - s.x);
    }
  }
  if (s.gems?.length && near > 230) {
    const at = s.gems.reduce((a, b) => (Math.hypot(a[0] - s.x, a[1] - s.y) < Math.hypot(b[0] - s.x, b[1] - s.y) ? a : b));
    return { ...steer(s, at), heavy: false };
  }
  // 沒有敵人時開一槍一槍回到中間
  if (best === null) return { ...steer(s, [520, 280]), heavy: false };
  return { fire: true, aim: best, near, heavy: s.ready && (close >= 2 || near < (s.gems ? 170 : 85)) };
}
