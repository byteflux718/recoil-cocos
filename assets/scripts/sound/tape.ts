import type { Basic } from './basic';
import { attempt, report } from './report';
import type { SongId } from './score';

/**
 * 播錄好的音樂檔。抖音不能照樂譜即時演奏（見 basic.ts），所以改播一段接得起來的循環。
 * 有兩條路，第一條不行就自動換第二條：
 *   file    平台的一般播放介面（tt.createInnerAudioContext）
 *   buffer  把同一個檔案解開，和音效走同一條路。音效聽得到，這條就聽得到
 * 循環不靠平台：播完了自己再播一次。關掉時直接停止並收掉播放器，不靠調音量。
 */
interface Inner {
  src: string; loop: boolean; volume: number; obeyMuteSwitch?: boolean; readonly paused?: boolean; readonly currentTime?: number;
  play(): void; stop(): void; seek?(t: number): void; destroy?(): void;
  onPlay?(f: () => void): void; onEnded?(f: () => void): void; onError?(f: (e: unknown) => void): void; onCanplay?(f: () => void): void; onTimeUpdate?(f: () => void): void;
}
interface Files { readFile(o: { filePath: string; success(r: { data: ArrayBuffer }): void; fail(e: unknown): void }): void }
export interface TapeHost { createInnerAudioContext?(): Inner; getFileSystemManager?(): Files }
type Route = 'file' | 'buffer';
interface Loop { source: AudioBufferSourceNode; end: number }

const pathOf = (id: SongId): string => `audio/${id}.mp3`;
/** 叫了沒播，隔多久再叫一次（秒）；叫幾次還是沒動靜就換一條路 */
const RETRY = 1.2;
const TRIES = 3;

export class Tape {
  want: SongId | null = null;
  route: Route = 'file';
  /** 這一首真的開始播了 */
  private going = false;
  /** 已經確定走得通的路：換歌、回到遊戲時直接用，不必從頭試 */
  private proven: Route | null = null;
  private ctx: Basic | null = null;
  private out: AudioNode | null = null;
  private inner: Inner | null = null;
  private away = false;
  private quiet = false;
  private lost = 0;
  /** 上次檢查的時間：遊戲時間在慢的手機上會變慢，所以自己看錶 */
  private then = 0;
  private tries = 0;
  private pokes = 0;
  /** 兩條路各失敗過幾次 */
  private failed: Record<Route, number> = { file: 0, buffer: 0 };
  private bank = new Map<SongId, AudioBuffer>();
  private loading = false;
  private loops: Loop[] = [];

  private host: TapeHost;

  constructor(host: TapeHost) {
    this.host = host;
    if (!host.createInnerAudioContext) this.route = 'buffer';
  }
  /** 音效的環境建好了，第二條路才走得通 */
  plug(ctx: Basic, out: AudioNode): void {
    this.ctx = ctx;
    this.out = out;
    if (this.route === 'buffer' && this.active) this.start();
  }
  get heard(): boolean {
    return this.going;
  }
  private set heard(on: boolean) {
    this.going = on;
    if (on) this.proven = this.route;
  }
  private get active(): boolean {
    return this.want !== null && !this.away;
  }

  play(id: SongId | null): void {
    if (id === this.want) return;
    this.want = id;
    this.tries = 0;
    if (this.active) this.start();
    else this.halt();
  }
  /**
   * 玩家碰了畫面：還沒出聲的話從頭再試，很多平台這時才准播。
   * 只試幾次：有的平台播了也不回報，一直重來反而會聽到音樂一直從頭開始
   */
  poke(): void {
    if (!this.active || this.heard || this.pokes >= 6) return;
    this.pokes++;
    this.tries = 0;
    this.failed = { file: 0, buffer: 0 };
    if (!this.proven && this.host.createInnerAudioContext) this.route = 'file';
    this.start();
  }
  suspend(): void {
    this.away = true;
    this.halt();
  }
  resume(): void {
    if (!this.away) return;
    this.away = false;
    if (this.active) this.start();
  }
  muffle(on: boolean): void {
    this.quiet = on;
    this.setLoud();
  }
  /** 診斷畫面用：換另一條路聽聽看 */
  other(): void {
    this.route = this.route === 'file' ? 'buffer' : 'file';
    this.tries = 0;
    this.failed = { file: 0, buffer: 0 };
    if (this.active) this.start();
  }
  // 音樂檔不分樂器，以下兩樣做不到
  setVolume(): void { /* 音量在錄的時候就定好了 */ }
  setTension(): void { /* 緊張程度固定 */ }
  duck(): void { /* 音量改得太頻繁，有的手機會斷斷續續 */ }

