// 飛船塗裝（現在收起來，這裡打開開關測）：打倒頭目拿到 → 結算直接去換 → 每一頁、關卡裡、載入畫面都是同一個樣子；還沒拿到的看得到、不能換。
// 用法：node scripts/cocos-paint.ts <網頁版或小遊戲包> <chromium|webkit> <尺寸> <win|look> [hant|hans] [哪艘船]；圖在 artifacts/cocos/paint-*
//   win   還沒拿到的樣子 → 打倒夾娃娃機 → 換上 → 每一頁 → 重開
//   look  更新前就打倒過的存檔直接有；四艘船在換船頁和關卡裡（三種受損、殘骸）
import { mkdirSync } from 'node:fs';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
const [, , dir, engine, view, part, lang = 'hant', who = 'comet'] = process.argv as unknown as [string, string, string, string, string, 'win' | 'look', string?, string?];
const OUT = 'artifacts/cocos';
mkdirSync(OUT, { recursive: true });
const name = `${apiOf(dir) ?? 'web'}-${engine}-${view}-${lang}`;
const { check, end } = judge(`塗裝 ${name} ${part} ${who}`);
const SHIPS = ['comet', 'puck', 'flare', 'hammer'];
// 第 2-5 關留著沒過：全部過完的地圖上沒有停在旁邊的船
const drop = <T extends { levels: Record<string, unknown> }>(p: T): T => {
  if (part === 'look') delete p.levels['w2-5'];
  return p;
};
const OLD = { version: 4, ship: who, bosses: 2, games: 60 };
const g = await rig({ dir, engine, view, lang, paint: true, store: { progress: drop(levelsDone(part === 'win' ? 19 : 20, OLD)) }, ...(engine === 'webkit' ? { hash: '' } : {}) });
const { page, run, frames, press, until, find } = g;
const T = <R>(f: (t: W) => R): Promise<R> => run(`(${f.toString()})(window.__trial)` as never) as Promise<R>;
const say = (f: (w: W) => string) => run(`(${f.toString()})(window.__trial.words[window.__trial.lang].table)` as never) as Promise<string>;
const flat = (s: string): string => s.replace(/\s/g, '');
const has = async (s: string): Promise<boolean> => flat((await g.words()).join('')).includes(flat(s));
const shot = (tag: string) => page.screenshot({ path: `${OUT}/paint-${name}-${part}-${tag}.png` });
/** 這個節點裡面，看得到的圖叫什麼；船身和砲管 */
const wears = (inside: string) => run((where) => {
  const { field } = (window as W).__trial;
  const out: string[] = [];
  const walk = (n: W, on: boolean): void => {
    if (!n.active) return;
    const pic = n.components.find((c: W) => c.spriteFrame)?.spriteFrame.name;
    if (on && /-(body|gun)(-|$)/.test(pic ?? '')) out.push(pic);
    for (const c of n.children) walk(c, on || c.name === where);
  };
  walk(field.root.parent, false);
  return [...new Set(out)].sort();
}, inside) as Promise<string[]>;
const same = async (where: string, inside: string, ship: string, tail: string): Promise<void> => {
  // 說明頁四艘船都在，只看這一艘
  const got = (await wears(inside)).filter((p) => inside !== 'brief' || p.startsWith(ship));
  check(`${where}：${ship}${tail || ' 原本的樣子'}`, got.length > 0 && got.every((p) => p === `${ship}-body${tail}` || p === `${ship}-gun${tail}`) && got.includes(`${ship}-body${tail}`), got);
};
const tidy = async (where: string, tag = ''): Promise<void> => {
  const bad = (await inspect(page)) as string[];
  check(`${where}：排版`, !bad.length, bad.slice(0, 5));
  if (tag) await shot(tag);
};
const paints = () => T((t) => t.paints) as Promise<(string | null)[]>;
const kept = async () => (JSON.parse((await g.saved('progress'))!) as W).paints ?? {};
/** 進關卡，看三種受損程度和殘骸 */
async function level(ship: string, tail: string, id: string): Promise<void> {
  await run((l) => (window as W).__trial.startLevel(l), id);
  await until('playing', 40);
  for (const wear of [0, 1, 2]) {
    await run((k) => {
      const p = (window as W).__trial.world.player;
      Object.assign(p, { hp: [p.maxHp, Math.ceil(p.maxHp * 0.5), 1][k as number], invuln: 0 });
    }, wear);
    await frames(2, true);
    const scar = await run(() => {
      const seen: string[] = [];
      const walk = (n: W): void => {
        if (!n.active) return;
        const p = n.components.find((c: W) => c.spriteFrame)?.spriteFrame.name;
        if (p?.startsWith('wear-')) seen.push(p);
        n.children.forEach(walk);
      };
      walk((window as W).__trial.field.root);
      return seen.join();
    });
    check(`關卡裡 ${ship}：受損 ${wear}`, scar === ['', 'wear-1', 'wear-2'][wear], scar);
    await same(`關卡裡 受損 ${wear}`, 'ship', ship, tail);
    await shot(`${ship}-play${wear}`);
  }
  await run(() => (window as W).__trial.cheat('fail'));
  await frames(14, true);
  await same('殘骸', 'bits', ship, tail);
  await shot(`${ship}-wreck`);
}

