// 分包：第三世界以後的圖下載得慢、一直失敗、舊版平台沒有分包時，遊戲都不會卡住，前兩個世界照玩。
// 用法：node scripts/cocos-packs.ts <網頁、微信或抖音包> <尺寸> [語言] [截圖資料夾]
import { mkdirSync } from 'node:fs';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
const [, , dir, view = '390x844', lang = 'hant', out = 'artifacts/cocos/packs'] = process.argv as unknown as string[];
mkdirSync(out, { recursive: true });
const api = apiOf(dir!);
const { check, end } = judge(`分包 ${api ?? '網頁'} ${view} ${lang}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const store = { gift: '1', progress: levelsDone(29), prefs: { lang } };
const open = (pack: string) => rig({ dir: dir!, engine: 'chromium', view: view!, lang: lang!, store, pack });
const AGAIN = /會自己再試|会自己再试/;
type G = Awaited<ReturnType<typeof open>>;
const state = (g: G) => g.run(() => { const { phase, level, more } = (window as W).__trial; return { phase, level, 好了: more.ready, 次數: more.tries, 進度: more.progress }; });
/** 等到下載好。引擎要有畫面在跑才會去抓圖，所以邊等邊走 */
const arrive = async (g: G) => {
  for (let i = 0; i < 120 && !(await state(g)).好了; i++) {
    await g.frames(3);
    await sleep(100);
  }
};
/** 從說明頁按開始 */
const begin = async (g: G, id: string) => {
  await g.run((l) => (window as W).__trial.brief(l), id);
  await g.until('brief');
  await g.press('go', 20);
};
const shot = (g: G, name: string) => g.page.screenshot({ path: `${out}/${api ?? 'web'}-${view}-${lang}-${name}.png` });

if (api) {
  // 很慢：先玩得到前面的世界；等待畫面有進度，好了自己開始
  let g = await open('late');
  await g.run((l) => (window as W).__trial.startLevel(l), 'w2-1');
  await g.until('playing', 20);
  const early = await state(g);
  check('還在下載時，第二世界馬上能玩', early.phase === 'playing' && !early.好了, early);
  await g.run(() => (window as W).__trial.home());
  await g.until('title');
  await begin(g, 'w3-1');
  const a = await state(g);
  await shot(g, 'late');
  const bad = await inspect(g.page) as string[];
  check('等待畫面的字沒有超出或重疊', !bad.length, bad);
  // 免費電腦有時候很忙，計時器會晚到：最多等六秒，看到進度動了就好
  let b = a;
  for (let i = 0; i < 6 && b.進度 === a.進度; i++) {
    await sleep(1000);
    await g.frames(2, true);
    b = await state(g);
  }
  check('等的時候進度會往前，還沒開始', a.phase === 'brief' && b.phase === 'brief' && b.進度 > a.進度 && b.進度 < 1, [a, b]);
  await arrive(g);
  await g.until('playing', 30);
  const c = await state(g);
  check('下載好就自己開始', c.好了 && c.level === 'w3-1', c);
  await g.frames(60, true);
  await shot(g, 'late-play');
  check('沒有錯誤', !g.problems.length, g.problems);
  await g.close();

  // 一直失敗：說明原因，可以重試、可以不等；恢復之後就能玩
  g = await open('gone');
  await sleep(300);
  await begin(g, 'w3-1');
  // 正在重試的那一瞬間寫的是「下載中」
  let say = await g.words();
  for (let i = 0; i < 20 && !say.some((w) => AGAIN.test(w)); i++) {
    await sleep(100);
    await g.frames(3, true);
    say = await g.words();
  }
  check('失敗時說明會再試', say.some((w) => AGAIN.test(w)), say);
  await shot(g, 'gone');
  const n = (await state(g)).次數;
  await g.press('retry', 2);
  await sleep(300);
  check('按「現在再試」就馬上試', (await state(g)).次數 === n + 1, [n, await state(g)]);
  await g.press('leave', 10);
  check('可以先不等，回到說明頁', (await state(g)).phase === 'brief' && (await g.find('retry')) === null);
  await g.run((l) => (window as W).__trial.startLevel(l), 'w1-1');
  await g.until('playing', 20);
  check('一直下載不到，第一世界照玩', (await state(g)).level === 'w1-1');
  // 圖鑑的貼紙也在分包：先放空白的貼紙，字和按鈕都正常，點開、翻頁、回去都可以
  const album = async () => {
    await g.run(() => (window as W).__trial.home());
    await g.until('title');
    await g.press('codex');
    await g.until('codex', 40);
  };
  const blanks = () => g.run(() => (window as W).__trial.shows('blank'));
  await album();
  const torn = await inspect(g.page) as string[];
  check('圖鑑先放空白的貼紙，排版正常', (await blanks()) && !torn.length, torn);
  await shot(g, 'gone-codex');
  await g.press('item-whale', 20);
  check('空白的貼紙也點得開', (await g.words()).some((w) => w.length > 6) && Boolean(await g.find('shut')));
  await shot(g, 'gone-peek');
  await g.press('shut', 4);
  await g.press('next', 24);
  await g.press('back');
  await g.until('title');
  await begin(g, 'w3-1');
  await g.press('leave', 10);
  await g.run(() => { (window as W).__mini.pack = 'ok'; });
  await g.run(() => (window as W).__trial.more.load());
  await arrive(g);
  await g.frames(20, true);
  const quiet = await state(g);
  check('不等之後，下載好也不會突然開始', quiet.好了 && quiet.phase === 'brief', quiet);
  await g.press('go', 10);
  await g.until('playing', 20);
  check('網路恢復後進得去', (await state(g)).level === 'w3-1');
  await album();
  for (let i = 0; i < 40 && (await blanks()); i++) {
    await sleep(100);
    await g.frames(3, true);
  }
  await g.frames(20, true);
  check('圖鑑的貼紙自己補上', !(await blanks()));
  await shot(g, 'back-codex');
  check('沒有錯誤', !g.problems.length, g.problems);
  await g.close();

  // 前兩次失敗會自己再試；舊版平台拿到整包
  for (const pack of ['flaky', 'none']) {
    g = await open(pack);
    await arrive(g);
    const s = await state(g);
    check(pack === 'flaky' ? '前兩次失敗，會自己試到好' : '舊版平台沒有分包，圖也讀得到', s.好了 && s.次數 === (pack === 'flaky' ? 3 : 1), s);
    check('沒有錯誤', !g.problems.length, g.problems);
    await g.close();
  }
} else {
  // 網頁沒有分包，但圖一樣要另外抓：先擋住，再放行
  let block = true;
  const g = await rig({ dir: dir!, engine: 'chromium', view: view!, lang: lang!, store, before: (page) => page.route('**/more/*.png', (r) => (block ? r.abort() : r.continue())) });
  await begin(g, 'w3-1');
  await sleep(200);
  await g.frames(4, true);
  await shot(g, 'gone');
  const s = await state(g);
  check('抓不到圖時停在等待畫面', s.phase === 'brief' && !s.好了, s);
  block = false;
  await g.press('retry', 2);
  await arrive(g);
  await g.until('playing', 20);
  check('恢復後自己開始', (await state(g)).好了);
  await g.close();
}
end();
