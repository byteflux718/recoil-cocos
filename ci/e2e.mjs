// 打開打包好的網頁版，用真的觸控或滑鼠操作。分成兩段，可以同時跑：
//   menu  首頁、地圖、說明、遊戲中的暫停、切到背景、靜音、WebGL 中斷
//   flow  從首頁一路玩：第 1 關 → 過關 → 下一關 → 第 2 關 → 過關 → 地圖
// 用法：node e2e.mjs <網頁版資料夾或網址> <chromium|webkit> <367x646|390x844|844x390|desktop|iphone|android> <menu|flow> [輸出資料夾]
import { mkdirSync, writeFileSync } from 'node:fs';
import { around, fight, finger, launch, open, point, ROUTE, serve, VIEWS } from './kit.mjs';

const [, , target, engine, view, part, out = 'out'] = process.argv;
mkdirSync(out, { recursive: true });
const name = `${engine}-${view}`;
const menu = part === 'menu';
let failed = 0;
const check = (what, ok, info = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '通過' : '失敗'}  [${name} ${part}] ${what} ${info === '' ? '' : JSON.stringify(info)}`);
};
const site = target.startsWith('http') ? { url: target, missing: [], close() {} } : await serve(target);
const browser = await launch(engine);
const touch = Boolean(VIEWS[view].hasTouch);
const { width, height } = VIEWS[view].viewport;
// 三種手機尺寸各放一顆假的膠囊按鈕和瀏海，數字照常見的手機；367x646 順便測只有基本聲音節點的平台
const EXTRA = {
  '390x844': '&capsule=51,7,87,32&safe=47,0,34,0',
  '844x390': '&capsule=8,54,87,32&safe=0,47,21,47',
  '367x646': '&capsule=26,7,87,32&safe=20,0,0,0&audio=plain',
}[view] ?? '';
const T = Date.now();
try {
  const { page, problems } = await open(browser, site.url, view, (p) => p.addInitScript(() => {
    // 記下震動；電腦上的瀏覽器不會真的震
    globalThis.__buzz = [];
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (x) => (globalThis.__buzz.push(x), true) });
  }), EXTRA);
  const T0 = Date.now();
  await page.waitForFunction(() => globalThis.__trial?.phase === 'title', null, { timeout: 60000 });
  console.log(`[${name}] 到首頁 ${Date.now() - T0} ms`);
  // 記下每次出聲的時機
  await page.evaluate(() => {
    const { sound } = __trial;
    globalThis.__cues = [];
    const note = (what) => __cues.push([what, __trial.phase, __trial.world.t]);
    for (const k of ['ui', 'back', 'win', 'lose', 'levelUp', 'star', 'suspend', 'resume']) {
      const f = sound[k];
      sound[k] = (...a) => (note(a.length ? `${k}${a[0]}` : k), f.apply(sound, a));
    }
    const play = sound.play;
    sound.play = (s) => (note(`歌:${s}`), play.call(sound, s));
    // 真的有排出一段聲音才算
    const emit = sound.emit;
    sound.emit = (...a) => (__cues.push(['出聲', __trial.phase, __trial.world.t]), emit.apply(sound, a));
    const on = sound.on;
    sound.on = (e) => {
      const n = __cues.length;
      on.call(sound, e);
      if (__cues.length > n) note(`事件:${e.type}`);
    };
  });
  const cues = () => page.evaluate(() => __cues.splice(0).map((c) => c[0]));
  const shot = (tag) => page.screenshot({ path: `${out}/cocos-${name}-${tag}.png` });
  const phase = () => page.evaluate(() => __trial.phase);
  /** 失敗時說清楚卡在哪裡 */
  const state = () => page.evaluate(() => JSON.stringify([__trial.phase, __trial.phaseT, __trial.busy, __trial.level, __trial.world.t, __trial.world.offer, __trial.world.over, ...__trial.boxes().filter((q) => q.name === 'button').map((q) => q.text)]));
  const until = (p) => page.waitForFunction((x) => __trial.phase === x && !__trial.busy, p, { timeout: 30000 }).catch(async () => {
    await shot('stuck').catch(() => {});
    throw new Error(`等不到「${p}」：${await state()}`);
  });
  const f = touch ? await finger(page, engine) : null;
  const tap = async (x, y) => {
    if (f) {
      await f.down(x, y);
      await f.up(x, y);
    } else await page.mouse.click(x, y);
  };
  const boxes = async () => (await page.evaluate(() => __trial.boxes())).filter((b) => b.w > 0);
  const button = async (text) => {
    // 進場動畫開始前是透明的，等它出現
    const find = (t) => __trial.boxes().filter((q) => q.name === 'button' && q.text === t && q.w > 0).at(-1);
    const b = await page.waitForFunction(find, text, { timeout: 30000 }).catch(() => null);
    if (!b) {
      await shot('missing').catch(() => {});
      throw new Error(`找不到按鈕「${text}」：${await state()}`);
    }
    return b.jsonValue();
  };
  const press = async (text) => {
    const b = await button(text);
    await tap(b.x + b.w / 2, b.y + b.h / 2);
  };
  /** 等到畫面上出現這段字 */
  const says = (part) => page.waitForFunction((t) => __trial.boxes().some((b) => b.layer === 'toast' && b.text.includes(t)), part, { timeout: 5000 }).then(() => true, () => false);
  const star = async () => page.evaluate(() => __trial.boxes().find((b) => b.text.startsWith('★'))?.text);
  const capsule = await page.evaluate(() => __trial.room.capsule);
  /** 文字和按鈕：不能超出畫面、被膠囊蓋住，文字不能互相重疊，按鈕裡的字不能超出按鈕 */
  const layout = async (where, wait = 700) => {
    // 等進場動畫停下來。慢的電腦上遊戲時間走得比較慢，所以兩種時間都要等
    await page.waitForTimeout(wait);
    await page.waitForFunction((t) => __trial.phaseT > t, wait / 1000);
    let all = await boxes();
    // 整頁的介面蓋在遊戲資訊上面時，只看上面那一層
    // 提示本來就會暫時蓋在按鈕上
    // 場上飄起來的得分數字本來就會經過別的字，main 也是
    all = all.filter((b) => b.layer !== 'toast' && !/^[+-]?\d+$/.test(b.layer === 'field' ? b.text : ''));
    if (all.some((b) => b.layer === 'pages')) all = all.filter((b) => b.layer !== 'hud-layer');
    const bad = [];
    const hit = (a, b, pad) => a.x + pad < b.x + b.w && b.x + pad < a.x + a.w && a.y + pad < b.y + b.h && b.y + pad < a.y + a.h;
    const within = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.w <= b.x + b.w + 1 && a.y + a.h <= b.y + b.h + 1;
    const text = all.filter((b) => b.name === 'text');
    const keys = all.filter((b) => b.name === 'button');
    for (const b of all) {
      if (b.scroll) continue;
      if (!within(b, { x: 0, y: 0, w: width, h: height })) bad.push(`超出畫面：${b.text}`);
      if (capsule && hit(b, capsule, 1)) bad.push(`被膠囊蓋住：${b.text}`);
    }
    text.forEach((a, i) => {
      // 留 3 像素給描邊；跟著捲動的字會從標題列後面經過
      for (const b of text.slice(i + 1)) if (a.scroll === b.scroll && hit(a, b, 3)) bad.push(`重疊：${a.text}／${b.text}`);
      for (const b of keys) if (a.scroll === b.scroll && hit(a, b, 7) && !within(a, b)) bad.push(`蓋到按鈕：${a.text}／${b.text}`);
    });
    keys.forEach((a, i) => {
      for (const b of keys.slice(i + 1)) if (a.scroll === b.scroll && hit(a, b, 1)) bad.push(`按鈕重疊：${a.text}／${b.text}`);
    });
    check(`${where}：沒有超出、重疊${capsule ? '或被膠囊蓋住' : ''}`, text.length > 0 && !bad.length, bad.length ? bad : text.length);
    if (process.env.SHOW) console.log(JSON.stringify(all));
  };

  // ---------- 首頁 ----------
  if (menu) {
    await layout('首頁');
    await shot('home');
    check('玩家動手之前沒有建立聲音', await page.evaluate(() => __trial.sound.ctx === null));
    for (const b of ['無盡模式', '每日挑戰', '換船', '設定']) {
      await press(b);
      check(`「${b}」只有提示`, (await says('試做版沒有這個')) && (await phase()) === 'title');
    }
    await layout('首頁加提示', 350);
    check('點過之後聲音開始，放首頁的音樂', await page.evaluate(() => __trial.sound.ctx?.state === 'running' && __trial.sound.song === 'title'));
    await press('聲音');
    await page.waitForTimeout(80);
    const quiet = await page.evaluate(() => __trial.sound.vol.gain.value < 1 && __trial.sound.cfg.music === false && __trial.sound.cfg.sfx === false);
    await press('聲音');
    await page.waitForTimeout(80);
    check('聲音開關可以關、可以開', quiet && (await page.evaluate(() => __trial.sound.cfg.music && __trial.sound.cfg.sfx)));
  }
  await cues();

  // ---------- 地圖 ----------
  await press('闖關');
  await until('map');
  check('點「闖關」有按鈕聲', (await cues()).includes('ui'));
  if (menu) {
    await layout('地圖');
    await shot('map');
    check('地圖十關都在，一開始 0 顆星', (await boxes()).filter((b) => /^關卡/.test(b.text)).length === 10 && (await star()) === '★ 0 / 30');
    await press('關卡2');
    check('第 2 關還鎖著，會說要先過第 1 關', (await says('先過第 1 關')) && (await phase()) === 'map');
    await press('關卡3');
    check('第 3 關鎖著', (await says('只有第 1、2 關')) && (await phase()) === 'map');
    // 拖曳可以捲動，而且不會誤點
    const scroll = () => page.evaluate(() => __trial.boxes().find((b) => b.text === '關卡1').y + __trial.boxes().find((b) => b.text === '關卡1').x);
    const from = await scroll();
    if (view !== 'desktop') {
      const [a, b] = height > width ? [[width * 0.5, height * 0.7], [width * 0.5, height * 0.35]] : [[width * 0.7, height * 0.8], [width * 0.35, height * 0.8]];
      await f.down(...a);
      for (let i = 1; i <= 6; i++) await f.move(a[0] + ((b[0] - a[0]) * i) / 6, a[1] + ((b[1] - a[1]) * i) / 6);
      await f.up(...b);
      await page.waitForTimeout(300);
      check('地圖可以拖曳捲動', (await scroll()) < from - 60 && (await phase()) === 'map');
      await page.waitForTimeout(900);
    }
    await press('‹ 主選單');
    await until('title');
    await press('闖關');
    await until('map');
  }
  await page.waitForTimeout(500);

  // ---------- 說明 ----------
  await press('關卡1');
  await until('brief');
  if (menu) {
    await layout('第 1 關說明');
    await shot('brief');
    await press('回地圖');
    await until('map');
    await page.waitForTimeout(500);
    await press('關卡1');
    await until('brief');
  }
  await page.waitForTimeout(500);
  await cues();
  await press('出發');
  await until('playing');
  await page.waitForTimeout(400);
  const begin = await cues();
  check('按「出發」就開始，不會順便開槍，換成戰鬥音樂', (await page.evaluate(() => __trial.world.course.shots)) === 0 && begin.includes('歌:battle') && begin.includes('ui'), begin.slice(0, 5));

  // ---------- 遊戲 ----------
  /** 從現在打到結算。真的觸控或滑鼠 */
  const play = async (photo) => {
    let held = false;
    let right = false;
    // 手指按在場地下半部，畫面夠大，四個方向都拖得動
    const [cx, cy] = [width / 2, height * 0.62];
    const end = Date.now() + 90000;
    let taken = !photo;
    while (Date.now() < end) {
      const s = await page.evaluate(() => {
        const { world: w, phase: p, layout: l } = __trial;
        const q = w.player;
        if (w.shards.length === 8) w.shards.forEach((g, i) => (g.i = i));
        return { p, steps: __trial.log.length, t: w.t, x: q.x, y: q.y, vx: q.vx, vy: q.vy, n: w.course.shards, at: __trial.toScreen(q.x, q.y), left: w.shards[0]?.i, flip: l.flip, heavy: l.heavy, id: __trial.level, ready: q.heavyCd === 0, lit: __trial.lit, still: p === 'playing' && !w.course.result, foes: w.enemies.map((e) => [e.x, e.y, e.vx, e.vy]), wait: __trial.phaseT };
      });
      if (s.p === 'verdict') break;
      if (s.id === 'w1-2' && s.still && s.lit !== null && s.t > 0.2) s.lit === s.ready ? seen.add(s.lit) : wrong++;
      // 死亡的同一刻剛好升級時，會先選卡再結算（和 main 一樣），所以要等到結算才算完
      if (s.p === 'dying') {
        if (held) await (f ? f.up(cx, cy) : page.mouse.up());
        held = false;
        await page.waitForTimeout(100);
        continue;
      }
      if (s.p === 'picking') {
        if (held) await (f ? f.up(cx, cy) : page.mouse.up());
        held = false;
        if (s.wait < 0.55) await page.waitForTimeout(120);
        else {
          if (!picked) {
            await layout('升級三選一', 100);
            await shot('pick');
          }
          picked++;
          await press('卡1');
          // 選中的卡先放大一下才收掉；還有下一張時會重新計時
          await page.waitForFunction(() => __trial.phase !== 'picking' || __trial.phaseT < 0.3);
        }
        continue;
      }
      // 碎片的順序就是路線的順序：往還沒撿的第一個去，撿完去出口
      const o = s.id === 'w1-1' ? around(s, s.left ?? ROUTE.length - 1) : fight(s);
      const a = s.flip ? Math.PI / 2 - o.aim : o.aim;
      const [dx, dy] = [Math.cos(a), Math.sin(a)];
      if (f) {
        if (o.fire) await Promise.all([held || f.down(cx, cy), f.move(cx + dx * 44, cy + dy * 44)]);
        else if (held) await f.up(cx, cy);
        // 重擊鈕要第二根手指；這裡先放開再點，按鈕一樣收得到
        if (o.heavy && s.heavy) {
          if (o.fire) await f.up(cx, cy);
          await f.down(s.heavy.x, s.heavy.y);
          await page.waitForTimeout(30);
          await f.up(s.heavy.x, s.heavy.y);
          o.fire = false;
          // 點下去的瞬間剛好跳出選卡或結算時不算（main 也會清掉）；還在玩就一定要收到
          const got = await page.waitForFunction((n) => (__trial.phase !== 'playing' ? 'gone' : __trial.log.slice(n).some((e) => e[0] === 1 && e[2] & 2) && 'yes'), s.steps, { timeout: 8000 }).then((h) => h.jsonValue(), () => 'no');
          if (got === 'no') throw new Error(`點了重擊鈕，遊戲沒收到：${await state()}`);
          if (got === 'yes') heavies++;
        }
      } else {
        // 一起送出：雲端電腦沒有顯示卡，一格要很久，逐一等會來不及反應
        await Promise.all([
          page.mouse.move(...point(s.at, dx, dy, width, height)),
          o.fire !== held && (o.fire ? page.mouse.down() : page.mouse.up()),
        ]);
        if (o.heavy !== right && s.id === 'w1-2') {
          await (o.heavy ? page.mouse.down({ button: 'right' }) : page.mouse.up({ button: 'right' }));
          right = o.heavy;
          if (o.heavy) heavies++;
        }
      }
      held = o.fire;
      if (!taken && o.fire && (s.id === 'w1-1' ? s.n >= 3 : s.foes.length > 1)) {
        await shot(photo);
        taken = true;
      }
      await page.waitForTimeout(12);
    }
    if (held) await (f ? f.up(cx, cy) : page.mouse.up());
    if (right) await page.mouse.up({ button: 'right' });
  };
  let picked = 0;
  let heavies = 0;
  /** 重擊鈕看起來好了沒，和規則不一樣的次數 */
  let wrong = 0;
  const seen = new Set();
  const finish = async (id, photo) => {
    await play(photo);
    // 沒打過就重來，最多三次：雲端電腦一格很久，自動玩家偶爾會來不及
    for (let i = 0; i < 2 && !(await page.evaluate(() => __trial.world.course.result?.win)); i++) {
      await until('verdict');
      if (!i) {
        await layout('沒過關', 1500);
        await shot('lose');
      }
      await press('再試一次');
      await until('playing');
      await play(null);
    }
    const r = await page.evaluate(() => ({ phase: __trial.phase, level: __trial.level, result: __trial.world.course.result }));
    check(`${id} 打到過關`, r.phase === 'verdict' && r.level === id && r.result?.win === true, r.result && { 秒: r.result.time.toFixed(3), 子彈: r.result.shots, 碎片: r.result.shards, 受傷: r.result.hurts, 星: r.result.stars });
    // 把每一步的輸入存下來，之後用網頁版的規則重播，過關時間要一樣
    writeFileSync(`${out}/log-${name}-${id}.json`, JSON.stringify({ level: id, result: r.result, log: await page.evaluate(() => __trial.log) }));
    await page.waitForFunction(() => __trial.phaseT > 1.9);
    const c = await cues();
    const won = r.result.stars.filter(Boolean).length;
    check(`${id} 的聲音：開槍、撿碎片、過關旋律、每顆星一聲`, ['事件:shot', '事件:shard', '事件:goal', 'win'].every((k) => c.includes(k)) && c.filter((k) => /^star/.test(k)).length === won, [...new Set(c)].join(' '));
    return r.result;
  };
  if (menu) {
    await layout('遊戲中', 100);
    // 暫停、切到背景
    await press('暫停');
    await until('paused');
    await layout('暫停');
    await shot('pause');
    const t0 = await page.evaluate(() => __trial.world.t);
    await page.waitForTimeout(300);
    check('暫停時遊戲停住，音樂悶住', (await page.evaluate(() => __trial.world.t)) === t0 && (await page.evaluate(() => __trial.sound.muffled)));
    await press('繼續');
    await until('playing');
    const hide = (v) => page.evaluate((h) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
      document.dispatchEvent(new Event('visibilitychange'));
    }, v);
    await hide(true);
    await page.waitForFunction(() => __trial.sound.ctx.state === 'suspended', null, { timeout: 5000 }).catch(() => {});
    check('切到背景：遊戲暫停，聲音停掉', (await phase()) === 'paused' && (await page.evaluate(() => __trial.sound.ctx.state)) === 'suspended');
    await hide(false);
    await page.waitForFunction(() => __trial.sound.ctx.state === 'running', null, { timeout: 5000 }).catch(() => {});
    check('回來：聲音恢復，停在暫停', (await phase()) === 'paused' && (await page.evaluate(() => __trial.sound.ctx.state)) === 'running');
    await page.waitForTimeout(300);
    await press('重新開始');
    await until('playing');
    check('重新開始從頭來過', await page.evaluate(() => __trial.world.t < 1 && __trial.world.course.shards === 0 && __trial.world.shards.length === 8));
  } else {
    await cues();
    const one = await finish('w1-1', 'play');
    await layout('過關', 200);
    await shot('win');
    await press('下一關');
    await until('brief');
    check('「下一關」直接到第 2 關的說明', (await page.evaluate(() => __trial.level)) === 'w1-2');
    await layout('第 2 關說明');
    await shot('brief2');
    await press('出發');
    await until('playing');
    await page.waitForTimeout(300);
    await layout('第 2 關遊戲中', 100);
    await cues();
    const two = await finish('w1-2', 'play2');
    await layout('第 2 關過關', 200);
    await shot('win2');
    if (touch) {
      const buzz = await page.evaluate(() => __buzz);
      // iPhone 的瀏覽器沒有震動，Playwright 的 WebKit 也說自己不能觸控，這時應該安靜略過
    const can = await page.evaluate(() => navigator.maxTouchPoints > 0);
    check(can ? '重擊、亮星星時有震動' : '不能震動的環境安靜略過', can ? buzz.some((b) => b?.[0] === 15) && (heavies === 0 || buzz.some((b) => b?.[0] === 22)) : buzz.length === 0, { 重擊: heavies, 震動: [...new Set(buzz.map(String))] });
    }
    if (touch) check('重擊鈕的樣子和實際冷卻一致', wrong === 0 && seen.has(true) && (heavies === 0 || seen.has(false)), { 不一致: wrong });
    console.log(`[${name}] 選卡 ${picked} 次`);
    await press('回地圖');
    await until('map');
    const won = [...one.stars, ...two.stars].filter(Boolean).length;
    check('回到地圖，星星數對', (await star()) === `★ ${won} / 30`, await star());
    await layout('過關後的地圖', 1200);
    await shot('map2');
    await press('關卡3');
    check('過第 2 關後，第 3 關仍然鎖著', (await says('只有第 1、2 關')) && (await phase()) === 'map');
  }
  check('沒有主控台錯誤、警告或對外請求', problems.length === 0, problems.slice(0, 6));
  check('沒有找不到的檔案', site.missing.length === 0, site.missing);
  if (menu) {
    // 手機可能中斷 WebGL，Cocos 自己不會恢復，要靠網頁重新載入
    await page.evaluate(() => {
      globalThis.__old = true;
      const c = document.getElementById('GameCanvas');
      (c.getContext('webgl2') ?? c.getContext('webgl')).getExtension('WEBGL_lose_context').loseContext();
    });
    await page.waitForFunction(() => !globalThis.__old && globalThis.__trial?.phase === 'title', null, { timeout: 30000 });
    check('WebGL 中斷後會自動重新載入', true);
  }
} catch (e) {
  check('跑完整套檢查', false, String(e).slice(0, 400));
} finally {
  await browser.close();
  site.close();
}
console.log(`[${name}] 共 ${((Date.now() - T) / 1000).toFixed(0)} 秒`);
process.exit(failed ? 1 : 0);