async function win(): Promise<void> {
  await same('還沒拿到時的首頁', 'button:ship', who, '');
  await press('ship');
  await until('ships', 40);
  check('還沒拿到時看得到樣子和怎麼拿', (await wears('button:paint-tent')).includes(`${who}-body-tent`) && (await has(await say((w) => w.paint.need(w.codex.foes.claw[0])))));
  await tidy('還沒拿到', '1-locked');
  await press('paint-tent', 4);
  check('按了說明怎麼拿，示範先穿給你看，不會真的換上', (await paints()).every((p) => p === null) && Object.keys(await kept()).length === 0 && (await wears('field')).includes(`${who}-body-tent`), await wears('field'));
  await frames(20, true);
  await tidy('試穿', '2-trial');
  await press('back');
  await until('title', 40);

  await run(() => (window as W).__trial.startLevel('w2-10'));
  await until('playing', 5);
  await run(() => (window as W).__trial.cheat('win'));
  await until('verdict', 170);
  check('過關畫面說拿到新塗裝', (await has(await say((w) => w.paint.got))) && (await has(await say((w) => w.paint.names.tent))));
  await tidy('過關', '3-verdict');
  await same('過關畫面上的船', 'button:look', who, '-tent');
  await press('look');
  await until('ships', 40);
  await tidy('從過關畫面到換船頁', '4-hangar');
  check('剛拿到還沒換上，照原本的', (await paints())[SHIPS.indexOf(who)] === null);
  await press('paint-tent', 30);
  check('換上了，只有這一艘換', (await paints()).every((p, i) => (p === 'tent') === (SHIPS[i] === who)) && (await kept())[who] === 'tent', await kept());
  await tidy('換上', '5-worn');
  await same('換船頁的卡片', `button:ship-${who}`, who, '-tent');
  await press('back');
  await until('map', 60);
  await run(() => (window as W).__trial.home());
  await until('title', 60);
  await same('首頁的按鈕', 'button:ship', who, '-tent');
  await same('首頁示範的船', 'field', who, '-tent');
  await tidy('首頁', '6-home');
  await g.toMap(2);
  await press('level3');
  await until('brief', 40);
  await same('說明頁', 'brief', who, '-tent');
  await tidy('說明頁', '8-brief');
  await press('go');
  await until('playing', 40);
  await same('關卡裡', 'ship', who, '-tent');
  await run(() => (window as W).__trial.cheat('win'));
  await until('verdict', 170);
  check('再過別的關不會再說一次', !(await find('look')));
  await run(() => (window as W).__trial.startLevel('w2-10'));
  await until('playing', 5);
  await run(() => (window as W).__trial.cheat('win'));
  await until('verdict', 170);
  check('第二次打倒頭目不會再說一次', !(await find('look')));
  await g.reload();
  check('重開還在', (await paints())[SHIPS.indexOf(who)] === 'tent');
  await same('重開後的首頁', 'button:ship', who, '-tent');
  await press('ship');
  await until('ships', 40);
  await press('paint-plain', 10);
  check('可以換回原本的，也會記住', (await paints())[SHIPS.indexOf(who)] === null && (await kept())[who] === 'plain');
  await press('back');
  await until('title', 60);
  await same('換回來的首頁', 'button:ship', who, '');
}
async function look(): Promise<void> {
  check('更新前就打倒過的直接有，沒選之前是原本的樣子', (await paints()).every((p) => p === null) && Object.keys(await kept()).length === 0);
  check('首頁的船按鈕有新東西的點', await T((t) => t.shows('news', 'button:ship')) as boolean);
  await press('ship');
  await until('ships', 40);
  for (const ship of SHIPS) {
    await press(`ship-${ship}`, 20);
    check(`${ship}：可以換，不寫怎麼拿`, !(await has(await say((w) => w.paint.need(w.codex.foes.claw[0])))));
    await press('paint-tent', 60);
    await same('換船頁示範', 'field', ship, '-tent');
    await tidy(`換船頁 ${ship}`, `hangar-${ship}`);
  }
  check('四艘都換上', (await paints()).every((p) => p === 'tent'), await kept());
  await frames(30, true);
  for (const [i, ship] of SHIPS.entries()) {
    await run(() => (window as W).__trial.home());
    await until('title', 50);
    await press('ship');
    await until('ships', 40);
    await press(`ship-${ship}`, 5);
    await press('back');
    await until('title', 50);
    await same('首頁的按鈕', 'button:ship', ship, '-tent');
    await shot(`home-${ship}`);
    await g.toMap(2);
    await same('選關頁停在旁邊的船', 'at', ship, '-tent');
    await tidy(`選關頁 ${ship}`, `map-${ship}`);
    await level(ship, '-tent', ['w1-1', 'w2-1', 'w1-6', 'w2-4'][i]!);
  }
  // 沒換塗裝的船也要是原本的樣子
  await run(() => (window as W).__trial.home());
  await until('title', 50);
  await press('ship');
  await until('ships', 40);
  await press('ship-comet', 5);
  await press('paint-plain', 5);
  await level('comet', '', 'w1-2');
}
try {
  await frames(40, true);
  if (part === 'win') await win();
  else await look();
  check('沒有錯誤', !g.problems.length && !g.site.missing.length, [...g.problems.slice(0, 4), ...g.site.missing]);
} catch (e) {
  check('跑完', false, String(e).slice(0, 400));
  await page.screenshot({ path: `${OUT}/paint-${name}-error-${part}.png` }).catch(() => {});
} finally {
  await g.close();
}
end();
