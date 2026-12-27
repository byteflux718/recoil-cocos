import type { CardId } from '../sim/upgrades';

/** 升級卡的文字，和 main 的 cards.ts 是同一份 */
interface CardText { name: string; gain: string; cost: string }

export const CARDS: Record<CardId, CardText> = {
  scatter: { name: '散彈', gain: '一次射出三發，推力更猛', cost: '射得慢、射程短，更難控制' },
  ricochet: { name: '反彈彈', gain: '子彈碰到牆會彈回來，威力減半', cost: '彈回來打到自己，會再推你一把' },
  tail: { name: '雙向砲', gain: '同時往後開一槍', cost: '前後抵消，推力只剩一半' },
  ram: { name: '衝撞裝甲', gain: '飛得夠快時，撞誰誰受傷', cost: '速度不夠，受傷的還是你' },
  trail: { name: '尾焰', gain: '高速飛過的路線會燒傷敵人', cost: '得把敵人甩在身後' },
  mine: { name: '脫身地雷', gain: '放重擊時在原地留下地雷', cost: '爆炸也會推你，重擊冷卻變長' },
  brake: { name: '急煞', gain: '停止開火就立刻煞車', cost: '不能再靠慣性滑行' },
  cannon: { name: '重砲', gain: '單發威力三倍，還會貫穿', cost: '射得慢，每一發都把你彈飛' },
  seek: { name: '碎片回擊', gain: '撿到碎片就射出追蹤彈', cost: '吸引範圍變小，要自己飛去撿' },
  hull: { name: '加固船殼', gain: '血量上限加一格，並補滿那格', cost: '船變重，推力變小' },
  repair: { name: '緊急修補', gain: '修復兩格血量', cost: '強化已全部疊滿' },
  shield: { name: '護盾', gain: '接下來六秒不會受傷', cost: '強化已全部疊滿' },
  bonus: { name: '獎金', gain: '立刻加分，等級越高加越多', cost: '強化已全部疊滿' },
};
