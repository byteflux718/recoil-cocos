// 打開打包好的網頁版，用真的觸控或滑鼠從開始畫面打到過關。
// 用法：node e2e.mjs <網頁版資料夾或網址> <chromium|webkit> <367x646|390x844|844x390|desktop|iphone|android> [輸出資料夾]
import { mkdirSync, writeFileSync } from 'node:fs';
import { finger, launch, open, point, ROUTE, serve, steer, VIEWS } from './kit.mjs';

const [, , target, engine, view, out = 'out'] = process.argv;
mkdirSync(out, { recursive: true });
const name = `${engine}-${view}`;
let failed = 0;
const check = (what, ok, info = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '通過' : '失敗'}  [${name}] ${what} ${info === '' ? '' : JSON.stringify(info)}`);
};
const site = target.startsWith('http') ? { url: target, missing: [], close() {} } : await serve(target);
const browser = await launch(engine);
const touch = Boolean(VIEWS[view].hasTouch);
const { width, height } = VIEWS[view].viewport;
try {
  const { page, problems } = await open(browser, site.url, view);
  const T0 = Date.now();
  await page.waitForFunction(() => globalThis.__trial?.phase === 'title', null, { timeout: 60000 });
  console.log(`[${name}] 到開始畫面 ${Date.now() - T0} ms`);
  const shot = (tag) => page.screenshot({ path: `${out}/cocos-${name}-${tag}.png` });
  const phase = () => page.evaluate(() => __trial.phase);
  const until = (p) => page.waitForFunction((x) => __trial.phase === x, p, { timeout: 20000 });
  const f = touch ? await finger(page, engine) : null;
  const tap = async (x, y) => {
    if (f) {
      await f.down(x, y);
      await f.up(x, y);
    } else await page.mouse.click(x, y);
  };
  /** 文字和按鈕：不能超出畫面，文字不能互相重疊，按鈕裡的字不能超出按鈕 */
  const layout = async (where) => {
    await page.waitForTimeout(150);
    const boxes = (await page.evaluate(() => __trial.boxes())).filter((b) => b.w > 0 && (b.text || b.name === 'button'));
    const bad = [];
    const hit = (a, b, pad) => a.x + pad < b.x + b.w && b.x + pad < a.x + a.w && a.y + pad < b.y + b.h && b.y + pad < a.y + a.h;
    const within = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
    const words = boxes.filter((b) => b.name === 'text');
    const buttons = boxes.filter((b) => b.name === 'button');
    for (const b of boxes) if (!within(b, { x: 0, y: 0, w: width, h: height })) bad.push(`超出畫面：${b.text || b.name}`);
    words.forEach((a, i) => {
      // 行高比字高，留 4 像素
      for (const b of words.slice(i + 1)) if (hit(a, b, 4)) bad.push(`重疊：${a.text}／${b.text}`);
      for (const b of buttons) if (hit(a, b, 4) && !within(a, b)) bad.push(`蓋到按鈕：${a.text}`);
    });
    check(`${where}的文字沒有超出或重疊`, words.length > 0 && !bad.length, bad.length ? bad : words.map((b) => b.text));
    return buttons;
  };
  const center = (b) => [b.x + b.w / 2, b.y + b.h / 2];

  let buttons = await layout('開始畫面');
  await shot('start');
  await tap(...center(buttons[0]));
  await until('playing');
  check('按「出發」就開始，不會順便開槍', (await page.evaluate(() => __trial.world.course.shots)) === 0);
  await page.waitForTimeout(400);

  /** 從現在打到過關 */
  const play = async (photo) => {
    let k = 0;
    let held = false;
    // 手指按在場地下半部，畫面夠大，四個方向都拖得動
    const [cx, cy] = [width / 2, height * 0.62];
    const end = Date.now() + 90000;
    let taken = !photo;
    while (Date.now() < end) {
      const s = await page.evaluate(() => {
        const { world: w, phase: p } = __trial;
        const q = w.player;
        if (w.shards.length === 8) w.shards.forEach((g, i) => (g.i = i));
        return { p, x: q.x, y: q.y, vx: q.vx, vy: q.vy, n: w.course.shards, at: __trial.toScreen(q.x, q.y), left: w.shards[0]?.i, flip: __trial.layout.flip };
      });
      if (s.p === 'won') break;
      // 碎片的順序就是路線的順序：往還沒撿的第一個去，撿完去出口
      k = s.left ?? ROUTE.length - 1;
      const o = steer(s, k);
      const a = s.flip ? Math.PI / 2 - o.aim : o.aim;
      const [dx, dy] = [Math.cos(a), Math.sin(a)];
      if (f) {
        if (o.fire) await Promise.all([held || f.down(cx, cy), f.move(cx + dx * 44, cy + dy * 44)]);
        else if (held) await f.up(cx, cy);
      } else {
        // 一起送出：雲端電腦沒有顯示卡，一格要很久，逐一等會來不及反應
        await Promise.all([
          page.mouse.move(...point(s.at, dx, dy, width, height)),
          o.fire !== held && (o.fire ? page.mouse.down() : page.mouse.up()),
        ]);
      }
      held = o.fire;
      if (!taken && s.n >= 3 && o.fire) {
        await shot('play');
        taken = true;
      }
      await page.waitForTimeout(12);
    }
    if (held) await (f ? f.up(cx, cy) : page.mouse.up());
  };
  await play(true);
  const r = await page.evaluate(() => ({ phase: __trial.phase, result: __trial.world.course.result }));
  check('從頭打到過關', r.phase === 'won' && r.result?.win === true && r.result.shards === 8, r.result && { 秒: r.result.time.toFixed(3), 子彈: r.result.shots, 碎片: r.result.shards });
  // 把每一步的輸入存下來，之後用網頁版的規則重播，過關時間要一樣
  writeFileSync(`${out}/log-${name}.json`, JSON.stringify({ result: r.result, log: await page.evaluate(() => __trial.log) }));
  buttons = await layout('過關畫面');
  await shot('win');

  await tap(...center(buttons[0]));
  await until('playing');
  check('「再玩一次」從頭開始', await page.evaluate(() => __trial.world.t < 1 && __trial.world.course.shards === 0 && __trial.world.shards.length === 8));
  await page.waitForTimeout(700);
  buttons = await layout('遊戲中');
  const before = await page.evaluate(() => __trial.world.t);
  await tap(...center(buttons[0]));
  await page.waitForTimeout(60);
  const after = await page.evaluate(() => [__trial.world.t, __trial.world.course.shots]);
  check('遊戲中按重來也從頭開始', (await phase()) === 'playing' && after[0] < before && after[1] === 0, { before, after });
  check('沒有主控台錯誤、警告或對外請求', problems.length === 0, problems.slice(0, 6));
  check('沒有找不到的檔案', site.missing.length === 0, site.missing);
  // 手機可能中斷 WebGL，Cocos 自己不會恢復，要靠網頁重新載入
  await page.evaluate(() => {
    globalThis.__old = true;
    const c = document.getElementById('GameCanvas');
    (c.getContext('webgl2') ?? c.getContext('webgl')).getExtension('WEBGL_lose_context').loseContext();
  });
  await page.waitForFunction(() => !globalThis.__old && globalThis.__trial?.phase === 'title', null, { timeout: 30000 });
  check('WebGL 中斷後會自動重新載入', true);
} catch (e) {
  check('跑完整套檢查', false, String(e).slice(0, 400));
} finally {
  await browser.close();
  site.close();
}
process.exit(failed ? 1 : 0);
