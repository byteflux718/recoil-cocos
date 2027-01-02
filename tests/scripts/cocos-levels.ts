// 用真的觸控或滑鼠把關卡打到過關：解鎖順序、星星、下一關、第 10 關過關後開第二世界、每一關的排版。
// 用法：node scripts/cocos-levels.ts <網頁版> <chromium|webkit> <尺寸> <1..5|6..10|1,3,4|2-1,2-2> [hant|hans] [船]
// 給範圍（第一世界的第幾關到第幾關）就一關接一關；用逗號列的就只打那幾關，編號見 cocos-codes.ts，每關從說明頁開始。分段的關卡，每次換段都檢查排版、畫面和遊戲一不一樣，並截圖。
// 決定怎麼打的是包裡的自動玩家（只看遊戲狀態），操作全部經過瀏覽器的輸入。時間自己一格一格走，結果和電腦快慢無關。
// 環境變數 TUNE=1 到 3：船帶著升級打，打完當場重播比對。
// 每一步的輸入都存下來，再用 cocos-compare.ts replay 拿 main 的規則重播，過關時間、子彈、分數要完全一樣。
import { mkdirSync, writeFileSync } from 'node:fs';
import { codeOf, pickFrom } from './cocos-codes.ts';
import { factsOf } from './cocos-facts.ts';
import { labScript, replayIn, useLab } from './cocos-lab.ts';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
const [, , dir, engine, view, part, lang = 'hant', ship = 'comet'] = process.argv as unknown as string[];
const OUT = 'artifacts/cocos';
mkdirSync(OUT, { recursive: true });
const TUNE = Number(process.env.TUNE ?? 0);
const bought = Array.from({ length: TUNE }, (_, i) => `${ship}-${i + 1}`);
const name = `${apiOf(dir!) ? `${apiOf(dir!)}-` : ''}${engine}-${view}-${lang}${ship === 'comet' && !TUNE ? '' : `-${ship}`}${TUNE ? `-tune${TUNE}` : ''}`;
const { check, end } = judge(`${name} ${part}`);
const { worlds: WORLDS, levels: LEVELS } = await factsOf(dir!);
const only = !part!.includes('..');
const [from, to] = only ? [LEVELS.length + 1, LEVELS.length] : (part!.split('..').map(Number) as [number, number]);
const list = only ? pickFrom(LEVELS, part!) : LEVELS.slice(from - 1, to);
if (!list.length) throw new Error(`沒有這些關卡：${part}`);
// 後半段從「前面幾關都過了」開始
const g = await rig({ dir: dir!, engine: engine!, view: view!, lang, shop: TUNE > 0, store: { progress: levelsDone(from - 1, { ship, kept: [ship], bought }) }, script: labScript() });
const { page, site, width, height, problems, run, frames, settle, f, press, reach, until, saved } = g;
try {
  await useLab(page);
  const shot = (tag: string) => page.screenshot({ path: `${OUT}/levels-${name}-${tag}.png` });
  const look = async (where: string) => {
    const bad = (await inspect(page)) as string[];
    if (bad.length) check(`${where}：排版`, false, bad.slice(0, 6));
  };
  const count = (kind: string) => run((k) => (window as W).__trial.boxes().filter((b: W) => new RegExp(`^${k}\\d`).test(b.text)).length, kind);

  /** 從開場打到結算 */
  const play = async (no: string, seed: number, boss: boolean): Promise<boolean> => {
    await run((s) => ((window as W).__bot = (window as W).__lab.pilotBot(s, 0.12, 0.05)), seed);
    const [cx, cy] = [Math.round(width / 2), Math.round(height * 0.62)];
    let held = false;
    let right = false;
    let picks = 0;
    let taken = false;
    let part = 0;
    const free = async () => {
      if (held) await (f ? f.up(cx, cy) : page.mouse.up());
      if (right) await page.mouse.up({ button: 'right' });
      held = right = false;
    };
    for (let i = 0; i < (f ? (boss ? 3600 : 1600) : 4200); i++) {
      const s = await run(() => {
        const T = (window as W).__trial;
        const w = T.world;
        if (T.phase !== 'playing' || w.over) return { phase: T.phase };
        const o = (window as W).__bot(w);
        return { phase: T.phase, aim: o.aim, fire: o.fire, heavy: o.heavy, flip: T.layout.flip, at: T.toScreen(w.player.x, w.player.y), knock: T.layout.heavy, foes: w.enemies.length, t: w.t, boss: Boolean(w.boss), part: w.course.part as number };
      }) as W;
      if (s.phase === 'verdict') break;
      if (s.phase === 'dying') {
        await free();
        await settle();
        await frames(10);
        continue;
      }
      if (s.phase === 'picking') {
        await free();
        await settle();
        await frames(50, true);
        if (!picks++) await look(`第 ${no} 關選卡`);
        await press('card1');
        await frames(30);
        continue;
      }
      if (s.phase !== 'playing') {
        await frames(4);
        continue;
      }
      if (s.part > part) {
        // 收掉和出現的特效剛好看得到。這時剛好升級的話，卡片還在滑進來，選完再量
        await frames(6, true);
        if (await run(() => (window as W).__trial.phase !== 'playing')) continue;
        part = s.part;
        await look(`第 ${no} 關第 ${part + 1} 段`);
        const odd = await g.extra();
        if (odd.length) check(`第 ${no} 關第 ${part + 1} 段：畫面和遊戲一樣`, false, odd);
        await shot(`play${no}-${part + 1}`);
        continue;
      }
      const a = s.flip ? Math.PI / 2 - s.aim : s.aim;
      const [dx, dy] = [Math.cos(a), Math.sin(a)];
      if (f) {
        // 重擊鈕要空出手指：先放開，點一下，再繼續
        if (s.heavy && s.knock) {
          if (held) await f.up(cx, cy);
          held = false;
          await f.down(s.knock.x, s.knock.y);
          await settle();
          await frames(1);
          await f.up(s.knock.x, s.knock.y);
          await settle();
        }
        if (s.fire) {
          if (!held) await f.down(cx, cy);
          await f.move(cx + Math.round(dx * 60), cy + Math.round(dy * 60));
        } else if (held) await f.up(cx, cy);
      } else {
        await page.mouse.move(...(await reach(s.at, dx, dy)));
        if (s.fire !== held) await (s.fire ? page.mouse.down() : page.mouse.up());
        if (s.heavy !== right) await (s.heavy ? page.mouse.down({ button: 'right' }) : page.mouse.up({ button: 'right' }));
        right = s.heavy;
      }
      held = s.fire;
      await settle();
      // 2-7 的第一段三秒多就過得去，太晚拍會變成第二段
      const photo = !taken && s.t > (boss ? 7 : 2);
      await frames(f ? 5 : 3, photo);
      // 剛好在這幾格升級時，卡片還在飛進來，下一輪再拍
      if (photo && (await run(() => (window as W).__trial.phase)) === 'playing') {
        taken = true;
        await look(`第 ${no} 關遊戲中`);
        await shot(`play${no}`);
      }
    }
    await free();
    return run(() => (window as W).__trial.world.course.result?.win === true);
  };

  await frames(60);
  const world = WORLDS[only ? WORLDS.length - 1 : 0]!;
  await g.toMap(world.no);
  check(`地圖是第 ${world.no} 世界，${world.levels.length} 關能玩，其他寫準備中`, (await count('level')) === world.levels.length && (await count('soon')) === world.total - world.levels.length);
  await look('地圖');
  if (from === 1) {
    // 還沒輪到的關卡點了不會進去
    await press('level2');
    await frames(30);
    check('第 2 關還鎖著', (await run(() => (window as W).__trial.phase)) === 'map');
  }
  if (!only) await press(`level${from}`);
  for (const l of list) {
    const no = codeOf(l);
    const boss = l.kind === 'boss';
    // 從地圖點進來的有說明頁；按「下一關」接著玩的直接進場
    const straight = !only && l !== list[0];
    if (only) await run((id) => (window as W).__trial.brief(id), l.id);
    await until(straight ? 'playing' : 'brief', 60);
    const at = await run(() => (window as W).__trial.level);
    if (at !== l.id) throw new Error(`應該在第 ${no} 關，現在是 ${at}`);
    if (!straight) {
      await look(`第 ${no} 關說明`);
      await press('go');
      await until('playing', 4);
    }
    let won = await play(no, l.no, boss);
    let tries = 1;
    for (; !won && tries < 10; tries++) {
      await until('verdict', 130);
      await look(`第 ${no} 關沒過`);
      await press('main');
      await until('playing', 4);
      won = await play(no, l.no + tries * 100, boss);
    }
    await until('verdict', 140);
    const r = await run(() => ({ result: (window as W).__trial.world.course.result, log: (window as W).__trial.log }));
    const kept = JSON.parse((await saved('progress'))!).levels[l.id];
    check(`第 ${no} 關打到過關，成績有存`, won && kept && r.result.stars.every((s: boolean, i: number) => !s || kept.stars[i]), { 第幾次: tries, 秒: r.result?.time?.toFixed(2), 子彈: r.result?.shots, 受傷: r.result?.hurts, 星: r.result?.stars });
    if (!won) throw new Error('打不過，後面不用跑');
    if (TUNE) {
      const { result: again, seen } = await replayIn(page, { level: l.id, ship: ship!, tune: TUNE, log: r.log });
      check(`第 ${no} 關帶著 ${TUNE} 級升級，重播的過關時間、子彈、分數都一樣`, JSON.stringify(again) === JSON.stringify(r.result) && (await run(() => (window as W).__trial.world.tune?.level)) === TUNE, seen);
    }
    writeFileSync(`${OUT}/log-${name}-${l.id}.json`, JSON.stringify({ level: l.id, ship, tune: TUNE, result: r.result, log: r.log }));
    await look(`第 ${no} 關過關`);
    if (boss) await shot('win10');
    const length = l.parts;
    if (length > 1) check(`第 ${no} 關每一段都走到`, (await run(() => (window as W).__trial.world.course.part)) === length - 1, `${length} 段`);
    if (!only && (l.no < to || l.no === 5)) {
      await press('main');
      if (l.no === to) await until('playing', 40);
    }
  }
  if (!only && to === 10) {
    // 第 10 關過完沒有下一關。這裡先回第一世界看看，再去第二世界
    await press('map');
    await until('map', 120);
    check('第 10 關過關後回到第一世界的地圖', (await count('level')) === 10);
    await shot('map-end');
    await frames(400, true);
    await look('全部過關的地圖');
    await press('back');
    await until('worlds', 40);
    await press('world2');
    await until('map', 120);
    check('第二世界開了', (await count('level')) === WORLDS[1]!.levels.length && (await run(() => (window as W).__trial.level)) === 'w2-1');
  }
  check('沒有錯誤、警告、對外請求、找不到的檔案', !problems.length && !site.missing.length, [...problems.slice(0, 4), ...site.missing]);
} catch (e) {
  check('跑完', false, String(e).slice(0, 500));
} finally {
  await g.close();
}
end();
