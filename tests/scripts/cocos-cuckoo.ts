// 第五世界的頭目「咕咕鐘」：從 5-9 接著玩，每一回合看時間停住、在走各一張，再用真的手指或滑鼠開火過關。
// 用法：node scripts/cocos-cuckoo.ts <網頁版或小遊戲包> <chromium|webkit> <尺寸> [hant|hans] [a|b]；圖在 artifacts/cocos/cuckoo-*
import { mkdirSync } from 'node:fs';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
type At = [x: number, y: number];
// 分兩半，可以分開跑：a 從世界頁到第三回合；b 直接進關，從轉場到結局
const [, , dir, engine, view, lang = 'hant', half = 'ab'] = process.argv as unknown as [string, string, string, string, string, string?, string?];
const OUT = 'artifacts/cocos';
mkdirSync(OUT, { recursive: true });
const name = `${apiOf(dir) ?? 'web'}-${engine}-${view}-${lang}`;
const { check, end } = judge(`咕咕鐘 ${name} ${half}`);
const g = await rig({ dir, engine, view, lang, store: { progress: levelsDone(49, { version: 4, bosses: 4, games: 90 }), world: '5' }, seed: 7 });
const T = <R>(f: (t: W) => R): Promise<R> => g.run(`(${f.toString()})(window.__trial)` as never) as Promise<R>;
const flat = (s: string): string => s.replace(/\s/g, '');
const has = async (s: string): Promise<boolean> => flat((await g.words()).join('')).includes(flat(s));
const say = (f: string) => g.run(`(${f})(window.__trial.words[window.__trial.lang].table)` as never) as Promise<string>;
/** 提示的兩行字一前一後跳出來，等一下 */
const advice = async (k: string): Promise<boolean> => {
  const [head, sub] = [await say(`(w) => w.advice.${k}[0]`), await say(`(w) => w.advice.${k}[1]`)];
  for (let i = 0; i < 14; i++) {
    if ((await has(head)) && (await has(sub))) return true;
    await g.frames(4, true);
  }
  return false;
};
const mode = () => T((t) => t.world.boss?.boss.mode ?? 'none') as Promise<string>;
const round = () => T((t) => t.world.boss?.boss.cuckoo.round ?? 6) as Promise<number>;
const friend = () => T((t) => { const f = t.world.boss?.boss.cuckoo.friend; return f && { x: f.x, y: f.y, state: f.state }; }) as Promise<{ x: number; y: number; state: string } | null>;
const rate = () => T((t) => t.world.clock.rate) as Promise<number>;
const look = async (where: string, tag: string): Promise<void> => {
  await g.frames(1, true);
  const bad = (await inspect(g.page)) as string[];
  check(`${where}：排版`, !bad.length, bad.slice(0, 6));
  await g.page.screenshot({ path: `${OUT}/cuckoo-${name}-${tag}.png` });
};
const put = ([x, y]: At): Promise<void> => g.run(([x, y]: W) => {
  const { world: w } = (window as W).__trial;
  Object.assign(w.player, { x, y, px: x, py: y, vx: 0, vy: 0, hp: w.player.maxHp, invuln: 0 });
}, [x, y]) as Promise<void>;
/** 走到頭目換成其中一招；等的時候把船釘在這裡 */
const wait = async (want: string | string[], stay: At | null = null, most = 500): Promise<boolean> => {
  const list = [want].flat();
  for (let i = 0; i < most && ![...list, 'none'].includes(await mode()); i += 2) {
    if (stay) await put(stay);
    await g.frames(2);
  }
  return list.includes(await mode());
};
/** 朝場地的這裡瞄準、開火 */
let held = false;
const hold = async ([x, y]: At): Promise<void> => {
  const [dx, dy] = await g.run(([x, y]: W) => {
    const { world: { player: p }, layout } = (window as W).__trial;
    const d = Math.hypot(x - p.x, y - p.y) || 1;
    return layout.flip ? [(y - p.y) / d, (x - p.x) / d] : [(x - p.x) / d, (y - p.y) / d];
  }, [x, y]) as At;
  const [cx, cy] = [g.width * 0.45, g.height * 0.72];
  if (g.f) {
    if (!held) await g.f.down(cx, cy);
    await g.f.move(cx + dx * 60, cy + dy * 60);
  } else {
    const at = await T((t) => t.toScreen(t.world.player.x, t.world.player.y));
    await g.page.mouse.move(...(await g.reach(at, dx, dy)));
    if (!held) await g.page.mouse.down();
  }
  held = true;
};
const free = async (): Promise<void> => {
  if (!held) return;
  held = false;
  if (g.f) await g.f.up(g.width * 0.45, g.height * 0.72);
  else await g.page.mouse.up();
  await g.settle();
};
const key = (real: boolean) => g.run((real: W) => { const k = (window as W).__trial.world.boss?.boss.cuckoo.keys.find((q: W) => q.real === real); return k ? [k.x, k.y] : null; }, real) as Promise<At | null>;
/** 碰真的鑰匙：倒帶，鐘少一格 */
const wind = async (no: number, tag: string): Promise<boolean> => {
  const at = await key(true);
  if (!at) return false;
  await put(at);
  await g.frames(6, true);
  check(`第 ${no} 回合：碰到鑰匙就倒帶`, (await T((t) => t.world.clock.rewind)) > 0);
  await look('倒帶', `${tag}-rewind`);
  const ok = await wait('ouch');
  await g.frames(10, true);
  await look('噹', `${tag}-bong`);
  return ok && (await round()) === no;
};
const REST: At = [330, 470];

