// 完整測試有哪些項目。執行機（cocos-full.ts）和公開倉庫的免費電腦（cocos-shard.ts）用同一份，所以兩邊跑的一定一樣。
// 這裡只能放「有測試包就能跑」的；要用到遊戲原始碼的放在 cocos-full.ts，留在執行機。
export type Item = readonly [name: string, command: string];

const OUT = 'artifacts/cocos';
const VIEWS = ['390x844', 'desktop', '844x390', '367x646'];
const ENGINES = ['chromium', 'webkit'];
/** 兩種語言分散在不同的組合 */
const mix = <T>(f: (engine: string, view: string, lang: string, i: number) => T): T[] => ENGINES.flatMap((e, a) => VIEWS.map((v, b) => f(e, v, (a + b) % 2 ? 'hans' : 'hant', a * 4 + b)));
/** 每一步等遊戲走完再做下一步。執行機沒有顯示卡，照真的時間跑會來不及反應而失敗；真的時間由公開倉庫的免費電腦跑。聲音要照真的時間，所以改成不畫圖（NODRAW） */
const STEP = 'FAST=1 DPR=1';
const SHIPS = ['comet', 'puck', 'flare', 'hammer'];
/** 第三世界分成幾份同時跑 */
const DEEP = ['3-1,3-2,3-3', '3-4,3-5,3-6', '3-7,3-8,3-9'];
/** 第四世界做好的關卡，分成幾份同時跑 */
const PAGE = ['4-1,4-2,4-3', '4-4,4-5,4-6', '4-7,4-8,4-9'];
/** 第五世界做好的關卡，分成幾份同時跑 */
const TOWER = ['5-1,5-2,5-3', '5-4,5-5,5-6', '5-7,5-8,5-9'];
/** 每艘船的第 1 到 3 級拿哪一關來打：要用得到那一級的效果 */
const TRY: Record<string, string[]> = { comet: ['4..4', '9..9', '9..9'], puck: ['4..4', '9..9', '3..3'], flare: ['2..2', '1..1', '8..8'], hammer: ['2..2', '9..9', '3..3'] };


