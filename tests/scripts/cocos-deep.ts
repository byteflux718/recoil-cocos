// 黑暗的關卡：從說明頁按「出發」進去，每關每段拍三張（開槍前、開槍中、停火後），並量畫面上的亮度。
// 檢查：沒照到的地方夠暗但不是全黑、船旁邊看得到、開槍的方向變亮、停火後暗回去、一直開火時不會閃、撿完碎片鯨魚會醒。
// 過關用真的觸控的是 cocos-levels.ts。用法：node scripts/cocos-deep.ts <包> <chromium|webkit> <尺寸> [關卡，逗號分開] [船] [語言]
import { mkdirSync } from 'node:fs';
import { idOf } from './cocos-codes.ts';
import { apiOf, judge, levelsDone, rig } from './cocos-rig.ts';
type W = any;
const [, , dir, engine = 'chromium', view = '390x844', which = '3-1,3-2,3-3,3-4,3-5,3-6,3-7,3-8,3-9', ship = 'comet', lang = 'hant'] = process.argv as unknown as string[];
const out = 'artifacts/cocos/deep';
mkdirSync(out, { recursive: true });
const name = `${apiOf(dir!) ?? 'web'}-${engine}-${view}-${ship}-${lang}`;
const { check, end } = judge(`黑暗 ${name}`);
const g = await rig({ dir: dir!, engine: engine as 'chromium', view, lang, store: { gift: '1', progress: { ...levelsDone(29), ship } }, dpr: Number(process.env.DPR ?? 1) });
const { mouse } = g.page;
const [cx, cy] = [g.width * 0.3, g.height * 0.62];
/** 往畫面上的角度 a 按住：手機拖搖桿，桌面用滑鼠指 */
const press = async (a: number): Promise<void> => {
  if (g.f) {
    await g.f.down(cx, cy);
    await g.f.move(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60);
  } else {
    const at = await g.run(() => { const { toScreen, world } = (window as W).__trial; return toScreen(world.player.x, world.player.y); }) as { x: number; y: number };
    await mouse.move(...(await g.reach(at, Math.cos(a), Math.sin(a))));
    await mouse.down();
  }
  await g.settle();
};
const release = async (): Promise<void> => {
  await (g.f ? g.f.up(cx, cy) : mouse.up());
  await g.settle();
};
/** 重錘按住是蓄力，放開才發射 */
const windup = ship === 'hammer';
const phase = () => g.run(() => (window as W).__trial.phase) as Promise<string>;
/** 場地上幾個位置（場地座標）附近的平均亮度，0 到 1 */
const bright = async (spots: readonly (readonly [number, number])[]): Promise<number[]> => {
  const at = await g.run((list) => list.map(([x, y]: [number, number]) => (window as W).__trial.toScreen(x, y)), spots as [number, number][]);
  const png = (await g.page.screenshot()).toString('base64');
  return g.run(async ([src, list, wide]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();
    const c = document.createElement('canvas');
    [c.width, c.height] = [img.width, img.height];
    const q = c.getContext('2d', { willReadFrequently: true })!;
    q.drawImage(img, 0, 0);
    const k = img.width / (wide as number);
    return (list as { x: number; y: number }[]).map(({ x, y }) => {
      const r = 7;
      const d = q.getImageData(Math.round(x * k - r), Math.round(y * k - r), r * 2, r * 2).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += (0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!) / 255;
      return sum / (d.length / 4);
    });
  }, [png, at, g.width] as const) as Promise<number[]>;
};
const player = () => g.run(() => { const p = (window as W).__trial.world.player; return [p.x, p.y]; }) as Promise<[number, number]>;
/** 先畫成一張圖再貼上去的那一層（洋流的水道、頭目場地的珊瑚）真的看得到：關掉它，這幾個地方的亮度要變 */
const seen = async (layer: string, spots: readonly (readonly [number, number])[]): Promise<{ ok: boolean; most: string }> => {
  const turn = (on: boolean) => g.run(([path, on]) => { const f = (window as W).__trial.field; (path === 'flows' ? f.ground.flows : f.deep.coral).node.active = on; }, [layer, on] as const);
  const all = await bright(spots);
  await turn(false);
  await g.frames(1, true);
  const none = await bright(spots);
  await turn(true);
  await g.frames(1, true);
  // 有箭頭或魚剛好經過的一兩點也會變，所以看第三大的
  const third = all.map((v, i) => Math.abs(v - none[i]!)).sort((a, b) => b - a)[2]!;
  return { ok: third > 0.015, most: third.toFixed(4) };
};
/** 還在選卡就選第一張 */
const pick = async () => {
  for (let i = 0; i < 4 && (await phase()) === 'picking'; i++) {
    await g.press('card1', 20);
    await g.frames(50, true);
  }
};
try {
  for (const code of which.split(',')) {
    // 走玩家真的會走的路：說明頁按「出發」
    await g.run((l) => (window as W).__trial.brief(l), idOf(code));
    await g.until('brief', 40);
    await g.press('go', 20);
    await g.until('playing', 60);
    for (let part = 1; part <= 3; part++) {
      await g.frames(part === 1 ? 190 : 60, true);
      await pick();
      const shot = (n: number) => g.page.screenshot({ path: `${out}/${name}-${code}-${part}-${n}.png` });
      await shot(0);
      const [x, y] = await player();
      // 往場地中央開槍：看得到最多東西
      const aim = Math.atan2(280 - y, 520 - x);
      const beside: [number, number] = [x + Math.cos(aim) * 52, y + Math.sin(aim) * 52];
      // 後座力會讓船往後退，所以每次都量「現在的船」前面一樣遠的地方
      const ahead = async (): Promise<[number, number]> => {
        const [px, py] = await player();
        return [px + Math.cos(aim) * 170, py + Math.sin(aim) * 170];
      };
      // 離船夠遠的幾個地方：可能剛好壓到按鈕、牆或寶石，所以取第二暗的
      const away = [100, 300, 520, 740, 940].flatMap((ax) => [70, 200, 330, 490].map((ay) => [ax, ay] as const)).filter(([ax, ay]) => Math.hypot(ax - x, ay - y) > 330);
      const [near, front, ...rest] = (await bright([beside, await ahead(), ...away])) as [number, number, ...number[]];
      const far = rest.sort((a, b) => a - b)[1]!;
      check(`${code} 第 ${part} 段：沒照到的地方很暗，但不是全黑`, far > 0.006 && far < 0.12, far.toFixed(3));
      const streams = (await g.run(() => (window as W).__trial.world.terrain.flows.flatMap((f: W) => f.path.filter((_: W, i: number) => i % 4 === 2)))) as [number, number][];
      if (streams.length) {
        const { ok, most } = await seen('flows', streams);
        check(`${code} 第 ${part} 段：洋流看得到，不是只有箭頭`, ok, most);
      }
      check(`${code} 第 ${part} 段：船旁邊看得到`, near > far * 1.6, `${near.toFixed(3)} 比 ${far.toFixed(3)}`);
      const s = await g.run(([a, b]) => { const { toScreen } = (window as W).__trial; const [p, q] = [toScreen(0, 0), toScreen(...(b as [number, number]))]; void a; return Math.atan2(q.y - p.y, q.x - p.x); }, [0, [Math.cos(aim) * 100, Math.sin(aim) * 100]] as const) as number;
      await press(s);
      await g.frames(45, true);
      if (windup) {
        await release();
        await g.frames(8, true);
      }
      await shot(1);
      const [lit] = (await bright([await ahead()])) as [number];
      check(`${code} 第 ${part} 段：開槍的方向變亮`, lit > front * 1.5 || front > 0.1, `${front.toFixed(3)} → ${lit.toFixed(3)}`);
      if (part === 1) {
        // 一直開火時量同一個位置：規則上怎麼不會閃在 test/deep.test.ts，這裡看真的畫面
        // 船每次放回原位：後座力推著走的話，量到的是背景換了，不是光在閃
        const seen: number[][] = [];
        const home = await player();
        for (let i = 0; i < 8; i++) {
          if (windup) {
            await press(s);
            await g.frames(24);
            await release();
          }
          await g.run(([a, b]) => Object.assign((window as W).__trial.world.player, { x: a, y: b, px: a, py: b, vx: 0, vy: 0 }), home);
          await g.frames(3, true);
          // 橫著量五點：光在閃的話五點會一起變，只變一兩點的是子彈和火星經過
          const [ax, ay] = await ahead();
          seen.push(await bright([-70, -35, 0, 35, 70].map((d) => [ax - Math.sin(aim) * d, ay + Math.cos(aim) * d] as const)));
        }
        const change = (a: number[], b: number[]): number => a.map((v, k) => Math.abs(v - b[k]!)).sort((p, q) => p - q)[2]!;
        const swing = seen.filter((v, i) => i > 0 && change(v, seen[i - 1]!) > 0.06).length;
        check(`${code}：一直開火時不會閃`, swing <= 1, seen.map((v) => v.map((q) => q.toFixed(2)).join('/')).join(' '));
      }
      if (!windup) await release();
      await g.frames(70, true);
      await shot(2);
      // 直接把船搬到碎片和出口上，換到下一段；要先辦的事（點燈、送珍珠、清敵人、撐時間、護送）直接算做完
      for (let k = 0; k < 60; k++) {
        await pick();
        const done = await g.run((n) => {
          const w = (window as W).__trial.world;
          if (w.over || w.course.outro > 0 || w.course.part >= n) return true;
          const gem = w.shards.find((s: W) => s.gem);
          const { parts, goal, giant } = w.course.level;
          if (!gem && giant) return true;
          for (const q of w.terrain.lamps) if (q.lit < 0) q.lit = 0;
          for (const q of w.terrain.parcels) q.state = 'home';
          if (goal.kind === 'clear') for (const e of w.enemies) e.hp = 0;
          if (goal.kind === 'survive') w.course.t = Math.max(w.course.t, parts[w.course.part].until ?? goal.seconds);
          if (goal.kind === 'escort') Object.assign(w.course.cargo, { s: w.course.cargo.s + 30, brave: 1 });
          if (goal.kind !== 'exit') return false;
          // 坐在泡泡裡的話，每格都會被拉回泡泡
          delete w.player.bubble;
          const [ex, ey] = parts[w.course.part].exit ?? [goal.x, goal.y];
          Object.assign(w.player, { x: gem?.x ?? ex, y: gem?.y ?? ey, px: gem?.x ?? ex, py: gem?.y ?? ey, vx: 0, vy: 0, invuln: 1 });
          return false;
        }, part);
        if (done) break;
        await g.frames(4, true);
        if (k === 59) check(`${code} 第 ${part} 段：換得到下一段`, false);
      }
    }
    if (code === '3-1') {
      const back: [number, number] = [500, 262];
      const [before] = (await bright([back])) as [number];
      await g.frames(75, true);
      await g.page.screenshot({ path: `${out}/${name}-whale.png` });
      const [after] = (await bright([back])) as [number];
      check('撿完碎片，大鯨魚醒來亮起來', after > 0.2, `${before.toFixed(3)} → ${after.toFixed(3)}`);
    }
  }
  // 同一關再進去一次：貼圖換過，還是要看得到
  for (let i = 1; i <= 2; i++) {
    await g.run((l) => (window as W).__trial.startLevel(l), 'w3-10');
    await g.until('playing', 60);
    await g.frames(30, true);
    const edge = Array.from({ length: 20 }, (_, k) => [40 + k * 50, k % 2 ? 26 : 534] as const);
    const { ok, most } = await seen('coral', edge);
    check(`頭目場地第 ${i} 次進去：珊瑚看得到`, ok, most);
  }
  // 離開深海：黑暗和提示都要收掉，回來還在
  for (const id of ['w2-1', 'w3-1']) {
    await g.run((l) => (window as W).__trial.startLevel(l), id);
    await g.until('playing', 60);
    const odd = await g.extra();
    check(`換到 ${id}，黑暗${id === 'w2-1' ? '收掉了' : '還在'}`, !odd.length, odd);
    await g.page.screenshot({ path: `${out}/${name}-then-${id}.png` });
  }
  check('沒有錯誤', !g.problems.length, g.problems.slice(0, 4));
} catch (e) {
  check('跑完', false, String(e).slice(0, 400));
  await g.page.screenshot({ path: `${out}/${name}-error.png` }).catch(() => {});
}
await g.close();
end();
