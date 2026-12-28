import { Basic, canPlan, type RawContext } from './basic';
import { attempt } from './report';
import type { TapeHost } from './tape';

/**
 * 聲音和震動碰到平台的地方。只要求兩樣：建立一段聲音、播放它，網頁、微信、抖音都有。
 * 濾波、壓縮、限幅、音量排程，有的平台沒有，沒有就換成簡單的做法。
 */
interface Mini extends TapeHost {
  createWebAudioContext?(): AudioContext;
  getAudioContext?(): AudioContext;
  getSystemInfoSync?(): { platform?: string; system?: string; language?: string; SDKVersion?: string; version?: string; appName?: string; model?: string };
  getStorageSync?(key: string): unknown;
  setStorageSync?(key: string, value: string): void;
  vibrateShort?(o: { type?: string; fail?(): void }): void;
  vibrateLong?(o: { fail?(): void }): void;
}
const G = globalThis as { wx?: Mini; tt?: Mini; AudioContext?: new () => AudioContext; webkitAudioContext?: new () => AudioContext };
/** 抖音也會有 wx 這個名字的相容物件，所以先看 tt */
export const mini: Mini | null = G.tt ?? G.wx ?? null;
export const host: 'douyin' | 'wechat' | 'web' = G.tt ? 'douyin' : G.wx ? 'wechat' : 'web';
/** 音樂改播錄好的檔案。檔案只放在抖音的包裡 */
export const taped = host === 'douyin';
/** 平台和版本；問不到就是空的 */
export const about = (): NonNullable<ReturnType<NonNullable<Mini['getSystemInfoSync']>>> => attempt('getSystemInfoSync', () => mini?.getSystemInfoSync?.()) ?? {};
const hash = typeof location === 'undefined' ? '' : location.hash ?? '';

/** 測試用：假裝平台只有最基本的三種節點 */
const plain = (c: AudioContext): AudioContext => ({
  get currentTime() { return c.currentTime; },
  get sampleRate() { return c.sampleRate; },
  get state() { return c.state; },
  get destination() { return c.destination; },
  createBuffer: (n: number, len: number, rate: number) => c.createBuffer(n, len, rate),
  createBufferSource: () => c.createBufferSource(),
  createGain: () => c.createGain(),
  suspend: () => c.suspend(),
  resume: () => c.resume(),
  close: () => c.close(),
}) as unknown as AudioContext;

export function openContext(): AudioContext {
  const Web = G.AudioContext ?? G.webkitAudioContext;
  const c = mini?.createWebAudioContext?.() ?? mini?.getAudioContext?.() ?? (Web ? new Web() : null);
  if (!c) throw new Error('no audio context');
  if (taped || !canPlan(c)) return new Basic(c as unknown as RawContext) as unknown as AudioContext;
  // 舊版微信建立後要先叫醒一次
  if (mini) awake(c);
  return hash.includes('audio=plain') ? plain(c) : c;
}
/** 瀏覽器在玩家動手之前不准出聲 */
export const mayPlay = (): boolean => {
  const u = typeof navigator === 'undefined' ? null : navigator.userActivation;
  return mini !== null || !u || u.hasBeenActive;
};
const quiet = (p: unknown): void => {
  (p as Promise<void> | undefined)?.catch?.(() => {});
};
export const asleep = (c: BaseAudioContext): void => quiet((c as AudioContext).suspend?.());
export const awake = (c: BaseAudioContext): void => {
  if (c.state !== 'running') quiet((c as AudioContext).resume?.());
};
/** iOS 17.5 以上的微信小遊戲，退到背景再回來要重建聲音環境（官方說明） */
export const mustRebuild = (): boolean => {
  const s = about().system ?? '';
  const v = /^iOS (\d+)\.(\d+)/i.exec(s);
  return v !== null && Number(v[1]) * 100 + Number(v[2]) >= 1705;
};

export function link(...nodes: AudioNode[]): void {
  for (let i = 1; i < nodes.length; i++) nodes[i - 1]!.connect(nodes[i]!);
}
/** 很多聲音同一瞬間響起時的保護：0.8 以下原樣通過，以上柔和收斂。沒有這種節點時改成整體小聲一點 */
export function limiter(ctx: BaseAudioContext): AudioNode {
  if (!ctx.createWaveShaper) {
    const g = ctx.createGain();
    g.gain.value = 0.8;
    return g;
  }
  const s = ctx.createWaveShaper();
  s.curve = Float32Array.from({ length: 2001 }, (_, i) => {
    const x = i / 1000 - 1;
    const a = Math.abs(x);
    return a <= 0.8 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18));
  });
  return s;
}
export function curb(ctx: BaseAudioContext): AudioNode {
  if (!ctx.createDynamicsCompressor) return ctx.createGain();
  const c = ctx.createDynamicsCompressor();
  c.threshold.value = -12;
  c.ratio.value = 6;
  c.attack.value = 0.003;
  c.release.value = 0.1;
  return c;
}
/** 暫停時把音樂悶住。沒有濾波就只會變小聲 */
export class Muffler {
  readonly node: AudioNode;
  private filter: BiquadFilterNode | null = null;
  constructor(ctx: BaseAudioContext) {
    if (ctx.createBiquadFilter) {
      const f = (this.filter = ctx.createBiquadFilter());
      f.type = 'lowpass';
      f.frequency.value = 16000;
      f.Q.value = 0.3;
      this.node = f;
    } else this.node = ctx.createGain();
  }
  set(on: boolean, now: number): void {
    this.filter?.frequency.setTargetAtTime(on ? 700 : 16000, now, 0.09);
  }
}

// ---------- 震動 ----------

const web = typeof navigator === 'undefined' ? null : navigator;
export const canBuzz = (): boolean => (mini ? !!mini.vibrateShort : typeof web?.vibrate === 'function' && web.maxTouchPoints > 0);
/** 網頁可以指定長短；小遊戲只有輕、中、重和長震，選最接近的 */
export function vibrate(pattern: number[]): void {
  if (!mini) {
    web!.vibrate(pattern.length ? pattern : 0);
    return;
  }
  const max = Math.max(0, ...pattern);
  if (!max) return;
  const fail = () => {};
  try {
    if (max >= 90 && mini.vibrateLong) mini.vibrateLong({ fail });
    else mini.vibrateShort!({ type: max >= 40 ? 'heavy' : max >= 20 ? 'medium' : 'light', fail });
  } catch {
    // 不能震就算了
  }
}
