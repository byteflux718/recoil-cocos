/** 繁體中文（台灣）。畫面上所有的字都在這裡；要加別的語言，照這份的欄位再寫一份，然後登記在 index.ts */
export const hant = {
  /** 這個語言自己的名稱，設定畫面用 */
  self: '繁體',
  game: '後座力',
  home: {
    lead: '往哪開槍，就往反方向飛。', play: '闖關', endless: '無盡模式', daily: '每日挑戰', ship: '換船', settings: '設定',
    /** 操作說明，一組兩段：做什麼、會怎樣 */
    touch: [['拖曳', '往拖的方向連射'], ['第二指或重擊鈕', '按住蓄力，放開重擊']], mouse: [['按住左鍵', '瞄準連射'], ['右鍵或空白鍵', '按住蓄力，放開重擊']],
    shipSide: '船飛這邊', shotSide: '子彈打這邊',
  },
  map: { back: '‹ 主選單', title: '第 1 世界　漂流帶' },
  trial: { none: '試做版沒有這個', levels: '試做版只有第 1、2 關' },
  level: {
    title: (no: number, name: string) => `第 ${no} 關　${name}`,
    kind: { lesson: '教學', action: '動作', puzzle: '解謎', boss: '頭目' },
    /** 順序就是關卡編號 */
    names: ['反方向', '越打越遠', '煞車', '撞牆轉彎', '逆風', '拆出一條路', '一發當兩發', '推一把', '隔牆開火', '奇點'],
    hints: ['想去哪邊，就往反方向開槍。', '打它的時候，你正在離開它。'],
    unlock: (no: number, name: string) => `先過第 ${no} 關「${name}」`,
  },
  goal: {
    exit: '飛到出口', collect: (n: number) => `撿 ${n} 個碎片，再飛到出口`, clear: '清光敵人', survive: (s: number) => `撐過 ${s} 秒`, escort: '把貨艙送到終點', boss: '打倒奇點',
    shards: (n: number, all: number) => `碎片 ${n}/${all}`, open: '出口開了', left: (n: number) => `剩 ${n} 隻`, none: '清光了', hold: (s: number) => `再撐 ${s} 秒`, cargo: (p: number) => `貨艙 ${p}%`,
  },
  star: { clear: '過關', noHurt: '沒受傷', time: (s: number) => `${s} 秒內過關`, shots: (n: number) => `最多用 ${n} 發子彈`, shards: (n: number) => `撿到 ${n} 個碎片` },
  end: {
    exit: '抵達出口', cleared: '敵人清光了', survived: '撐過去了', delivered: '貨艙安全送達', bossDown: '擊破奇點', hull: '飛船被打壞了', ammo: '子彈用完，停在半路', cargo: '貨艙被打壞了',
  },
  brief: { kicker: (no: number, kind: string) => `第 ${no} 關・${kind}`, goal: '目標', noHeavy: '不能用重擊', canUpgrade: '撿碎片可以升級', comet: '彗星', unknown: '？', how: '平穩加速，放手就慢慢停', go: '出發', back: '回地圖' },
  play: {
    heavy: '重擊', level: (n: number) => `${n} 級`, hot: '過熱',
    howHeavyTouch: '被包圍時：按住重擊鈕再放開', howHeavyMouse: '被包圍時：按住右鍵再放開', howTouch: '按住螢幕拖曳就會開火', howMouse: '按住左鍵開火',
  },
  pause: { title: '暫停', resume: '繼續', again: '重新開始', settings: '設定', map: '回地圖', keys: 'Esc 繼續，R 重新開始，M 靜音' },
  pick: { up: (n: number) => `升到 ${n} 級！`, tell: '選一張強化', more: (n: number) => `（還有 ${n} 張）`, level: (n: number) => `第 ${n} 級`, keys: '點選，或按 1、2、3' },
  verdict: {
    win: '過關！', lose: '沒過關', fresh: '新拿到', had: '之前拿過', time: (t: string) => `花了 ${t}`, best: (t: string) => `，最快 ${t}`, first: '，目前最快', seconds: (s: string) => `${s} 秒`,
    retry: '再試一次', next: '下一關', map: '回地圖', again: '再玩一次', keysWin: '空白鍵繼續，R 再玩一次，Esc 回地圖', keysLose: '空白鍵或 R 馬上重來，Esc 回地圖',
  },
  settings: { title: '設定', language: '語言', music: '音樂', sfx: '音效', on: '開', off: '關', done: '完成', version: (v: string) => `版本 ${v}` },
  /** 找問題用的畫面：連點版本號才會出現 */
  check: { title: '聲音檢查', note: '資料只顯示在這裡，不會傳出去', beep: '試音效', swap: '換一種播法', close: '關閉', fine: '沒有錯誤' },
  cards: {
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
  },
};
export type Table = typeof hant;
