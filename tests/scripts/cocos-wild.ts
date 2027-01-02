// 挑戰模式：排版（各種狀態）和用真的觸控或滑鼠從第 1 波打到第一個頭目之後，再到結算。
// 用法：node scripts/cocos-wild.ts <網頁版> <chromium|webkit> <尺寸> <look|play|admin|unlock> [hant|hans] [船]
// 決定怎麼打的是包裡的自動玩家，操作全部經過瀏覽器的輸入。打完照每一步的輸入重播，結果要完全一樣。
import { mkdirSync, writeFileSync } from 'node:fs';
import { labScript, replayIn, useLab } from './cocos-lab.ts';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
const [, , dir, engine, view, mode, lang = 'hant', ship = 'comet'] = process.argv as unknown as string[];
const OUT = process.env.OUT ?? 'artifacts/cocos';
mkdirSync(OUT, { recursive: true });
const name = `${apiOf(dir!) ? `${apiOf(dir!)}-` : ''}${engine}-${view}-${lang}${ship === 'comet' ? '' : `-${ship}`}`;
const { check, end } = judge(`${name} 挑戰 ${mode}`);
const progress = mode === 'unlock' ? { version: 2, ship: 'comet', kept: [], games: 9, levels: levelsDone(9).levels } : { ...levelsDone(3, { ship, wave: 0, bosses: 0, dailies: 0, kept: [ship] }), games: mode === 'look' ? 0 : 9, ...(mode === 'look' ? { best: { 4: 1200 } } : {}) };
const g = await rig({ dir: dir!, engine: engine!, view: view!, lang, store: { progress, ...(mode === 'admin' ? { mode: '1' } : {}) }, script: labScript(), ...(mode === 'play' ? { seed: Number(process.env.WAVES ?? 12) } : {}) });
const { page, run, frames, settle, f, find, press, reach, until, extra, words, saved, width, height } = g;
const T = <R>(fn: (t: W) => R) => run(new Function(`return (${fn.toString()})(window.__trial)`) as W) as Promise<R>;
const shot = (tag: string) => page.screenshot({ path: `${OUT}/wild-${name}-${tag}.png` });
const look = async (where: string, tag = '') => {
  const bad = (await inspect(page)) as string[];
  check(`${where}：排版`, !bad.length, bad.slice(0, 6));
  if (tag) await shot(tag);
};
const best = async () => (JSON.parse((await saved('progress'))!) as W).best?.[5] ?? 0;
/** 船無敵，走到指定的狀態 */
const set = (s: object) => run((o) => {
  const w = (window as W).__trial.world;
  Object.assign(w, o.world ?? {});
  Object.assign(w.player, o.player ?? {});
  Object.assign(w.upgrades, o.upgrades ?? {});
  if (o.picked) w.picked = o.picked;
}, s);

