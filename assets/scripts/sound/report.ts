/**
 * 聲音出錯時記在記憶體裡，只給診斷畫面看，不會存檔也不會傳出去。
 * 沒有聲音也要能玩，所以錯誤只記下來，不往外丟。
 */
const list = new Map<string, number>();
export function report(where: string, e: unknown): void {
  const m = e as { message?: string; errMsg?: string; errCode?: number } | null;
  const text = `${where}: ${m?.message ?? m?.errMsg ?? String(e)}${m?.errCode ? ` (${m.errCode})` : ''}`.slice(0, 120);
  // 同一種錯誤只算次數；太多種時留最早的，通常最早的才是原因
  if (list.has(text) || list.size < 8) list.set(text, (list.get(text) ?? 0) + 1);
}
export const troubles = (): string[] => Array.from(list.entries()).map(([t, n]) => (n > 1 ? `${t} ×${n}` : t));

/** 做一件可能出錯的事；出錯就記下來，回傳 undefined */
export function attempt<T>(where: string, f: () => T): T | undefined {
  try {
    return f();
  } catch (e) {
    report(where, e);
    return undefined;
  }
}
/** 把一個物件的每個方法都包起來：裡面任何一步出錯，都不會連累遊戲或按鈕 */
export function guard<T extends object>(o: T, name: string): T {
  const own = o as Record<string, unknown>;
  const proto = Object.getPrototypeOf(o) as Record<string, unknown>;
  for (const k of Object.getOwnPropertyNames(proto)) {
    if (k === 'constructor') continue;
    const f = Object.getOwnPropertyDescriptor(proto, k)?.value as unknown;
    if (typeof f !== 'function') continue;
    own[k] = (...a: unknown[]) => {
      try {
        return (f as (...b: unknown[]) => unknown).apply(o, a);
      } catch (e) {
        report(`${name}.${k}`, e);
        return undefined;
      }
    };
  }
  return o;
}
