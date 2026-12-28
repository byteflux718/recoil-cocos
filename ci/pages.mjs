// 每一頁都用兩種語言走一遍：沒有超出、重疊、漏翻、缺字；切換立刻生效、重開後記得；首頁背景鋪滿、沒有框。
// 用法：node pages.mjs <網頁版資料夾> <chromium|webkit> <尺寸> [輸出資料夾]
import { mkdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { EXTRA, hands, inspect, launch, open, serve, VIEWS } from './kit.mjs';
import { pick } from './page.mjs';

const [, , dir, engine, view, out = 'out'] = process.argv;
mkdirSync(out, { recursive: true });
let failed = 0;
const check = (what, ok, info = '') => {
  if (!ok) failed++;
  console.log(`${ok ? '通過' : '失敗'}  [${engine}-${view} 語言] ${what} ${info === '' ? '' : JSON.stringify(info)}`);
};
const site = await serve(dir);
const browser = await launch(engine);
const touch = Boolean(VIEWS[view].hasTouch);
const T = Date.now();
const title = (page) => page.waitForFunction(() => globalThis.__trial?.phase === 'title', null, { timeout: 60000 });
const texts = (page) => page.evaluate(() => __trial.boxes().filter((b) => b.name === 'text' && b.layer === 'pages').map((b) => b.text));
/** 每一頁上的字：頁名 → 語言 → 字 */
const seen = {};

/** 最外圈一像素要和裡面一點的地方幾乎一樣，也不能有一整條黃色 */
const edges = async (page) => page.evaluate(async (data) => {
  const img = new Image();
  img.src = `data:image/png;base64,${data}`;
  await img.decode();
  const c = document.createElement('canvas');
  const [w, h] = [(c.width = img.width), (c.height = img.height)];
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, w, h).data;
  const at = (x, y) => d.subarray((y * w + x) * 4, (y * w + x) * 4 + 3);
  const sides = { 上: [w, (i, k) => at(i, k)], 下: [w, (i, k) => at(i, h - 1 - k)], 左: [h, (i, k) => at(k, i)], 右: [h, (i, k) => at(w - 1 - k, i)] };
  const bad = [];
  for (const [name, [n, px]] of Object.entries(sides)) {
    let off = 0;
    let gold = 0;
    for (let i = 0; i < n; i++) {
      const a = px(i, 0);
      const b = px(i, 4);
      if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > 60) off++;
      for (let k = 0; k < 12; k++) {
        const p = px(i, k);
        if (p[0] > 200 && p[1] > 150 && p[2] < 110) { gold++; break; }
      }
    }
    if (off > n * 0.2) bad.push(`${name}邊有一條不一樣的顏色 ${((off / n) * 100).toFixed(0)}%`);
    if (gold > n * 0.2) bad.push(`${name}邊有黃線 ${((gold / n) * 100).toFixed(0)}%`);
  }
  return bad;
}, (await page.screenshot()).toString('base64'));

async function tour(lang) {
  const { ctx, page, problems } = await open(browser, site.url, view, null, EXTRA[view] ?? '', lang === 'hans' ? 'zh-CN' : 'zh-TW');
  await title(page);
  const shot = (tag) => page.screenshot({ path: `${out}/cocos-${engine}-${view}-${lang}-${tag}.png` });
  const { press, until } = await hands(page, engine, touch, shot);
  const list = [];
  /** 等動畫停了再檢查這一頁 */
  const look = async (name, wait = 500, photo = true) => {
    // 慢的電腦上遊戲時間走得比較慢，所以兩種時間都要等
    const t = await page.evaluate(() => __trial.phaseT);
    await page.waitForTimeout(wait);
    await page.waitForFunction((end) => __trial.phaseT >= end || __trial.phaseT < 0.05, t + wait / 1000);
    const bad = await inspect(page);
    if (bad.length) list.push(`${name}：${bad.join('、')}`);
    const now = await texts(page);
    // 提示和遊戲中的字不在整頁的介面裡，切換後的比對用不到
    if (now.length) (seen[name] ??= {})[lang] = now;
    if (photo) await shot(name);
  };
  check(`${lang}：照系統語言，網頁標題也是`, (await page.evaluate(() => [__trial.lang, document.documentElement.lang, document.title])).join() === (lang === 'hans' ? 'hans,zh-Hans,后坐力' : 'hant,zh-Hant,後座力'));
  await look('首頁', 700);
  const bare = await edges(page);
  check(`${lang}：首頁背景鋪滿，沒有黃框`, !bare.length && !(await page.evaluate(() => __trial.shows('frame'))), bare);
  await press('daily');
  await look('提示', 300, false);
  await press('settings');
  await look('設定');
  for (let i = 0; i < 5; i++) await press('version');
  await look('聲音檢查', 700);
  await press('close');
  await press('done');
  await press('play');
  await until('map');
  await look('地圖', 700);
  await press('level2');
  await look('鎖住的提示', 300, false);
  await press('level1');
  await until('brief');
  await look('第1關說明', 600);
  await press('go');
  await until('playing');
  await look('遊戲中', 500);
  check(`${lang}：關卡裡的場地界線還在`, await page.evaluate(() => __trial.shows('frame')));
  await page.evaluate(() => __trial.startLevel('w1-1'));
  await press('pause');
  await until('paused');
  await look('暫停', 600);
  await press('settings');
  await look('暫停的設定', 400, false);
  await press('done');
  await press('resume');
  await until('playing');
  await page.evaluate(() => __trial.cheat('fail'));
  await until('verdict');
  await page.waitForFunction(() => __trial.phaseT > 1.6);
  await look('沒過關', 200);
  await press('main');
  await until('playing');
  await page.evaluate(() => __trial.cheat('win'));
  await until('verdict');
  await page.waitForFunction(() => __trial.phaseT > 1.9);
  await look('過關', 200);
  await press('main');
  await until('brief');
  await look('第2關說明', 700);
  await press('go');
  await until('playing');
  await look('第2關遊戲中', 500);
  await page.evaluate(() => __trial.cheat('levelUp'));
  await until('picking');
  // 十三張卡分組看，最後一組湊滿三張
  const cards = await page.evaluate(() => Object.keys(__trial.words.hant.table.cards));
  while (cards.length % 3) cards.push(cards[0]);
  for (let i = 0; i < cards.length; i += 3) {
    await page.evaluate((o) => __trial.offer(o), cards.slice(i, i + 3));
    await look(`強化${i / 3 + 1}`, 350, i === 0);
  }
  check(`${lang}：每一頁都沒有超出、重疊、漏翻`, !list.length, list.length ? list : Object.keys(seen).length);
  check(`${lang}：沒有主控台錯誤`, problems.length === 0, problems.slice(0, 4));
  await ctx.close();
}

