// 載入畫面怎麼接到首頁：真的開啟遊戲，載入完成的那一刻起一格一格走。
// 標題和背景要在原地不動、沒有整片遮住或空白的畫面、0.4 秒內首頁按得到、按下去真的有反應。
// 用法：node scripts/cocos-join.ts <網頁版或微信、抖音的包> <chromium|webkit> <尺寸> <hant|hans> <fast|slow> [輸出連續畫格 png]
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';

type W = any;
const [, , dir, engine, view, lang = 'hant', pace = 'fast', out] = process.argv as unknown as string[];
const { check, end } = judge(`${apiOf(dir!) ?? 'web'} ${engine} ${view} ${lang} ${pace} 銜接`);
// 網頁上沒有膠囊按鈕，所以不要假裝有
const g = await rig({ dir: dir!, engine: engine!, view: view!, lang, hash: '', hold: true, slow: pace === 'slow' ? 260 : 0, store: { progress: { ...levelsDone(2), games: 5 } } });
const { page, run, frames, press, until, width, height } = g;
interface Shot { ms: number; gone: boolean; png: string }
const film: Shot[] = [];
const state = () => run(() => {
  const w = window as W;
  const walk = (n: W): W => (n.name === 'logo' ? n : n.children.reduce((a: W, c: W) => a ?? walk(c), null));
  const { field } = w.__trial;
  const logo = walk(field.root.parent.children.find((n: W) => n.name === 'pages'));
  const p = logo.position;
  return { gone: w.__loader.gone, head: w.__loader.gone ? null : w.__loader.head, home: { x: p.x, y: -p.y, size: logo.children[0].scale.x * 100 }, letters: logo.children.map((n: W) => [n.position.x, n.position.y, n.scale.x]) };
}) as Promise<W>;
try {
  const T = 1000 / 60;
  let [gone, live] = [-1, -1];
  const off: number[] = [];
  const moved = new Set<string>();
  // 再久一點首頁示範的船會開槍，標題本來就會被往後推
  for (let i = 0; i <= 32; i++) {
    if (i) await frames(1, true);
    const ms = Math.round(i * T);
    const s = await state();
    if (s.head) off.push(Math.max(Math.abs(s.head.x - s.home.x), Math.abs(s.head.y - s.home.y), Math.abs(s.head.size - s.home.size)));
    if (s.gone && gone < 0) gone = ms;
    moved.add(JSON.stringify([s.home, s.letters]));
    // 主要按鈕看得到、也已經在能按的地方
    if (live < 0 && (await g.find('play'))) live = ms;
    if (i % 2 === 0 || i < 28) film.push({ ms, gone: s.gone, png: (await page.screenshot({ type: 'png' })).toString('base64') });
  }
  check('載入畫面的標題和首頁的標題在同一個位置', off.length > 0 && Math.max(...off) < 0.6, Math.max(...off));
  check('首頁的標題一開始就在定位，沒有再掉一次', moved.size === 1, moved.size === 1 ? 1 : [...moved].map((m) => m.slice(0, 120)));
  check('0.4 秒內載入畫面全部收掉', gone > 0 && gone <= 400, `${gone} 毫秒`);
  check('0.4 秒內首頁可以按', live >= 0 && live <= 400, `${live} 毫秒`);
  // 逐格比：標題那一塊和天空都不能閃、也不能變成一片
  const judgePage = await (await chromium.launch()).newPage();
  const r = await judgePage.evaluate(async ({ list, w, h, box }) => {
    const read = async (png: string) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
      const q = c.getContext('2d', { willReadFrequently: true })!;
      q.drawImage(img, 0, 0, w, h);
      return q.getImageData(0, 0, w, h).data;
    };
    const all: { title: number; all: number; same: number; dark: number }[] = [];
    let last: Uint8ClampedArray | null = null;
    for (const png of list) {
      const d = await read(png);
      const count = new Map<number, number>();
      let [t, tn, a, dark] = [0, 0, 0, 0];
      for (let i = 0; i < d.length; i += 4) {
        const [x, y] = [(i / 4) % w, Math.floor(i / 4 / w)];
        const key = ((d[i]! >> 2) << 12) | ((d[i + 1]! >> 2) << 6) | (d[i + 2]! >> 2);
        count.set(key, (count.get(key) ?? 0) + 1);
        if (d[i]! + d[i + 1]! + d[i + 2]! < 60) dark++;
        if (!last) continue;
        const e = Math.abs(d[i]! - last[i]!) + Math.abs(d[i + 1]! - last[i + 1]!) + Math.abs(d[i + 2]! - last[i + 2]!);
        a += e;
        if (x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1) { t += e; tn++; }
      }
      all.push({ title: tn ? t / tn / 3 : 0, all: a / (w * h) / 3, same: Math.max(...count.values()) / (w * h), dark: dark / (w * h) });
      last = d;
    }
    return all;
  }, { list: film.map((f) => f.png), w: width, h: height, box: await state().then(({ home: { x, y, size } }: W) => ({ x0: x - size * 1.6, x1: x + size * 1.6, y0: y - size * 0.55, y1: y + size * 0.55 })) });
  const top = (k: 'title' | 'all' | 'same' | 'dark') => Number(Math.max(...r.map((q) => q[k])).toFixed(3));
  check('標題那一塊每一格幾乎沒有變（平均每色差多少，滿分 255）', top('title') < 6, top('title'));
  check('沒有哪一格整個畫面突然變掉', top('all') < 14, top('all'));
  check('沒有空白或整片遮住的畫面（同一個顏色最多佔多少）', top('same') < 0.8 && top('dark') < 0.2, [top('same'), top('dark')]);
  if (out) {
    const pick = film.filter((f) => f.ms <= 480).filter((_, i) => i % 2 === 0).slice(0, 14);
    const wide = width > height ? 330 : 170;
    const p = await judgePage.context().browser()!.newPage({ viewport: { width: (wide + 8) * (width > height ? 4 : 7) + 16, height: 200 } });
    await p.setContent(`<body style="margin:8px;background:#fff;font:bold 13px 'Noto Sans CJK TC',sans-serif;display:flex;flex-wrap:wrap;gap:8px">${pick.map((f) => `<div style="width:${wide}px">${f.ms} 毫秒${f.gone ? '・首頁' : ''}<img style="width:100%;display:block" src="data:image/png;base64,${f.png}"></div>`).join('')}`);
    writeFileSync(out, await p.screenshot({ fullPage: true }));
  }
  await judgePage.context().browser()!.close();
  await press('play');
  await until('playing', 2);
  check('按下去真的有反應', true);
  check('沒有錯誤', !g.problems.length && !g.site.missing.length, g.problems.slice(0, 4));
} catch (e) {
  check('跑完', false, String(e).slice(0, 500));
} finally {
  await g.close();
}
end();
