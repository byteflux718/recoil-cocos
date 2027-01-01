// 第五世界「時間鐘錶城」：每關每段拍三張（停住、開槍時、又停住），看時間有沒有停住、走得順不順；
// 暫停、換段、重來、離開去別的世界，時間快慢和畫面都要恢復。過關用真的觸控的是 cocos-levels.ts。
// 用法：node scripts/cocos-tower.ts <包> <chromium|webkit> <尺寸> [關卡，逗號分開] [船] [語言]
import { mkdirSync } from 'node:fs';
import { idOf } from './cocos-codes.ts';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
// @ts-expect-error 純 JavaScript
import { inspect } from '../cocos/ci/kit.mjs';
type W = any;
const [, , dir, engine = 'chromium', view = '390x844', which = '5-1,5-2,5-3', ship = 'comet', lang = 'hant'] = process.argv as unknown as string[];
const out = 'artifacts/cocos/tower';
mkdirSync(out, { recursive: true });
const name = `${apiOf(dir!) ?? 'web'}-${engine}-${view}-${ship}-${lang}`;
const { check, end } = judge(`時鐘 ${name}`);
const g = await rig({ dir: dir!, engine, view, lang, store: { gift: '1', progress: { ...levelsDone(49), ship } }, dpr: Number(process.env.DPR ?? 1) });
const { mouse } = g.page;
const [cx, cy] = [g.width * 0.3, g.height * 0.62];
let held = false;
/** 往畫面上的角度 a 按住：手機拖搖桿，桌面用滑鼠指 */
const press = async (a: number): Promise<void> => {
  held = true;
  if (g.f) {
    await g.f.down(cx, cy);
    await g.f.move(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60);
  } else {
    const at = (await g.run(() => { const { toScreen, world } = (window as W).__trial; return toScreen(world.player.x, world.player.y); })) as { x: number; y: number };
    await mouse.move(...(await g.reach(at, Math.cos(a), Math.sin(a))));
    await mouse.down();
  }
  await g.settle();
};
/** 重鎚手途中就放開了，再放一次沒有事 */
const release = async (): Promise<void> => {
  if (!held) return;
  held = false;
  await (g.f ? g.f.up(cx, cy) : mouse.up());
  await g.settle();
};
interface Now { rate: number; sum: number; going: boolean; part: number; shots: number; hp: number }
const now = () => g.run(() => { const w = (window as W).__trial.world; const c = w.clock; return c && { rate: c.rate, sum: c.sum, going: c.going, part: c.part, shots: w.enemyShots.length, hp: w.player.hp }; }) as Promise<Now>;
const phase = () => g.run(() => (window as W).__trial.phase) as Promise<string>;
const pick = async (): Promise<void> => {
  for (let i = 0; i < 4 && (await phase()) === 'picking'; i++) {
    await g.frames(50, true);
    await g.press('card1', 60);
  }
};
/** 測試時不要被打死 */
const safe = () => g.run(() => Object.assign((window as W).__trial.world.player, { invuln: 1.5 }));
const clean = async (what: string): Promise<void> => {
  const odd = await g.extra();
  check(`${what}：畫面和遊戲一樣`, !odd.length, odd);
};
/** 平常拍不到的瞬間：鬧鐘在響、昨天的自己正在走、砲彈正在倒退 */
async function lively(part: number, shot: (tag: string) => Promise<unknown>): Promise<void> {
  const run = (frames: number, go: string): Promise<unknown> => g.run(([n, what]) => {
    const w = (window as W).__trial.world;
    const c = w.clock;
    const here = (q: W): boolean => !q.spec.during || (n >= q.spec.during[0] && n <= q.spec.during[1]);
    w.player.invuln = 2;
    const to = what === 'plate' ? c.plates.find((q: W) => here(q) && !q.past)?.spec : what === 'crank' ? c.cranks.find(here) : null;
    if (to) Object.assign(w.player, { x: to.x, y: to.y, px: to.x, py: to.y, vx: 0, vy: 0 });
    else c.wound = 0.5;
    if (what === 'ring') c.alarms.find(here).left = 0.01;
  }, [part, go] as const).then(() => g.frames(frames, true));
  const has = (await g.run(() => { const c = (window as W).__trial.world.clock; return c.alarms.length ? 'ring' : c.plates.length ? 'plate' : c.cranks.length ? 'crank' : ''; })) as string;
  if (!has) return;
  if (has === 'crank') for (let i = 0; i < 7; i++) await run(24, 'run');
  await run(has === 'plate' ? 70 : 12, has);
  if (has === 'plate') await run(20, 'run');
  await shot(`5${{ ring: '鈴響', plate: '昨天', crank: '倒帶' }[has]}`);
}
try {
  for (const code of which!.split(',')) {
    await g.run((l) => (window as W).__trial.brief(l), idOf(code));
    await g.until('brief', 40);
    await g.page.screenshot({ path: `${out}/${name}-${code}-brief.png` });
    await g.press('go', 20);
    await g.until('playing', 60);
    const parts = (await g.run(() => (window as W).__trial.world.course.level.parts?.length ?? 1)) as number;
    for (let part = 1; part <= parts; part++) {
      const shot = (tag: string) => g.page.screenshot({ path: `${out}/${name}-${code}-${part}-${tag}.png` });
      // 進到這一段，時鐘自己走一下就停住
      await g.frames(200, true);
      await pick();
      await g.frames(30, true);
      const still = await now();
      check(`${code} 第 ${part} 段：不開槍，時間停住`, still.rate < 0.06 && !still.going && still.part === part, still);
      const bad = (await inspect(g.page)) as string[];
      check(`${code} 第 ${part} 段：排版`, !bad.length, bad.slice(0, 4));
      await shot('1停住');
      await safe();
      const aim = (await g.run(() => {
        const { toScreen, world: w } = (window as W).__trial;
        const [a, b] = [toScreen(w.player.x, w.player.y), toScreen(520, w.player.y > 300 ? 100 : 460)];
        return Math.atan2(b.y - a.y, b.x - a.x);
      })) as number;
      await press(aim);
      const rates: number[] = [still.rate];
      for (let i = 0; i < 12; i++) {
        await g.frames(4, true);
        rates.push((await now()).rate);
        if (ship === 'hammer' && i === 7) await release();
      }
      const run = await now();
      check(`${code} 第 ${part} 段：開槍，時間才走`, Math.max(...rates) > 0.5 && run.sum > still.sum + 0.1, rates.map((v) => v.toFixed(2)).join(' '));
      await shot('2開槍');
      if (part === 1) {
        // 正在走的時候按暫停：時間不會偷走，也不會快轉
        await release();
        await g.press('pause', 30);
        await g.until('paused', 30);
        const a = await now();
        await g.frames(120, true);
        const b = await now();
        check(`${code}：暫停時時鐘不走`, a.sum === b.sum && a.rate === b.rate, [a.sum, b.sum]);
        await g.page.screenshot({ path: `${out}/${name}-${code}-pause.png` });
        await g.press('resume', 4);
        await g.until('playing', 2);
        check(`${code}：繼續之後接著走`, (await now()).sum - b.sum < 0.2, (await now()).sum - b.sum);
      } else await release();
      await g.frames(150, true);
      await pick();
      const back = await now();
      check(`${code} 第 ${part} 段：放開就停住`, back.rate < 0.06, back);
      await shot('3又停住');
      await clean(`${code} 第 ${part} 段`);
      if (part === parts) {
        await lively(part, shot);
        break;
      }
      for (let k = 0; k < 60; k++) {
        await pick();
        const done = await g.run((n) => {
          const w = (window as W).__trial.world;
          if (w.over || w.course.part >= n) return true;
          const gem = w.shards.find((s: W) => s.gem);
          const { parts: list, goal } = w.course.level;
          w.player.invuln = 1;
          if (goal.kind === 'clear') for (const e of w.enemies) e.hp = 0;
          const bell = w.clock.alarms.find((q: W) => !q.off && q.spec.during?.[0] === n);
          if (goal.kind === 'escort') {
            // 發條鳥直接走到這一段的終點
            const to = goal.path.slice(0, list[n - 1].until + 1);
            w.course.cargo.s = to.reduce((s: number, q: W, i: number) => s + (i ? Math.hypot(q[0] - to[i - 1][0], q[1] - to[i - 1][1]) : 0), 0);
            w.course.cargo.stops = (goal.stops ?? []).filter((q: number) => q < to.length).length;
          }
          if (goal.kind !== 'exit') {
            // 出怪也照時鐘，幫它撥快
            w.clock.wound = 0.5;
            return false;
          }
          const [ex, ey] = bell ? [bell.x, bell.y] : (list[w.course.part].exit ?? [goal.x, goal.y]);
          Object.assign(w.player, { x: gem?.x ?? ex, y: gem?.y ?? ey, px: gem?.x ?? ex, py: gem?.y ?? ey, vx: 0, vy: 0, invuln: 1 });
          return false;
        }, part);
        if (done) break;
        await g.frames(6, true);
        if (k === 59) check(`${code} 第 ${part} 段：換得到下一段`, false);
      }
      await g.frames(6, true);
      await shot('4換段');
      await clean(`${code} 換到第 ${part + 1} 段`);
    }
    // 走到一半重來：時鐘、子彈都和第一次一樣
    await press(0.4);
    await g.frames(20, true);
    await release();
    await g.press('pause', 30);
    await g.until('paused', 20);
    await g.press('again', 4);
    await g.until('playing', 2);
    const fresh = await now();
    check(`${code}：重來之後時鐘從頭開始`, fresh.sum < 0.5 && fresh.part === 1, fresh);
    await clean(`${code} 重來`);
    await g.frames(200, true);
    await g.page.screenshot({ path: `${out}/${name}-${code}-again.png` });
  }
  // 打到一半離開，去別的世界：時間照常走，鐘錶城的東西都收掉
  await press(0.4);
  await g.frames(12, true);
  await release();
  for (const id of ['w1-3', 'w4-1', 'w5-1']) {
    await g.run((l) => (window as W).__trial.startLevel(l), id);
    await g.until('playing', 60);
    const t = (await g.run(() => (window as W).__trial.world.t)) as number;
    await g.frames(60, true);
    const gone = ((await g.run(() => (window as W).__trial.world.t)) as number) - t;
    const own = id === 'w5-1';
    check(`換到 ${id}，${own ? '有時鐘' : '沒有時鐘，時間照常'}`, Boolean(await now()) === own && Math.abs(gone - 1) < 0.1, gone);
    await clean(`換到 ${id}`);
    await g.page.screenshot({ path: `${out}/${name}-then-${id}.png` });
  }
  check('沒有錯誤', !g.problems.length && !g.site.missing.length, [...g.problems.slice(0, 4), ...g.site.missing]);
} catch (e) {
  check('跑完', false, String(e).slice(0, 400));
  await g.page.screenshot({ path: `${out}/${name}-error.png` }).catch(() => {});
}
await g.close();
end();