async function first(): Promise<void> {
  await g.press('worlds');
  await g.until('worlds');
  await g.press('world5');
  await g.until('map', 70);
  await look('世界頁', '00-map');
  check('過了 5-9 的存檔，第 5-10 關可以玩', (await T((t) => t.level)) === 'w5-10');
  await g.press('level10');
  await g.until('brief');
  await look('說明', '00-brief');
  await g.press('go');
  await g.until('playing', 70);
  check('放牠自己的音樂', (await T((t) => t.sound.song)) === 'cuckoo');
  await g.frames(40, true);
  await look('登場', '01-intro');

  await wait('call', REST);
  await g.frames(24, true);
  check('先說去碰發條鑰匙', await advice('wind'));
  await look('叫奇點', '02-call');
  await wait('play', REST);
  await put(REST);
  await g.frames(40, true);
  const before = await T((t) => Math.hypot(t.world.player.x - 330, t.world.player.y - 470)) as number;
  check('停火：時間停住，吸不動', (await rate()) < 0.2 && before < 30, { 走了: before });
  await look('奇點：停住', '03-hole-still');
  for (let i = 0; i < 12; i++) {
    await put(REST);
    await hold([330, 550]);
    await g.frames(5, true);
  }
  check('開槍：時間在走', (await rate()) > 0.7);
  await look('奇點：在走', '04-hole-run');
  await free();
  // 直接打鐘：不扣血，說子彈打不動
  const life = await T((t) => t.world.boss.hp);
  await put([330, 280]);
  await hold([520, 280]);
  await g.frames(40, true);
  check('打鐘不扣血，說子彈打不動', (await T((t) => t.world.boss.hp)) === life && (await advice('wood')));
  await look('子彈彈開', '05-clank');
  await free();
  check('第一回合成功，少一格', await wind(1, '06'));

  await wait('call', REST);
  check('第二回合說鑰匙在爪子上', await advice('perch'));
  await look('叫夾娃娃機', '07-call');
  await wait('play', REST);
  const lured = async (at: At, tag: string): Promise<boolean> => {
    for (let i = 0; i < 400 && (await friend())?.state !== 'lock'; i += 4) {
      await put(at);
      await hold([at[0], at[1] + 200]);
      await g.frames(4);
      if (i === 60) await look('影子在追', `${tag}-chase`);
    }
    await g.frames(2, true);
    await look('影子停住了', `${tag}-lock`);
    return (await friend())?.state === 'lock';
  };
  check('影子追到就停住', await lured([250, 180], '08'));
  for (let i = 0; i < 200 && !(await key(true)); i += 4) {
    await put([420, 480]);
    await hold([420, 560]);
    await g.frames(4);
  }
  await free();
  await put([420, 480]);
  await g.frames(4, true);
  await look('夾空了，鑰匙掉出來', '09-drop');
  check('第二回合成功，少一格', await wind(2, '10'));

  await wait('call', REST);
  check('第三回合說哪把是真的', await advice('bait'));
  await look('叫鮟鱇', '11-call');
  await wait('play', REST);
  const MID: At = [520, 470];
  await put(MID);
  await g.frames(30, true);
  await look('四把鑰匙：停住', '12-keys-still');
  await hold([520, 560]);
  for (let i = 0; i < 14; i++) {
    await put(MID);
    await g.frames(5, true);
  }
  await look('四把鑰匙：在走', '13-keys-run');
  await free();
  const fake = await key(false);
  await put(fake!);
  await g.frames(8, true);
  check('碰到假的：被咬一口，那把不見', (await T((t) => t.world.boss.boss.cuckoo.keys.length)) === 3 && (await T((t) => t.world.player.hp < t.world.player.maxHp)));
  await look('假的', '14-bite');
  check('第三回合成功，少一格', await wind(3, '15'));
}
async function second(): Promise<void> {
  if ((await round()) < 3) await g.run(() => {
    const { world: w } = (window as W).__trial;
    const e = w.boss;
    e.hp = e.boss.maxHp / 2;
    Object.assign(e.boss.cuckoo, { round: 3, friend: null, keys: [] });
    Object.assign(e.boss, { mode: 'ouch', t: 0.02, dur: 1 });
  });
  await put(REST);
  await g.run(() => { (window as W).__trial.world.player.hp = 1; });
  await wait('change');
  await g.frames(40, true);
  check('轉場補一格血', (await T((t) => t.world.player.hp)) === 2);
  check('說時間反過來了', await advice('upside'));
  await look('轉場', '20-change');
  await wait('call', REST);
  await g.frames(20, true);
  check('第四回合說從鐘前面飛過去', await advice('follow'));
  await look('叫橡皮擦', '21-call');
  await wait('play', REST);
  await put([150, 280]);
  await hold([40, 280]);
  await g.frames(40, true);
  check('轉場後：開槍時間停住', (await rate()) < 0.2, await rate());
  await look('橡皮擦：停住', '22-rub-still');
  await free();
  // 飛過鐘面，牠照著擦過來
  for (let x = 150; x <= 900; x += 30) {
    await put([x, 280]);
    await g.frames(3, true);
  }
  check('轉場後：不開槍時間在走', (await rate()) > 0.7, await rate());
  await put([900, 280]);
  await look('橡皮擦：在走', '23-rub-run');
  check('照著路擦到鐘，少一格', (await wait('ouch', [900, 280])) && (await round()) === 4);
  await g.frames(8, true);
  await look('噹', '24-bong');

  await wait('call', REST);
  check('第五回合說到鐘上面等影子', await advice('above'));
  await wait('play', REST);
  const HOME: At = [520, 280];
  for (let i = 0; i < 500 && (await friend())?.state !== 'lock'; i += 3) {
    await put(HOME);
    await g.frames(3);
    if (i === 60) await look('爪子追過來', '25-claw');
  }
  await g.frames(2, true);
  await look('影子停在鐘上', '26-lock');
  check('爪子砸到鐘，少一格', (await wait('ouch', [520, 480])) && (await round()) === 5);

  await wait('call', REST);
  await g.frames(16, true);
  await look('叫小鳥', '26-push');
  check('最後一回合說把小鳥推回家', await advice('push'));
  await wait('play', REST);
  await put(REST);
  await g.frames(70, true);
  await look('小鳥跑出來了', '27-bird');
  /** 站到小鳥的另一邊，往家的方向開槍 */
  const behind = () => T((t) => { const e = t.world.boss; const d = Math.hypot(520 - e.x, 280 - e.y) || 1; const q = [(e.x - 520) / d, (e.y - 280) / d]; return [Math.min(1010, Math.max(30, e.x + q[0]! * 130)), Math.min(530, Math.max(30, e.y + q[1]! * 130))]; }) as Promise<At>;
  for (let i = 0; i < 12 && (await mode()) === 'play'; i++) {
    const at = await behind();
    for (let k = 0; k < 9 && (await mode()) === 'play'; k++) {
      await put(at);
      await hold(HOME);
      await g.frames(5, true);
    }
    if (!i) await look('子彈停在半空', '28-shots-still');
    await free();
    for (let k = 0; k < 8 && (await mode()) === 'play'; k++) {
      await put(at);
      await g.frames(4, true);
      if (!i && k === 1) await look('放開，一起飛', '29-shots-run');
    }
  }
  check('用真的開火把小鳥推回家', ['nest', 'none'].includes(await mode()), await mode());
  await g.frames(14, true);
  await look('回家了', '30-nest');
  await wait('none', null, 300);
  check('結局正在演', await T((t) => t.phase === 'playing' && t.field.fx.fall !== null));
  let told = false;
  for (let i = 0; i < 20 && !told; i++) {
    await g.frames(4, true);
    told = (await has(await say('(w) => w.end.feast'))) && (await has(await say('(w) => w.play.skip')));
  }
  check('說頭目全部打完了，可以跳過', told, await g.words());
  await g.frames(50, true);
  await look('結局：鐘響了', '31-end');
  await g.frames(140, true);
  await look('結局：大家都來了', '32-party');
  // 再按一下就跳到結算，不用看完
  const left = await T((t) => t.world.course.outro) as number;
  await hold([520, 100]);
  await g.frames(6, true);
  await free();
  check('再按一下，跳過結局', left > 1 && (await T((t) => t.phase)) === 'verdict', { 還有: left });
  await g.until('verdict', 600);
  await look('過關', '33-win');
  const saved = await T((t) => t.saved);
  check('存下過關和圖鑑', saved.levels['w5-10']?.stars[0] === true && saved.codex.includes('foe-cuckoo'), saved.codex);
  await g.press('again');
  await g.until('playing', 70);
  await g.frames(20, true);
  check('重玩：時間不是反的', await T((t) => !t.world.clock.flip && t.world.boss.boss.cuckoo.round === 0));
  await wait('play', REST);
  // 輸了要說輸在的那一回合怎麼打
  for (let i = 0; i < 60 && (await T((t) => t.phase)) === 'playing'; i++) {
    await g.run(() => { const { world: { player: p } } = (window as W).__trial; Object.assign(p, { x: 520, y: 280, px: 520, py: 280, hp: 1, invuln: 0 }); });
    await g.frames(2);
  }
  await g.until('verdict', 200);
  await g.frames(40, true);
  const [what, how] = [await say('(w) => w.advice.wind[0]'), await say('(w) => w.advice.wind[1]')];
  check('輸了：說這一回合怎麼打', (await has(what)) && (await has(how)), await g.words());
  await look('輸了', '36-lost');
}
try {
  await g.frames(60, true);
  if (half.includes('a')) await first();
  if (half.includes('b')) {
    if (half === 'b') {
      await g.run(() => (window as W).__trial.startLevel('w5-10'));
      await g.until('playing', 2);
      await wait('call');
    }
    await second();
  }
  check('沒有錯誤', !g.problems.length && !g.site.missing.length, [...g.problems.slice(0, 4), ...g.site.missing]);
} catch (e) {
  check('跑完', false, String(e).slice(0, 400));
  await g.page.screenshot({ path: `${OUT}/cuckoo-${name}-error-${half}.png` }).catch(() => {});
} finally {
  await g.close();
}
end();