try {
  // 核心不夠時同時走反而更慢
  if (availableParallelism() >= 4) await Promise.all([tour('hant'), tour('hans')]);
  else for (const l of ['hant', 'hans']) await tour(l);
  const same = Object.entries(seen).filter(([, v]) => v.hant?.join() === v.hans?.join()).map(([k]) => k);
  check('兩種語言的每一頁都真的不一樣', !same.length, same);

  // ---------- 切換 ----------
  const { ctx, page } = await open(browser, site.url, view, null, EXTRA[view] ?? '', 'en-US');
  await title(page);
  const { press, until } = await hands(page, engine, touch);
  check('英文系統的網頁版用繁體', (await page.evaluate(() => __trial.lang)) === 'hant');
  /** 切換後的字要和一開始就用那種語言的一模一樣 */
  const equal = async (name, lang) => {
    await page.waitForTimeout(250);
    const now = (await texts(page)).join('|');
    const want = seen[name][lang].join('|');
    return now === want ? [] : [name, lang, now, want];
  };
  const wrong = [];
  // 等進場動畫停下來，按鈕才在定位
  await page.waitForFunction(() => __trial.phaseT > 1);
  await press('settings');
  for (const l of ['hans', 'hant', 'hans']) {
    await press(`lang-${l}`);
    wrong.push(...await equal('設定', l));
  }
  await press('done');
  await page.waitForTimeout(500);
  wrong.push(...await equal('首頁', 'hans'));
  check('首頁切換語言立刻生效', !wrong.length, wrong);
  await page.reload();
  await title(page);
  check('重開後記得選過的語言，載入畫面也是', (await page.evaluate(() => [__trial.lang, document.documentElement.lang])).join() === 'hans,zh-Hans');
  await press('play');
  await until('map');
  await press('level1');
  await until('brief');
  await page.waitForTimeout(500);
  await press('go');
  await until('playing');
  await page.waitForTimeout(300);
  await press('pause');
  await until('paused');
  const t0 = await page.evaluate(() => __trial.world.t);
  await press('settings');
  await press('lang-hant');
  await press('done');
  const paused = await equal('暫停', 'hant');
  check('暫停時切換語言：立刻生效，這一局還在', !paused.length && (await page.evaluate(() => __trial.world.t)) === t0 && (await page.evaluate(() => __trial.phase)) === 'paused', paused);

  // ---------- 判斷系統語言、缺字 ----------
  const cases = ['zh_CN', 'zh-CN', 'zh-Hans-CN', 'zh-Hans', 'zh_SG', 'zh-MY', 'zh_TW', 'zh-TW', 'zh-HK', 'zh_MO', 'zh-Hant-TW', 'zh-Hant', 'zh-Hans-HK', 'zh', 'en', 'en_US', 'ja-JP', ''];
  const game = await page.evaluate((l) => l.map((s) => [__trial.guess(s, 'hans'), __trial.guess(s, 'hant')]), cases);
  const want = (s, other) => (/hant|tw|hk|mo/i.test(s) && !/hans/i.test(s) ? 'hant' : /hans|cn|sg|my/i.test(s) ? 'hans' : other);
  const off = cases.filter((s, i) => ['hans', 'hant'].some((other, k) => game[i][k] !== want(s, other) || pick('', s, other) !== want(s, other)));
  check('系統語言判斷正確，載入畫面和遊戲一致', !off.length, off);
  // 沒有的字會畫成同一個方框，拿來比對
  const none = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const g = c.getContext('2d', { willReadFrequently: true });
    c.width = c.height = 32;
    const bad = [];
    for (const { table, fonts } of Object.values(__trial.words)) {
      const chars = new Set();
      const read = (v) => (typeof v === 'string' ? Array.from(v, (x) => chars.add(x)) : typeof v === 'function' ? read(v(1, '')) : Object.values(v).forEach(read));
      read(table);
      const look = (x) => {
        g.clearRect(0, 0, 32, 32);
        g.font = `24px ${fonts}, sans-serif`;
        g.fillText(x, 2, 26);
        return Array.from(g.getImageData(0, 0, 32, 32).data.filter((_, i) => i % 4 === 3)).join();
      };
      const box = look('\u{10FFFE}');
      for (const x of chars) if (x.trim() && look(x) === box) bad.push(x);
    }
    return bad;
  });
  check('語言表裡的字都畫得出來', !none.length, none);
  await ctx.close();
} catch (e) {
  check('跑完整段', false, String(e).slice(0, 400));
}
check('沒有找不到的檔案', site.missing.length === 0, site.missing);
await browser.close();
site.close();
console.log(`[${engine}-${view} 語言] 共 ${((Date.now() - T) / 1000).toFixed(0)} 秒`);
process.exit(failed ? 1 : 0);
