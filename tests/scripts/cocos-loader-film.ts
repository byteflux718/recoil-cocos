// 載入畫面實際停留多久：照真的時間打開遊戲，把瀏覽器真的送出來的每一張畫面錄下來，量人看得到載入畫面幾秒。
// 用法：node scripts/cocos-loader-film.ts <網頁版或微信、抖音的包> <尺寸> <fast|slow> [輸出連續畫格 png]。slow 是每個檔案多等一下
import { readdirSync, writeFileSync } from 'node:fs';
import type { Page } from 'playwright';
import { apiOf, judge } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { douyin } from '../cocos/ci/douyin.mjs';
// @ts-expect-error 同上
import { launch, serve, VIEWS } from '../cocos/ci/kit.mjs';
// @ts-expect-error 同上
import { sandbox } from '../cocos/ci/sandbox.mjs';

type W = any;
const [, , dir, view, pace = 'fast', out] = process.argv as unknown as string[];
const api = apiOf(dir!);
const { check, end } = judge(`${api ?? 'web'} ${view} ${pace} 載入停留`);
const site = await serve(dir);
const browser = await launch('chromium');
const { width, height } = VIEWS[view!].viewport;
const ctx = await browser.newContext({ ...VIEWS[view!], deviceScaleFactor: 1, locale: 'zh-TW' });
const page: Page = await ctx.newPage();
const problems: string[] = [];
page.on('pageerror', (e) => problems.push(e.message));
// 每一格記下載入畫面跑到哪裡；和錄下來的畫面用同一個時鐘
await page.addInitScript(() => {
  const w = window as W;
  const log: [number, number, boolean, string][] = (w.__log = []);
  const look = (): void => {
    // 小遊戲的包在沙盒裡，看不到外面的東西，只有 console 是共用的
    const l = w.console.__loader ?? w.recoilLoader;
    if (l && l.time > 0) log.push([Date.now(), l.at, l.gone, w.__trial?.phase ?? '']);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
if (pace === 'slow') await page.route(/\/(assets|cocos-js|src)\//, async (r) => {
  await new Promise((done) => setTimeout(done, 700));
  await r.continue();
});
const cdp = await ctx.newCDPSession(page);
const film: { at: number; data: string }[] = [];
cdp.on('Page.screencastFrame', (f: W) => {
  film.push({ at: f.metadata.timestamp * 1000, data: f.data });
  void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
if (api) {
  if (api === 'tt') await page.addInitScript(douyin, { language: 'zh_TW' });
  await page.route('**/__host', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name=viewport content="width=device-width"><link rel=icon href="data:,"><body style="margin:0">' }));
  await page.route('**/first-screen.js', async (r) => {
    const body = await (await r.fetch()).text();
    await r.fulfill({ contentType: 'text/javascript', body: body.replace(/(\w+)\.recoilLoader\s*=\s*(\w+)/, '$1.recoilLoader = console.__loader = $2') });
  });
  await page.goto(`${site.url}__host`);
}
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: 400, maxHeight: 400 });
if (api) void page.evaluate(sandbox, { api, width, height, ratio: 1, language: 'zh_TW', files: readdirSync(dir!, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')), store: {} }).catch((e) => problems.push(String(e)));
else await page.goto(`${site.url}#debug`);
await page.waitForFunction(() => (window as W).__log.at(-1)?.[2], null, { timeout: 60000, polling: 100 });
await page.waitForTimeout(300);
await cdp.send('Page.stopScreencast');
const log = (await page.evaluate(() => (window as W).__log)) as [number, number, boolean, string][];
const from = log[0]![0];
const open = log.find((l) => l[3] === 'title')![0];
const gone = log.find((l) => l[2])![0];
const full = log.find((l) => l[1] >= 0.995)![0];
// 錄到的畫面裡，載入畫面第一次和最後一次出現
const seen = film.filter((f) => f.at >= from - 5 && f.at <= open);
const steps = log.filter((l) => l[0] < open).map((l, i, all) => (i ? l[1] - all[i - 1]![1] : 0));
const info = { 到打開首頁: open - from, 完全收掉: gone - from, 停在100: open - full, 錄到幾張: seen.length, 錄到的長度: Math.round(seen.at(-1)!.at - seen[0]!.at), 一格最多跳: Number(Math.max(...steps).toFixed(3)) };
check('從第一格到打開首頁至少 2 秒', open - from >= 2000, info);
check('錄下來的畫面也有 1.9 秒以上', seen.at(-1)!.at - seen[0]!.at >= 1900, info.錄到的長度);
check('不停在 100%', open - full <= 250, open - full);
check('進度沒有一下子跳過去', Math.max(...steps) <= 0.12, info.一格最多跳);
check('沒有錯誤', !problems.length, problems);
if (out) {
  const list = Array.from({ length: 14 }, (_, i) => from + ((gone + 120 - from) * i) / 13).map((t) => film.reduce((a, b) => (Math.abs(b.at - t) < Math.abs(a.at - t) ? b : a)));
  const wide = width > height ? 330 : 150;
  const p = await browser.newPage({ viewport: { width: (wide + 8) * (width > height ? 4 : 7) + 16, height: 200 } });
  await p.setContent(`<body style="margin:8px;background:#fff;font:bold 13px sans-serif;display:flex;flex-wrap:wrap;gap:8px">${list.map((f) => `<div style="width:${wide}px">${Math.round(f.at - from)} ms<img style="width:100%;display:block" src="data:image/jpeg;base64,${f.data}"></div>`).join('')}`);
  writeFileSync(out, await p.screenshot({ fullPage: true }));
}
await browser.close();
site.close();
end();
