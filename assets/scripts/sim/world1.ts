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
  {
    ...size, id: 'w1-2', no: 2, name: '越打越遠', hint: '打它的時候，你正在離開它。', kind: 'action', scene: 'ringed',
    start: [520, 280], goal: { kind: 'clear' },
    stars: [{ kind: 'clear' }, { kind: 'noHurt' }, { kind: 'time', max: 28 }],
    upgrades: true, heavy: true, ammo: null, ease: 0, threat: 4, blocks: [],
    script: [
      { wait: 1, foes: [['seeker', 900, 200], ['seeker', 940, 280], ['seeker', 900, 360]] },
      { wait: 7, foes: [['seeker', 140, 200], ['seeker', 100, 280], ['seeker', 140, 360]] },
      { wait: 8, foes: [['seeker', 420, 70], ['seeker', 520, 60], ['seeker', 620, 70]] },
      { wait: 8, foes: [['seeker', 420, 490], ['seeker', 520, 500], ['seeker', 620, 490]] },
      { wait: 8, foes: [['seeker', 940, 120], ['seeker', 940, 440], ['seeker', 100, 120], ['seeker', 100, 440]] },
    ],
  },
];