try {
  if (mode === 'unlock') {
    // 解鎖條件：過第 4、7、10 關。結算頁有「去看看」，換船頁和條件文字也對
    await frames(60);
    await run(() => { const p = (window as W).__trial.using; for (const n of [4, 5, 6, 7, 8, 9]) delete p.levels[`w1-${n}`]; });
    await press('ship');
    await until('ships', 40);
    // 窄的卡片會在空格的地方換行
    const all = (await words()).join('').replace(/\s/g, '');
    check('換船頁寫著新的條件', (lang === 'hans' ? ['通过第 1-4 关', '通过第 1-7 关', '通过第 1-10 关'] : ['過第 1-4 關', '過第 1-7 關', '過第 1-10 關']).every((w) => all.includes(w.replaceAll(' ', ''))), all);
    await look('換船頁', 'unlock-ships');
    for (const [no, id] of [[4, 'puck'], [7, 'hammer'], [10, 'flare']] as const) {
      await run(() => (window as W).__trial.home());
      await frames(30);
      check(`${id} 還鎖著`, await run((k) => { const p = (window as W).__trial.using; return !p.kept.includes(k); }, id));
      await run((n) => { const t = (window as W).__trial; for (let i = 1; i < n; i++) t.using.levels[`w1-${i}`] ??= { stars: [true, false, false], tries: 1, bestTime: 30 }; t.startLevel(`w1-${n}`); }, no);
      await until('playing', 5);
      await run(() => (window as W).__trial.cheat('win'));
      await until('verdict', 140);
      await look(`第 ${no} 關過關，解鎖 ${id}`, `unlock-${id}`);
      check(`第 ${no} 關過關頁有解鎖提示`, Boolean(await find('look')));
      await press('look');
      await until('ships', 40);
      check(`${id} 可以選了`, Boolean(await find(`ship-${id}`)));
    }
    throw null;
  }
  await frames(60, true);
  await look('首頁', 'home');
  check('首頁沒有每日挑戰', !(await words()).some((w) => /每日/.test(w)));
  const names = await words();
  check('按鈕寫的是新名字，沒有舊名字', names.includes(lang === 'hans' ? '挑战模式' : '挑戰模式') && !names.some((w) => /無盡|无尽/.test(w)), names);
  if (mode === 'look') check('加入組合之前的最高分還在，就是現在的最高分', names.some((w) => /1,200/.test(w)) && !names.some((w) => /舊最高|旧最高/.test(w)), names);
  await press('endless');
  await until('playing', 2);
  check('進到挑戰模式第 1 波', await T((t) => t.level === null && t.world.wave === 1 && t.world.course === null));

  if (mode === 'look') {
    await set({ player: { invuln: 1e9 } });
    await frames(70, true);
    await look('第 1 波', 'wave1');
    const tip = (await words()).join();
    check('第一次玩有操作提示', /反方向/.test(tip));
    await set({ world: { score: 128450, combo: 23, maxCombo: 41, comboT: 1.6 }, upgrades: { scatter: 2, ricochet: 1, tail: 1, ram: 1, seek: 2, cannon: 1, hull: 1 }, player: { hp: 2 }, picked: ['scatter', 'scatter', 'ricochet'] });
    await frames(3, true);
    await look('很多強化和連擊', 'busy');
    await press('pause', 40);
    await look('暫停', 'pause');
    await press('resume');
    await until('playing', 5);
    // 頭目波：把前面的波次時間歸零就會走到
    for (let i = 0; i < 14 && (await T((t) => t.world.wave)) < 4; i++) {
      await set({ world: { waveT: 0, enemies: [], enemyShots: [] } });
      await frames(60);
    }
    await frames(40, true);
    check('第 4 波是頭目，背景換成暴風', await T((t) => t.world.wave === 4 && !!t.world.boss && t.scene === 'storm'), await T((t) => [t.world.wave, t.scene]));
    await look('頭目登場', 'boss-in');
    await frames(260, true);
    await look('打頭目', 'boss');
    await run(() => { const w = (window as W).__trial.world; w.boss.hp = w.boss.boss.maxHp * 0.3; });
    await frames(70, true);
    check('發怒換成紅色背景', await T((t) => t.scene === 'stormRage'));
    await run(() => { const o = (window as W).__trial.sound; const f = o.record; o.record = () => { (window as W).__rec = ((window as W).__rec ?? 0) + 1; f.call(o); }; });
    await set({ player: { invuln: 0, hp: 1 }, world: { score: 1284500, t: 754 }, upgrades: { trail: 1, mine: 1, brake: 1 } });
    for (let i = 0; i < 40 && (await T((t) => t.phase)) !== 'results'; i++) {
      await set({ player: { invuln: 0, hp: 1 } });
      await run(() => { const w = (window as W).__trial.world; const p = w.player; if (!w.over) w.enemyShots.push({ x: p.x, y: p.y, px: p.x, py: p.y, vx: 0, vy: 0, r: 40, dead: false, age: 1 }); });
      await frames(15);
    }
    await until('results', 60);
    await look('結算：很多強化、新紀錄', 'results-full');
    check('結算頁寫的是新名字', (await words()).includes(lang === 'hans' ? '挑战模式得分' : '挑戰模式得分'), await words());
    check('有寫新紀錄，成績存起來了', (await words()).some((w) => /新紀錄|新纪录/.test(w)) && (await best()) >= 1284500, await best());
    check('新紀錄有音效', (await run(() => (window as W).__rec)) === 1);
    await press('again');
    await until('playing', 20);
    check('再來一局：乾淨的第 1 波', await T((t) => t.world.wave === 1 && t.world.score === 0 && t.world.picked.length === 0 && t.scene === 'isles'));
    await run(() => { const w = (window as W).__trial.world; w.player.hp = 1; w.player.invuln = 0; const p = w.player; w.enemyShots.push({ x: p.x, y: p.y, px: p.x, py: p.y, vx: 0, vy: 0, r: 40, dead: false, age: 1 }); });
    await until('results', 60);
    await look('結算：馬上就死', 'results-empty');
    check('沒破紀錄就不寫', !(await words()).some((w) => /新紀錄|新纪录/.test(w)));
    if (engine === 'chromium' && g.touch) {
      // 轉方向：場地跟著變，版面重排
      await press('again');
      await until('playing', 40);
      // 瀏覽器晚一點才會通知大小變了
      await page.setViewportSize({ width: height, height: width });
      await page.waitForTimeout(400);
      await frames(20, true);
      check('轉方向後場地跟著變', await T((t) => Math.abs(t.world.w / t.world.h - t.layout.field.w / t.layout.field.h) < 0.01));
      await look('轉方向', 'turn');
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(400);
      await frames(20, true);
    } else {
      await press('back');
      await until('title', 60);
    }
    await run(() => (window as W).__trial.home());
    await frames(60, true);
    await look('首頁有最高分', 'home-best');
    check('首頁寫著最高分', (await words()).some((w) => /1,284,500/.test(w)));
  } else if (mode === 'admin') {
    const before = await saved('progress');
    check('血有多給', await T((t) => t.world.player.maxHp >= 8), await T((t) => t.world.player.maxHp));
    for (let n = 1; n < 4; n++) {
      await frames(40);
      await press('pause', 40);
      if (n === 1) await look('暫停', 'pause');
      await press('skip-wave');
      await until('playing', 5);
      for (let i = 0; i < 30 && (await T((t) => t.world.wave)) === n; i++) await frames(10);
      check(`跳到第 ${n + 1} 波`, (await T((t) => t.world.wave)) === n + 1);
    }
    await frames(280);
    await press('pause', 40);
    await look('頭目波暫停', 'boss-pause');
    await press('skip-phase');
    await until('playing', 20);
    check('頭目直接發怒', await T((t) => t.world.boss?.boss.rage === true));
    await press('pause', 40);
    await press('skip-wave');
    await until('playing', 5);
    for (let i = 0; i < 60 && (await T((t) => t.world.wave)) === 4; i++) await frames(10);
    check('頭目波也能跳過', (await T((t) => t.world.wave)) === 5 && (await T((t) => !t.world.boss)));
    await run(() => { const w = (window as W).__trial.world; w.score = 99999; w.player.hp = 1; w.player.invuln = 0; const p = w.player; w.enemyShots.push({ x: p.x, y: p.y, px: p.x, py: p.y, vx: 0, vy: 0, r: 40, dead: false, age: 1 }); });
    await until('results', 60);
    await look('結算', 'results');
    check('成績沒有寫進正常進度', (await saved('progress')) === before && (await T((t) => t.using.best[5] === 99999 && !t.saved.best[5])));
  } else {
    await useLab(page);
    await run((k) => ((window as W).__bot = (window as W).__lab.skilledBot(k, 0.12, 0.05)), Number(process.env.SEED ?? 5));
    const [cx, cy] = [Math.round(width / 2), Math.round(height * 0.62)];
    let [held, right, taken] = [false, false, 0];
    const seen = new Set<string>();
    const free = async () => {
      if (held) await (f ? f.up(cx, cy) : page.mouse.up());
      if (right) await page.mouse.up({ button: 'right' });
      held = right = false;
    };
    let stop = false;
    let left: string[] = [];
    for (let i = 0; i < 7000; i++) {
      const s = await run(() => {
        const t = (window as W).__trial;
        const w = t.world;
        const more = { phase: t.phase, wave: w.wave, scene: t.scene, downs: w.bossesDown, t: w.t };
        if (t.phase !== 'playing' || w.over) return more;
        const o = (window as W).__bot(w);
        return { ...more, aim: o.aim, fire: o.fire, heavy: o.heavy, at: t.toScreen(w.player.x, w.player.y), knock: t.layout.heavy };
      }) as W;
      seen.add(`${s.wave}:${s.scene}`);
      if (s.phase === 'results') break;
      if (s.phase === 'picking') {
        await free();
        await settle();
        await frames(50, true);
        if (!taken++) await look('選卡', 'pick');
        await press('card1');
        await frames(30);
        continue;
      }
      // 打倒頭目、進到第 6 波後就放手，看自然結束的樣子
      stop ||= s.downs > 0 && s.wave >= 6;
      if (s.phase !== 'playing' || s.aim === undefined || stop) {
        await free();
        await settle();
        await frames(20);
        continue;
      }
      const [dx, dy] = [Math.cos(s.aim), Math.sin(s.aim)];
      if (f) {
        if (s.heavy) {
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
      const photo = i === 260 || i === 900;
      await frames(5, photo);
      if (!left.length) left = await extra();
      if (photo) await look(`第 ${s.wave} 波遊戲中`, `play${i}`);
    }
    await free();
    await until('results', 70);
    await look('結算', 'results');
    const r = await T((t) => ({ ...t.endless, ship: t.world.ship, t: t.world.t, score: t.world.score, wave: t.world.wave, downs: t.world.bossesDown, log: t.log })) as W;
    check('打倒第一個頭目，之後才結束', r.downs >= 1 && r.wave >= 5, { 波: r.wave, 秒: Math.round(r.t), 分: r.score, 頭目: r.downs });
    check('每一波換背景', new Set([...seen].map((k) => k.split(':')[1])).size >= 4, [...seen]);
    check('成績存起來', (await best()) === r.score);
    // 同樣的種子和操作重播一次；紀錄留著，執行機再用 src/sim 重播（cocos-compare.ts）
    const w = await replayIn(page, { endless: r, ship: r.ship, tune: 0, log: r.log });
    writeFileSync(`${OUT}/log-wild-${name}.json`, JSON.stringify({ endless: { seed: r.seed, w: r.w, h: r.h }, ship: r.ship, tune: 0, result: { score: r.score, wave: r.wave, t: r.t }, log: r.log }));
    check('照操作重播，時間、分數、波數完全一樣', w.score === r.score && w.wave === r.wave && w.t === r.t, [w.score, w.wave, w.t, r.t]);
    check('從頭打到尾，畫面上沒有多出來的敵人或特效', !left.length, left);
    await press('back');
    await until('title', 60);
    left = await extra(120);
    check('結算可以回首頁，場上的東西都清掉了', !left.length, left);
  }
  check('沒有錯誤', !g.problems.length && !g.site.missing.length, g.problems.slice(0, 4));
} catch (e) {
  if (e) check('跑完', false, String(e).slice(0, 500));
  if (e) await shot('stuck').catch(() => {});
} finally {
  await g.close();
}
end();
