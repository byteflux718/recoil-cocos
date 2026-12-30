// 這個包裡有哪些世界和關卡：打開包直接問遊戲，測試就不用引用遊戲的原始碼。問過的記在暫存資料夾，同一包只問一次。
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rig } from './cocos-rig.ts';

export interface LevelFact { id: string; world: number; no: number; kind: string; /** 分成幾段 */ parts: number }
export interface WorldFact { no: number; total: number; levels: LevelFact[] }
export interface Facts { worlds: WorldFact[]; levels: LevelFact[] }

export async function factsOf(dir: string): Promise<Facts> {
  const file = join(tmpdir(), `recoil-facts-${createHash('sha256').update(readFileSync(`${dir}/assets/main/index.js`)).digest('hex').slice(0, 16)}.json`);
  if (!existsSync(file)) {
    const g = await rig({ dir, engine: 'chromium', view: '390x844' });
    const worlds = await g.run(() => (window as any).__trial.worlds.map((w: any) => ({
      no: w.no, total: w.total, levels: w.levels.map((l: any) => ({ id: l.id, world: l.world, no: l.no, kind: l.kind, parts: l.parts?.length ?? 1 })),
    }))) as WorldFact[];
    await g.close();
    // 同時跑的時候，別人不會讀到寫一半的
    writeFileSync(`${file}.${process.pid}`, JSON.stringify(worlds));
    renameSync(`${file}.${process.pid}`, file);
  }
  const worlds = JSON.parse(readFileSync(file, 'utf8')) as WorldFact[];
  return { worlds, levels: worlds.flatMap((w) => w.levels) };
}
