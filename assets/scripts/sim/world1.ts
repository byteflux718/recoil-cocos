import type { Block, BlockKind, ByShip, Level } from './levels';

/** 第一個世界「漂流帶」。每關的點子、解法和怎麼調。 */

const box = (kind: BlockKind, x: number, y: number, w: number, h: number, hp?: number): Block =>
  ({ at: 'box', kind, x, y, w, h, ...(hp ? { hp } : {}) });
const by = (comet: number, puck: number, flare: number, hammer: number): ByShip => ({ comet, puck, flare, hammer });

/** 場地都用同一個大小，和每日挑戰相同：一眼看得完，不需要鏡頭 */
const size = { world: 1, w: 1040, h: 560 } as const;

export const WORLD1: readonly Level[] = [
  {
    ...size, id: 'w1-1', no: 1, name: '反方向', hint: '想去哪邊，就往反方向開槍。', kind: 'lesson', scene: 'isles',
    start: [120, 200], goal: { kind: 'exit', x: 930, y: 440, need: 8 },
    stars: [{ kind: 'clear' }, { kind: 'time', max: 25 }, { kind: 'shots', max: by(130, 48, 240, 34) }],
    upgrades: false, heavy: false, ammo: null, ease: 0, threat: 0,
    blocks: [box('wall', 330, 0, 36, 300), box('wall', 670, 260, 36, 300)],
    gems: [[250, 80], [90, 470], [250, 470], [518, 470], [518, 90], [690, 120], [950, 90], [800, 470]],
  },
];