  /** 停下來，什麼都不留 */
  private halt(): void {
    this.heard = false;
    this.lost = 0;
    const old = this.inner;
    this.inner = null;
    if (old) {
      attempt('inner.stop', () => old.stop());
      attempt('inner.destroy', () => old.destroy?.());
    }
    for (const l of this.loops) attempt('music.stop', () => l.source.stop());
    this.loops = [];
  }
  private start(): void {
    this.halt();
    this.tries++;
    if (this.route === 'file') this.startFile(this.want!);
    else this.startBuffer(this.want!);
  }
  private giveUp(why: unknown): void {
    report(`music.${this.route}`, why);
    this.proven = null;
    this.failed[this.route]++;
    const next: Route = this.route === 'file' ? 'buffer' : 'file';
    // 兩條路輪流試，都不行就停在原地，等玩家下次碰畫面
    if (this.failed[next] < 2) {
      this.halt();
      this.route = next;
      this.tries = 0;
      if (this.active) this.start();
    }
  }

  // ---------- 一般播放介面 ----------

  private startFile(id: SongId): void {
    let a: Inner;
    try {
      a = this.host.createInnerAudioContext!();
    } catch (e) {
      this.giveUp(e);
      return;
    }
    this.inner = a;
    /** 舊的播放器收掉之後可能還會回報，不理它；要是它還在響就再停一次 */
    const mine = (f: () => void) => () => {
      if (this.inner === a) f();
    };
    const go = () => attempt('inner.play', () => a.play());
    attempt('inner.on', () => {
      a.onPlay?.(() => {
        if (this.inner === a) this.heard = true;
        else attempt('inner.stop', () => a.stop());
      });
      a.onTimeUpdate?.(mine(() => (this.heard = true)));
      a.onCanplay?.(mine(() => !this.heard && go()));
      // 平台有循環就不會播完；沒有的話自己接
      a.onEnded?.(mine(() => {
        attempt('inner.seek', () => a.seek?.(0));
        go();
      }));
      a.onError?.((e) => {
        if (this.inner === a) this.giveUp(e);
      });
    });
    // 每一項分開設：有的版本某一項是唯讀的
    attempt('inner.loop', () => (a.loop = true));
    // 音效不理會手機的靜音鍵，音樂也要一樣，才不會只有一半的聲音
    attempt('inner.mute', () => (a.obeyMuteSwitch = false));
    attempt('inner.src', () => (a.src = pathOf(id)));
    this.setLoud();
    go();
  }
  private setLoud(): void {
    const a = this.inner;
    if (a) attempt('inner.volume', () => (a.volume = this.quiet ? 0.5 : 1));
  }

  // ---------- 和音效同一條路 ----------

  private startBuffer(id: SongId): void {
    const { ctx } = this;
    if (!ctx) return;
    const b = this.bank.get(id);
    if (b) return this.lay(b, ctx.clock + 0.05);
    if (this.loading) return;
    this.loading = true;
    const fs = attempt('files', () => this.host.getFileSystemManager!());
    new Promise<ArrayBuffer>((done, fail) => {
      if (!fs) throw new Error('no file system');
      fs.readFile({ filePath: pathOf(id), success: (r) => done(r.data), fail });
    }).then((d) => ctx.decode(d)).then((buffer) => {
      this.loading = false;
      this.bank.set(id, buffer);
      if (this.route === 'buffer' && this.active) this.start();
    }, (e) => {
      this.loading = false;
      if (this.route === 'buffer') this.giveUp(e);
    });
  }
  /** 從平台時間 at 開始放一輪 */
  private lay(b: AudioBuffer, at: number): void {
    const { ctx, out } = this;
    if (!ctx || !out) return;
    try {
      const s = ctx.createBufferSource() as unknown as AudioBufferSourceNode;
      s.buffer = b;
      s.connect(out);
      const l: Loop = { source: s, end: at + b.duration };
      // 平台的時鐘不可靠時，靠「播完了」的通知接下一輪
      s.onended = () => {
        this.loops = this.loops.filter((x) => x !== l);
        if (this.active && this.route === 'buffer' && !this.loops.length) this.lay(b, ctx.clock);
      };
      s.start(ctx.currentTime + at - ctx.clock);
      this.loops.push(l);
      this.heard = true;
    } catch (e) {
      this.giveUp(e);
    }
  }

  /** 每個畫面呼叫一次：接下一輪；沒在播就再叫一次 */
  tick(): void {
    const now = Date.now() / 1000;
    const dt = Math.min(0.5, Math.max(0, now - this.then));
    this.then = now;
    if (!this.active) return;
    if (this.route === 'buffer') {
      const last = this.loops[this.loops.length - 1];
      const b = this.bank.get(this.want!);
      if (last && b && this.ctx && last.end - this.ctx.clock < 0.3) {
        this.loops = this.loops.filter((l) => l.end > this.ctx!.clock - 0.2);
        this.lay(b, Math.max(last.end, this.ctx.clock));
      }
      return;
    }
    const a = this.inner;
    if (!a) return;
    if ((a.currentTime ?? 0) > 0) this.heard = true;
    this.lost = this.heard && a.paused !== true ? 0 : this.lost + dt;
    if (this.lost < RETRY) return;
    this.lost = 0;
    if (this.tries >= TRIES && !this.heard) this.giveUp('not started');
    else {
      this.tries++;
      attempt('inner.play', () => a.play());
    }
  }
}
