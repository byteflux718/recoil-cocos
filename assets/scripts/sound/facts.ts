import { VERSION } from '../version';
import { Basic, canPlan, type RawContext } from './basic';
import { about, host } from './platform';
import { attempt, troubles } from './report';
import type { Sound } from './sound';
import { Tape } from './tape';

/**
 * 聲音檢查畫面要列的事實：哪個平台、什麼版本、聲音走哪條路、哪些功能沒有、出過什麼錯。
 * 只讀狀態，只給畫面顯示，不存檔也不傳出去。用英文代號，因為是給寫程式的人看的。
 */
interface Inside { ctx: (BaseAudioContext & Partial<RawContext>) | null; cfg: { music: boolean; sfx: boolean }; song: string | null; played: number; live: unknown[]; music: unknown }
interface TapeInside { route: string; heard: boolean; tries: number; failed: { file: number; buffer: number }; inner: { paused?: boolean; currentTime?: number; duration?: number } | null }
const yes = (v: unknown): string => (v ? 'yes' : 'NO');
const num = (v: unknown): string => (typeof v === 'number' ? v.toFixed(1) : String(v));

export function facts(sound: Sound, screen: string): string[] {
  const s = sound as unknown as Inside;
  const a = about();
  const { ctx } = s;
  const raw = (ctx instanceof Basic ? ctx.raw : ctx) as Record<string, unknown> | null;
  const has = (k: string): string => yes(typeof raw?.[k] === 'function');
  const out = [
    `v${VERSION} ${host} ${a.appName ?? ''} ${a.version ?? ''}`, `SDK ${a.SDKVersion ?? '-'} | ${a.system ?? ''} | ${a.model ?? ''}`, `${screen} | ${a.language ?? (typeof navigator === 'undefined' ? '-' : navigator.language)}`,
    `switch: music=${s.cfg.music ? 'on' : 'off'} sfx=${s.cfg.sfx ? 'on' : 'off'} song=${s.song ?? '-'}`,
    `ctx: ${ctx ? (ctx instanceof Basic ? 'basic' : 'full') : 'NONE'} state=${String(raw?.state ?? '-')} clock=${num(raw?.currentTime)} rate=${String(raw?.sampleRate ?? '-')}`,
  ];
  if (raw) {
    const plan = attempt('probe', () => canPlan(raw as unknown as Parameters<typeof canPlan>[0]));
    const speed = attempt('probe', () => 'playbackRate' in (raw as unknown as RawContext).createBufferSource());
    out.push(`has: plan=${yes(plan)} speed=${yes(speed)} decode=${has('decodeAudioData')} suspend=${has('suspend')}`, `has: filter=${has('createBiquadFilter')} comp=${has('createDynamicsCompressor')} shaper=${has('createWaveShaper')} pan=${has('createStereoPanner')}`);
  }
  out.push(`sfx: played=${s.played} live=${s.live.length}`);
  if (s.music instanceof Tape) {
    const m = s.music as unknown as TapeInside;
    out.push(`music: ${m.route} heard=${yes(m.heard)} tries=${m.tries} fail=${m.failed.file}/${m.failed.buffer}`);
    if (m.inner) out.push(`player: paused=${String(m.inner.paused)} t=${num(m.inner.currentTime)}/${num(m.inner.duration)}`);
  } else out.push(`music: ${s.music ? 'live synth' : 'NONE'}`);
  return out.concat(troubles().map((e) => `! ${e}`));
}