/** 量真的時間的項目：同一台電腦同時跑別的會量不準，要單獨跑 */
export const ALONE = /^(抖音聲音|載入停留|換波不卡|載入接首頁)/;
/** 測試包的資料夾：網頁版、正式版的網頁、微信包、抖音包 */
export const packJobs = (web: string, release: string, wx: string, tt: string): Item[] => [
  ...mix((e, v): Item => [`排版 ${e} ${v}`, `${STEP} node cocos/ci/pages.mjs ${web} ${e} ${v} ${OUT}`]),
  ...['menu', 'flow'].flatMap((part) => [...mix((e, v, l): Item => [`流程 ${part} ${e} ${v} ${l}`, `${STEP} node cocos/ci/e2e.mjs ${web} ${e} ${v} ${part} ${OUT} ${l}`]),
    [`流程 ${part} iphone`, `${STEP} node cocos/ci/e2e.mjs ${web} webkit iphone ${part} ${OUT} hans`] as const, [`流程 ${part} android`, `${STEP} node cocos/ci/e2e.mjs ${web} chromium android ${part} ${OUT} hans`] as const]),
  // 每種尺寸從第 1 關打到第 10 關；船和語言換著用
  ...VIEWS.flatMap((v, i): Item[] => [['1..5', SHIPS[0]!], ['6..10', SHIPS[3]!]].map(([part, ship]) => [`十關 ${v} ${part}`, `node scripts/cocos-levels.ts ${web} ${ENGINES[i % 2]} ${v} ${part} ${i % 2 ? 'hans' : 'hant'} ${ship}`])),
  // 分成幾段的五關：網頁、微信、抖音包，四艘船都用手指打過，每一段都檢查畫面
  ...[['網頁', web], ['微信包', wx], ['抖音包', tt]].flatMap(([n, dir], k) => SHIPS.flatMap((ship, i) => ['1,3,4', '6,7'].map((part): Item =>
    [`分段 ${n} ${ship} ${part}`, `node scripts/cocos-levels.ts ${dir} ${k ? 'chromium' : ENGINES[i % 2]} ${k ? VIEWS[((i + k) % 2) * 2] : VIEWS[i]} ${part} ${i % 2 ? 'hans' : 'hant'} ${ship}`]))),
  // 第二世界：三個平台、四艘船；世界列表、解鎖、還沒做好的關卡
  ...[['網頁', web], ['微信包', wx], ['抖音包', tt]].flatMap(([n, dir], k) => SHIPS.flatMap((ship, i) => ['2-1,2-2,2-3', '2-4,2-5,2-6', '2-7,2-8,2-9', '2-10'].map((part, j): Item =>
    [`第二世界 ${n} ${ship} ${part}`, `node scripts/cocos-levels.ts ${dir} ${k ? 'chromium' : ENGINES[(i + j) % 2]} ${k ? VIEWS[((i + j + k) % 2) * 2] : VIEWS[(i + j) % 4]} ${part} ${(i + j) % 2 ? 'hans' : 'hant'} ${ship}`]))),
  // 第三世界：三個平台、四艘船，用真的觸控過關；黑暗和火光的亮度
  ...[['網頁', web], ['微信包', wx], ['抖音包', tt]].flatMap(([n, dir], k) => SHIPS.flatMap((ship, i) => [...DEEP, '3-10'].map((part, j): Item =>
    [`第三世界 ${n} ${ship} ${part}`, `node scripts/cocos-levels.ts ${dir} ${k ? 'chromium' : ENGINES[(i + j) % 2]} ${k ? VIEWS[((i + j + k) % 2) * 2] : VIEWS[(i + j) % 4]} ${part} ${(i + j) % 2 ? 'hans' : 'hant'} ${ship}`]))),
  ...DEEP.flatMap((part) => mix((e, v, l, i): Item => [`黑暗 ${part} ${e} ${v} ${SHIPS[i % 4]}`, `node scripts/cocos-deep.ts ${web} ${e} ${v} ${part} ${SHIPS[i % 4]} ${l}`])),
  ...DEEP.flatMap((part) => [['微信', wx], ['抖音', tt]].map(([n, dir], i): Item => [`黑暗 ${part} ${n}包`, `node scripts/cocos-deep.ts ${dir} chromium ${['390x844', '844x390'][i]} ${part} ${SHIPS[i + 1]} hans`])),
  // 第四世界：三個平台、四艘船，用真的觸控過關
  ...[['網頁', web], ['微信包', wx], ['抖音包', tt]].flatMap(([n, dir], k) => SHIPS.flatMap((ship, i) => [...PAGE, '4-10'].map((part, j): Item =>
    [`第四世界 ${n} ${ship} ${part}`, `node scripts/cocos-levels.ts ${dir} ${k ? 'chromium' : ENGINES[(i + j) % 2]} ${k ? VIEWS[((i + j + k) % 2) * 2] : VIEWS[(i + j) % 4]} ${part} ${(i + j) % 2 ? 'hans' : 'hant'} ${ship}`]))),
  // 第五世界：三個平台、四艘船，用真的觸控過關；時間停住和在走的畫面，暫停、換段、重來、離開都恢復
  ...[['網頁', web], ['微信包', wx], ['抖音包', tt]].flatMap(([n, dir], k) => SHIPS.flatMap((ship, i) => [...TOWER, '5-10'].map((part, j): Item =>
    [`第五世界 ${n} ${ship} ${part}`, `node scripts/cocos-levels.ts ${dir} ${k ? 'chromium' : ENGINES[(i + j) % 2]} ${k ? VIEWS[((i + j + k) % 2) * 2] : VIEWS[(i + j) % 4]} ${part} ${(i + j) % 2 ? 'hans' : 'hant'} ${ship}`]))),
  ...TOWER.flatMap((part) => mix((e, v, l, i): Item => [`時鐘 ${part} ${e} ${v} ${SHIPS[i % 4]}`, `node scripts/cocos-tower.ts ${web} ${e} ${v} ${part} ${SHIPS[i % 4]} ${l}`])),
  ...TOWER.flatMap((part) => [['微信', wx], ['抖音', tt]].map(([n, dir], i): Item => [`時鐘 ${part} ${n}包`, `node scripts/cocos-tower.ts ${dir} chromium ${['390x844', '844x390'][i]} ${part} ${SHIPS[i + 1]} hans`])),
  // 第二世界的頭目：每一招都看過，a 前半騙它夾炸彈，b 轉場和後半甩爪子
  ...['a', 'b'].flatMap((half) => [...mix((e, v, l): Item => [`夾娃娃機 ${half} ${e} ${v}`, `node scripts/cocos-claw.ts ${web} ${e} ${v} ${l} ${half}`]),
    ...[['微信', wx], ['抖音', tt]].map(([n, dir]): Item => [`夾娃娃機 ${half} ${n}包`, `node scripts/cocos-claw.ts ${dir} chromium 390x844 hans ${half}`])]),
  // 第三世界的頭目：a 前半騙牠咬海膽，b 轉場、搶燈、結局
  ...['a', 'b'].flatMap((half) => [...mix((e, v, l): Item => [`提燈鮟鱇 ${half} ${e} ${v}`, `node scripts/cocos-angler.ts ${web} ${e} ${v} ${l} ${half}`]),
    ...[['微信', wx], ['抖音', tt]].map(([n, dir]): Item => [`提燈鮟鱇 ${half} ${n}包`, `node scripts/cocos-angler.ts ${dir} chromium 390x844 hans ${half}`])]),
  // 第四世界的頭目：a 前半畫線給牠擦，b 轉場、破洞、圍住牠、結局
  ...['a', 'b'].flatMap((half) => [...mix((e, v, l): Item => [`橡皮擦 ${half} ${e} ${v}`, `node scripts/cocos-eraser.ts ${web} ${e} ${v} ${l} ${half}`]),
    ...[['微信', wx], ['抖音', tt]].map(([n, dir]): Item => [`橡皮擦 ${half} ${n}包`, `node scripts/cocos-eraser.ts ${dir} chromium 390x844 hans ${half}`])]),
  // 第五世界的頭目：a 前半碰鑰匙倒帶，b 轉場、引牠們撞鐘、推小鳥回家、結局
  ...['a', 'b'].flatMap((half) => [...mix((e, v, l): Item => [`咕咕鐘 ${half} ${e} ${v}`, `node scripts/cocos-cuckoo.ts ${web} ${e} ${v} ${l} ${half}`]),
    ...[['微信', wx], ['抖音', tt]].map(([n, dir]): Item => [`咕咕鐘 ${half} ${n}包`, `node scripts/cocos-cuckoo.ts ${dir} chromium 390x844 hans ${half}`])]),
  // 分包：下載慢、失敗、舊版平台
  ...[['微信包', wx, '390x844'], ['微信包', wx, '844x390'], ['抖音包', tt, '390x844'], ['抖音包', tt, '844x390'], ['網頁', web, '367x646']].map(([n, dir, v], i): Item => [`分包 ${n} ${v}`, `node scripts/cocos-packs.ts ${dir} ${v} ${i % 2 ? 'hans' : 'hant'}`]),
  // 飛船塗裝：拿到、換上、每一頁都一致；四艘船都做過 win
  ...mix((e, v, l, i): Item => [`塗裝 win ${e} ${v} ${SHIPS[i % 4]}`, `node scripts/cocos-paint.ts ${web} ${e} ${v} win ${l} ${SHIPS[i % 4]}`]),
  ...mix((e, v, l): Item => [`塗裝 look ${e} ${v}`, `node scripts/cocos-paint.ts ${web} ${e} ${v} look ${l}`]),
  ...[['微信', wx], ['抖音', tt]].flatMap(([n, dir], i): Item[] => ['win', 'look'].map((part) => [`塗裝 ${part} ${n}包`, `node scripts/cocos-paint.ts ${dir} chromium ${['390x844', '844x390'][i]} ${part} hans ${SHIPS[i + 1]}`])),
  // 玩家會走的路：第一次玩、下一關、卡關、打贏頭目、舊存檔
  ...mix((e, v, l): Item => [`玩家流程 ${e} ${v}`, `node scripts/cocos-flow.ts ${web} ${e} ${v} ${l}`]),
  ...[['webkit', 'iphone'], ['chromium', 'android']].map(([e, v]): Item => [`玩家流程 ${v}`, `node scripts/cocos-flow.ts ${web} ${e} ${v} hans`]),
  ...[['微信', wx], ['抖音', tt]].map(([n, dir]): Item => [`玩家流程 ${n}包`, `node scripts/cocos-flow.ts ${dir} chromium 390x844 hans`]),
  ...mix((e, v, l): Item => [`世界列表 ${e} ${v}`, `node scripts/cocos-worlds.ts ${web} ${e} ${v} ${l}`]),
  ...[['webkit', 'iphone'], ['chromium', 'android']].map(([e, v]): Item => [`世界列表 ${v}`, `node scripts/cocos-worlds.ts ${web} ${e} ${v} hans`]),
  ...[['微信', wx], ['抖音', tt]].map(([n, dir]): Item => [`世界列表 ${n}包`, `node scripts/cocos-worlds.ts ${dir} chromium 390x844 hans`]),
  ...mix((e, v, l): Item => [`挑戰排版 ${e} ${v}`, `node scripts/cocos-wild.ts ${web} ${e} ${v} look ${l}`]),
  ...mix((e, v, l, i): Item => [`挑戰實打 ${e} ${v} ${SHIPS[i % 4]}`, `node scripts/cocos-wild.ts ${web} ${e} ${v} play ${l} ${SHIPS[i % 4]}`]),
  ...VIEWS.flatMap((v, i): Item[] => ['admin', 'unlock'].map((k) => [`挑戰 ${k} ${v}`, `node scripts/cocos-wild.ts ${web} ${ENGINES[i % 2]} ${v} ${k} ${i % 2 ? 'hans' : 'hant'}`])),
  // 金幣和升級現在收起來：每一頁都看不到，買過的不生效但留著
  ...mix((e, v, l): Item => [`收起金幣 ${e} ${v}`, `node scripts/cocos-hidden.ts ${web} ${e} ${v} ${l}`]),
  ...[['webkit', 'iphone'], ['chromium', 'android']].map(([e, v]): Item => [`收起金幣 ${v}`, `node scripts/cocos-hidden.ts ${web} ${e} ${v} hans`]),
  ...[['微信', wx], ['抖音', tt]].map(([n, dir]): Item => [`收起金幣 ${n}包`, `node scripts/cocos-hidden.ts ${dir} chromium 390x844 hans`]),
  // 打開開關之後照樣能用：買、結算、管理員隔離、排版
  ...['buy', 'earn', 'admin', 'look'].flatMap((part) => mix((e, v, l): Item => [`升級 ${part} ${e} ${v}`, `node scripts/cocos-shop.ts ${web} ${e} ${v} ${part} ${l}`])),
  ...[['webkit', 'iphone'], ['chromium', 'android']].map(([e, v]): Item => [`升級 look ${v}`, `node scripts/cocos-shop.ts ${web} ${e} ${v} look hans`]),
  ...[['微信', wx], ['抖音', tt]].flatMap(([n, dir]): Item[] => ['buy', 'earn'].map((part) => [`升級 ${part} ${n}包`, `node scripts/cocos-shop.ts ${dir} chromium 390x844 ${part} hans`])),
  // 每艘船的每一級都用真的觸控打過一關，再拿 src/sim 重播
  ...SHIPS.flatMap((ship, i) => [1, 2, 3].map((n): Item => [`升級實打 ${ship} ${n}`, `TUNE=${n} node scripts/cocos-levels.ts ${web} ${ENGINES[(i + n) % 2]} ${['390x844', '844x390', '367x646'][(i + n) % 3]} ${TRY[ship]![n - 1]} hant ${ship}`])),
  // 強化組合和圖鑑
  ...['look', 'album', 'paste', 'pairs', 'play', 'admin'].flatMap((part) => mix((e, v, l): Item => [`圖鑑 ${part} ${e} ${v}`, `node scripts/cocos-codex.ts ${web} ${e} ${v} ${part} ${l}`])),
  ...['look', 'album', 'paste', 'pairs'].flatMap((part) => [['webkit', 'iphone'], ['chromium', 'android']].map(([e, v]): Item => [`圖鑑 ${part} ${v}`, `node scripts/cocos-codex.ts ${web} ${e} ${v} ${part} hans`])),
  // 六組在四艘船上都要看得到效果；comet 上面做過了
  ...SHIPS.slice(1).map((ship, i): Item => [`圖鑑 pairs ${ship}`, `node scripts/cocos-codex.ts ${web} ${ENGINES[i % 2]} ${VIEWS[i]} pairs hant ${ship}`]),
  ...[['微信', wx], ['抖音', tt]].flatMap(([n, dir]): Item[] => ['look', 'paste', 'pairs', 'play'].map((part) => [`圖鑑 ${part} ${n}包`, `node scripts/cocos-codex.ts ${dir} chromium 390x844 ${part} hans`])),
  ...VIEWS.flatMap((v, i): Item[] => [[`管理員 ${v}`, `node scripts/cocos-admin.ts ${web} ${ENGINES[i % 2]} ${v} test hans`], [`正式版沒有管理員 ${v}`, `node scripts/cocos-admin.ts ${release} ${ENGINES[i % 2]} ${v} release hans`]]),
  ...ENGINES.flatMap((e): Item[] => [
    [`滑鼠兩鍵 ${e}`, `node scripts/cocos-mouse.ts ${web} ${e}`],
    ...['390x844', '844x390', 'desktop'].map((v, i): Item => [`載入接首頁 ${e} ${v}`, `node scripts/cocos-join.ts ${web} ${e} ${v} ${i % 2 ? 'hans' : 'hant'} ${i % 2 ? 'slow' : 'fast'}`]),
    ...[1, 2].map((n): Item => [`抖音聲音 ${e} ${n}/2`, `NODRAW=1 MUSIC=${tt} node cocos/ci/sound.mjs ${web} ${e} ${n}/2`]),
    [`微信包 ${e}`, `node cocos/ci/pack.mjs ${wx} wx ${OUT}`],
    [`抖音包 ${e}`, `node cocos/ci/pack.mjs ${tt} tt ${OUT}`],
  ]).filter(([name]) => !/包 webkit/.test(name)),
  // 真的用手指在微信、抖音包裡打：從首頁打過第 1、2 關，挑戰打到頭目之後
  ...[['微信', wx], ['抖音', tt]].flatMap(([n, dir]): Item[] => [[`${n}包實打 十關 1..2`, `node scripts/cocos-levels.ts ${dir} chromium 390x844 1..2 hans`], [`${n}包實打 挑戰`, `node scripts/cocos-wild.ts ${dir} chromium 390x844 play hans`]]),
  ...[['微信', wx], ['抖音', tt]].flatMap(([n, dir]): Item[] => ['fast', 'slow'].map((k) => [`載入接首頁 ${n}包 ${k}`, `node scripts/cocos-join.ts ${dir} chromium 390x844 hans ${k}`])),
  // 載入頁：錄下畫面，算人真的看到多久；快的和慢的
  ...['390x844', '844x390', 'desktop'].flatMap((v) => ['fast', 'slow'].map((k): Item => [`載入停留 ${v} ${k}`, `node scripts/cocos-loader-film.ts ${web} ${v} ${k}`])),
  ...[['微信', wx], ['抖音', tt]].flatMap(([n, dir]): Item[] => ['fast', 'slow'].map((k) => [`載入停留 ${n}包 ${k}`, `node scripts/cocos-loader-film.ts ${dir} 390x844 ${k}`])),
  // 一局結束或離開後畫面要乾淨：網頁兩種瀏覽器，微信、抖音包各一種尺寸
  ...['end', 'quit', 'level', 'turn'].flatMap((part, i): Item[] => [
    ...ENGINES.map((e, k): Item => [`殘留 ${part} ${e}`, `node scripts/cocos-leftover.ts ${web} ${e} ${VIEWS[(i + k) % 3]} ${i % 2 ? 'hans' : 'hant'} ${part}`]),
    ...[['微信', wx], ['抖音', tt]].map(([n, dir]): Item => [`殘留 ${part} ${n}包`, `node scripts/cocos-leftover.ts ${dir} chromium 390x844 hans ${part}`]),
  ]),
  ...['390x844', '844x390', 'desktop'].map((v): Item => [`換波不卡 ${v}`, `node scripts/cocos-hitch.ts ${web} ${v}`]),
];
