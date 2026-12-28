import { attempt, report } from './report';

/**
 * 給功能很少的平台（抖音）用的聲音環境。官方文件上，抖音的音量只能直接改數值（gain.value），
 * 沒有「某個時間變成多少」的排程方法；直接呼叫會出錯，音樂和大部分音效就會跟著不見。
 * 這裡把排程記下來、時間到了自己改。對外的樣子和瀏覽器的 AudioContext 相同，其他程式不用知道差別。
 * 就算平台的音量完全不理會，播放、停止還是由我們控制。
 */
interface RawNode { connect(n: unknown): unknown; disconnect?(): void }
interface RawGain extends RawNode { gain: { value: number } }
interface RawSource extends RawNode {
  buffer: unknown; loop?: boolean; playbackRate?: { value: number }; onended?: (() => void) | null;
  start(when?: number): void; stop(when?: number): void;
}
export interface RawContext {
  currentTime?: number; sampleRate?: number; state?: string; destination: unknown;
  createGain(): RawGain; createBufferSource(): RawSource;
  createBuffer(channels: number, length: number, rate: number): AudioBuffer;
  decodeAudioData?(data: ArrayBuffer, done: (b: AudioBuffer) => void, fail: (e: unknown) => void): unknown;
  suspend?(): unknown; resume?(): unknown;
}
const wall = (): number => Date.now() / 1000;

/** 一個會照時間改的數值 */
class Param {
  private plan: { at: number; v: number }[] = [];
  private v = 1;
  private raw: { value: number };
  private ctx: Basic;
  constructor(raw: { value: number }, ctx: Basic) {
    this.raw = raw;
    this.ctx = ctx;
  }
  get value(): number {
    return this.v;
  }
  set value(v: number) {
    this.v = v;
    attempt('gain.value', () => (this.raw.value = v));
  }
  setValueAtTime(v: number, at: number): void {
    if (at <= this.ctx.currentTime) this.value = v;
    else {
      this.plan.push({ at, v });
      this.ctx.watch(this);
    }
  }
  /** 漸變一律當成「時間到就變」。差別很短，聽起來只是少了一點柔和 */
  linearRampToValueAtTime(v: number, at: number): void {
    this.setValueAtTime(v, at);
  }
  setTargetAtTime(v: number, at: number): void {
    this.setValueAtTime(v, at);
  }
  cancelScheduledValues(): void {
    this.plan.length = 0;
  }
  /** 回傳還有沒有沒做完的 */
  tick(now: number): boolean {
    while (this.plan.length && this.plan[0]!.at <= now) this.value = this.plan.shift()!.v;
    return this.plan.length > 0;
  }
}

/** 平台的節點包一層：接線時換回平台自己的 */
class Wrap<R extends RawNode> {
  readonly raw: R;
  constructor(raw: R) {
    this.raw = raw;
  }
  connect<T>(to: T): T {
    this.raw.connect((to as { raw?: unknown }).raw ?? to);
    return to;
  }
  disconnect(): void {
    this.raw.disconnect?.();
  }
}
class Gain extends Wrap<RawGain> {
  readonly gain: Param;
  constructor(raw: RawGain, ctx: Basic) {
    super(raw);
    this.gain = new Param(raw.gain, ctx);
  }
}
class Source extends Wrap<RawSource> {
  onended: (() => void) | null = null;
  private stopped = false;
  private ctx: Basic;
  constructor(raw: RawSource, ctx: Basic) {
    super(raw);
    this.ctx = ctx;
  }
  set buffer(b: unknown) {
    this.raw.buffer = b;
  }
  set loop(v: boolean) {
    if (v) this.raw.loop = true;
  }
  /** 舊的抖音版本沒有變調，給一個沒有作用的，才不會出錯 */
  get playbackRate(): { value: number } {
    return this.raw.playbackRate ?? { value: 1 };
  }
  start(when = 0): void {
    const wait = when - this.ctx.currentTime;
    attempt('onended', () => (this.raw.onended = () => this.onended?.()));
    // 現在就播的不給時間：有的平台只認得這種
    if (wait > 0.004) this.raw.start(this.ctx.clock + wait);
    else this.raw.start();
  }
  /** 只支援馬上停。安排好的停止時間由平台的時鐘決定，不一定可靠 */
  stop(when = 0): void {
    const wait = when - this.ctx.currentTime;
    if (wait > 0.004) this.ctx.later(wait, () => this.stop());
    else if (!this.stopped) {
      this.stopped = true;
      this.raw.stop();
    }
  }
}

export class Basic {
  private born = wall();
  private halted = false;
  private woken = 0;
  private params = new Set<Param>();
  private todo: { at: number; f: () => void }[] = [];
  readonly raw: RawContext;
  constructor(raw: RawContext) {
    this.raw = raw;
  }
  /** 自己的時鐘：有的平台在解鎖之前，聲音環境的時間不會走 */
  get currentTime(): number {
    return wall() - this.born;
  }
  /** 平台的時鐘 */
  get clock(): number {
    const t = this.raw.currentTime;
    return typeof t === 'number' && t >= 0 ? t : 0;
  }
  get sampleRate(): number {
    const r = this.raw.sampleRate;
    return typeof r === 'number' && r >= 8000 ? r : 44100;
  }
  get destination(): unknown {
    return this.raw.destination;
  }
  get state(): string {
    if (this.halted) return 'suspended';
    // 沒有回報狀態的平台，前幾次互動都叫一次
    return this.raw.state ?? (this.woken < 3 ? 'unknown' : 'running');
  }
  createGain(): Gain {
    return new Gain(this.raw.createGain(), this);
  }
  createBufferSource(): Source {
    return new Source(this.raw.createBufferSource(), this);
  }
  createBuffer(channels: number, length: number, rate: number): AudioBuffer {
    return this.raw.createBuffer(channels, length, rate);
  }
  suspend(): unknown {
    this.halted = true;
    return this.raw.suspend?.();
  }
  resume(): unknown {
    this.halted = false;
    this.woken++;
    return this.raw.resume?.();
  }
  watch(p: Param): void {
    this.params.add(p);
  }
  later(wait: number, f: () => void): void {
    this.todo.push({ at: this.currentTime + wait, f });
  }
  /** 每個畫面呼叫一次，做時間到了的事 */
  tick(): void {
    const now = this.currentTime;
    for (const p of Array.from(this.params)) if (!p.tick(now)) this.params.delete(p);
    const due = this.todo.filter((t) => t.at <= now);
    if (!due.length) return;
    this.todo = this.todo.filter((t) => t.at > now);
    for (const t of due) attempt('later', t.f);
  }
  /** 解開一個聲音檔。有的平台用回呼，有的回傳 Promise */
  decode(data: ArrayBuffer): Promise<AudioBuffer> {
    return new Promise((done, fail) => {
      if (!this.raw.decodeAudioData) throw new Error('no decodeAudioData');
      const p = this.raw.decodeAudioData(data, done, fail) as Promise<AudioBuffer> | undefined;
      if (typeof p?.then === 'function') p.then(done, fail);
    });
  }
}
/** 音量能不能排程。不能的話就要包一層 */
export const canPlan = (c: { createGain(): { gain: unknown } }): boolean => {
  try {
    const p = c.createGain().gain as Record<string, unknown>;
    return ['setValueAtTime', 'linearRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues'].every((k) => typeof p[k] === 'function');
  } catch (e) {
    report('createGain', e);
    return false;
  }
};
