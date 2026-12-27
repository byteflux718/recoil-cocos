// 會打第 1、2 關的自動玩家。不依賴任何套件
/** 第 1 關的路線：八個碎片，最後是出口 */
export const ROUTE = [[250, 80], [90, 470], [250, 470], [518, 470], [518, 90], [690, 120], [950, 90], [800, 470], [930, 440]];
/** 看船在哪、速度多少，決定往哪開槍。k 是走到第幾個點 */
export function steer(s, k, route = ROUTE) {
  const [tx, ty] = route[k];
  const dx = tx - s.x;
  const dy = ty - s.y;
  const d = Math.hypot(dx, dy) || 1;
  const v = Math.min(300, d * 1.9);
  const ax = (dx / d) * v - s.vx;
  const ay = (dy / d) * v - s.vy;
  return { fire: Math.hypot(ax, ay) > 45, aim: Math.atan2(-ay, -ax), near: d };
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
    return { ...steer(s, 0, [at]), heavy: false };
  }
  // 沒有敵人時開一槍一槍回到中間
  if (best === null) return { ...steer(s, 0, [[520, 280]]), heavy: false };
  return { fire: true, aim: best, near, heavy: s.ready && (close >= 2 || near < (s.gems ? 170 : 85)) };
}
