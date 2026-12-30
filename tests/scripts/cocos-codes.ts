// 關卡編號和代號的換算。不引用遊戲的程式，公開的測試也用得到

/** 編號變成關卡代號：3 是 w1-3，2-1 是 w2-1 */
export const idOf = (code: string): string => (code.includes('-') ? `w${code}` : `w1-${code}`);
/** 指令裡的關卡編號：第一世界直接寫 3，其他世界寫 2-3 */
export const codeOf = (l: { readonly world: number; readonly no: number }): string => (l.world === 1 ? String(l.no) : `${l.world}-${l.no}`);
/** 照編號挑關卡：world2 是整個第二世界，all 是全部。可以用逗號接 */
export const pickFrom = <L extends { readonly world: number; readonly no: number }>(levels: readonly L[], which: string): readonly L[] =>
  levels.filter((l) => which.split(',').some((q) => q === 'all' || q === codeOf(l) || q === `world${l.world}`));
/** 遊玩順序的第 i 關（從 0 開始）。每個世界十關 */
export const nthId = (i: number): string => `w${Math.floor(i / 10) + 1}-${(i % 10) + 1}`;
