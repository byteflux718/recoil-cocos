import type { Table } from './hant';

/** 简体中文（中国大陆）。用词照大陆习惯，不是逐字转换 */
export const hans: Table = {
  self: '简体',
  game: '后坐力',
  home: {
    lead: '朝哪开枪，就往反方向飞。', play: '闯关', endless: '无尽模式', daily: '每日挑战', ship: '换飞船', settings: '设置',
    touch: [['拖动', '朝拖动方向连射'], ['第二根手指或重击键', '按住蓄力，松开重击']], mouse: [['按住左键', '瞄准连射'], ['右键或空格键', '按住蓄力，松开重击']],
    shipSide: '飞船往这边', shotSide: '子弹往这边',
  },
  map: { back: '‹ 主菜单', title: '第 1 世界　漂流带' },
  trial: { none: '试玩版暂未开放', levels: '试玩版只开放第 1、2 关' },
  level: {
    title: (no, name) => `第 ${no} 关　${name}`,
    kind: { lesson: '教学', action: '动作', puzzle: '解谜', boss: '首领' },
    names: ['反方向', '越打越远', '刹车', '撞墙转弯', '逆风', '拆出一条路', '一发顶两发', '推一把', '隔墙开火', '奇点'],
    hints: ['想去哪边，就朝反方向开枪。', '你打它的时候，也在远离它。'],
    unlock: (no, name) => `先通过第 ${no} 关“${name}”`,
  },
  goal: {
    exit: '飞到出口', collect: (n) => `收集 ${n} 个碎片，再飞到出口`, clear: '消灭所有敌人', survive: (s) => `坚持 ${s} 秒`, escort: '把货舱护送到终点', boss: '击败奇点',
    shards: (n, all) => `碎片 ${n}/${all}`, open: '出口已打开', left: (n) => `还剩 ${n} 个`, none: '全部消灭', hold: (s) => `再坚持 ${s} 秒`, cargo: (p) => `货舱 ${p}%`,
  },
  star: { clear: '过关', noHurt: '不受伤', time: (s) => `${s} 秒内过关`, shots: (n) => `最多用 ${n} 发子弹`, shards: (n) => `收集 ${n} 个碎片` },
  end: {
    exit: '抵达出口', cleared: '敌人全部消灭', survived: '坚持到底了', delivered: '货舱安全送达', bossDown: '击破奇点', hull: '飞船被击毁了', ammo: '子弹用完，停在半路', cargo: '货舱被击毁了',
  },
  brief: { kicker: (no, kind) => `第 ${no} 关・${kind}`, goal: '目标', noHeavy: '不能使用重击', canUpgrade: '收集碎片可以升级', comet: '彗星', unknown: '？', how: '平稳加速，松手后慢慢停下', go: '出发', back: '返回地图' },
  play: {
    heavy: '重击', level: (n) => `${n} 级`, hot: '过热',
    howHeavyTouch: '被包围时：按住重击键再松开', howHeavyMouse: '被包围时：按住右键再松开', howTouch: '按住屏幕拖动就会开火', howMouse: '按住左键开火',
  },
  pause: { title: '暂停', resume: '继续', again: '重新开始', settings: '设置', map: '返回地图', keys: 'Esc 继续，R 重新开始，M 静音' },
  pick: { up: (n) => `升到 ${n} 级！`, tell: '选择一项强化', more: (n) => `（还剩 ${n} 次）`, level: (n) => `第 ${n} 级`, keys: '点击选择，或按 1、2、3' },
  verdict: {
    win: '过关！', lose: '未过关', fresh: '新获得', had: '已获得', time: (t) => `用时 ${t}`, best: (t) => `，最快 ${t}`, first: '，当前最快', seconds: (s) => `${s} 秒`,
    retry: '再试一次', next: '下一关', map: '返回地图', again: '再玩一次', keysWin: '空格键继续，R 再玩一次，Esc 返回地图', keysLose: '空格键或 R 立即重来，Esc 返回地图',
  },
  settings: { title: '设置', language: '语言', music: '音乐', sfx: '音效', on: '开', off: '关', done: '完成', version: (v) => `版本 ${v}` },
  check: { title: '声音检测', note: '信息只显示在这里，不会上传', beep: '试听音效', swap: '换种播放方式', close: '关闭', fine: '没有错误' },
  cards: {
    scatter: { name: '散弹', gain: '一次射出三发，推力更猛', cost: '射速慢、射程短，更难控制' },
    ricochet: { name: '弹射弹', gain: '子弹碰到墙会反弹，威力减半', cost: '弹回来打到自己，会再推你一把' },
    tail: { name: '双向炮', gain: '同时向后开一枪', cost: '前后抵消，推力只剩一半' },
    ram: { name: '冲撞装甲', gain: '飞得够快时，撞谁谁受伤', cost: '速度不够，受伤的还是你' },
    trail: { name: '尾焰', gain: '高速飞过的路线会灼伤敌人', cost: '得把敌人甩在身后' },
    mine: { name: '脱身地雷', gain: '放重击时在原地留下地雷', cost: '爆炸也会推你，重击冷却变长' },
    brake: { name: '急刹', gain: '停止开火就立刻刹车', cost: '不能再靠惯性滑行' },
    cannon: { name: '重炮', gain: '单发威力三倍，还能穿透', cost: '射速慢，每一发都会把你弹飞' },
    seek: { name: '碎片反击', gain: '捡到碎片就射出追踪弹', cost: '吸附范围变小，要自己飞过去捡' },
    hull: { name: '加固船体', gain: '血量上限加一格，并补满那格', cost: '飞船变重，推力变小' },
    repair: { name: '紧急维修', gain: '修复两格血量', cost: '强化已全部升满' },
    shield: { name: '护盾', gain: '接下来六秒不会受伤', cost: '强化已全部升满' },
    bonus: { name: '奖金', gain: '立即加分，等级越高加得越多', cost: '强化已全部升满' },
  },
};
