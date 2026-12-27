/**
 * 把音效算成波形。內容和瀏覽器的振盪器、濾波器算出來的相同，但不需要平台提供那些節點，
 * 所以網頁、微信、抖音聽到的是同一份。
 */
export interface ToneShape { type?: OscillatorType; from: number; to?: number; dur: number; gain: number }
export interface NoiseShape { dur: number; gain: number; from: number; to?: number; q?: number; type?: BiquadFilterType }

const TAIL = 0.02;
/** 方波和鋸齒波的轉角磨圓，才不會有刺耳的雜音 */
function blep(p: number, d: number): number {
  if (p < d) return (p / d) * (2 - p / d) - 1;
  if (p > 1 - d) return ((p - 1) / d) * ((p - 1) / d + 2) + 1;
  return 0;
}
/** p 是第幾分之幾圈，d 是每個取樣走多少。方波和鋸齒波縮小一點，和瀏覽器的音量一樣 */
const SOFT = 0.848;
function wave(type: OscillatorType, p: number, d: number): number {
  if (type === 'sine') return Math.sin(p * 2 * Math.PI);
  if (type === 'triangle') return p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
  if (type === 'sawtooth') {
    const q = (p + 0.5) % 1;
    return SOFT * (2 * q - 1 - blep(q, d));
  }
  return SOFT * ((p < 0.5 ? 1 : -1) + blep(p, d) - blep((p + 0.5) % 1, d));
}

const kept = new Map<string, Float32Array>();
export function toneWave({ type = 'square', from, to = from, dur, gain }: ToneShape, rate: number): Float32Array {
  // 音高有一點隨機的聲音不留；其他的同樣參數只算一次
  const key = from % 1 === 0 || dur > 0.08 ? `${type}/${from}/${to}/${dur}/${gain}/${rate}` : '';
  const old = kept.get(key);
  if (old) return old;
  const out = new Float32Array(Math.ceil((dur + TAIL) * rate));
  const end = Math.max(20, to);
  const ratio = (end / from) ** (1 / (dur * rate));
  const up = 0.003 * rate;
  const fall = (0.0008 / gain) ** (1 / (dur * rate - up));
  const n = dur * rate;
  let f = from / rate;
  let p = 0;
  let g = gain;
  for (let i = 0; i < out.length; i++) {
    const v = i < up ? (gain * i) / up : g;
    out[i] = wave(type, p, f) * v;
    p += f;
    if (p >= 1) p -= 1;
    if (i < n) f *= ratio;
    if (i >= up && i < n) g *= fall;
  }
  if (key) {
    if (kept.size > 120) kept.clear();
    kept.set(key, out);
  }
  return out;
}

/** 雜訊經過一個會移動的濾波器；hiss 是一秒的雜訊，at 是從哪一秒開始 */
export function noiseWave({ dur, gain, from, to = from, q = 0.8, type = 'bandpass' }: NoiseShape, rate: number, hiss: Float32Array, at: number): Float32Array {
  const out = new Float32Array(Math.ceil((dur + TAIL) * rate));
  const n = dur * rate;
  const ratio = (Math.max(30, to) / from) ** (1 / n);
  const fall = (0.0008 / gain) ** (1 / n);
  const start = Math.round(at * rate);
  const low = type === 'lowpass';
  let f = from;
  let g = gain;
  let b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < out.length; i++) {
    if (i % 16 === 0) {
      const w = (2 * Math.PI * Math.min(f, rate * 0.49)) / rate;
      const c = Math.cos(w);
      // 低通的 q 是分貝，帶通的是倍數；瀏覽器就是這樣定的
      const al = Math.sin(w) / (2 * (low ? 10 ** (q / 20) : q));
      const a0 = 1 + al;
      b0 = (low ? (1 - c) / 2 : al) / a0;
      b1 = low ? (1 - c) / a0 : 0;
      b2 = low ? b0 : -b0;
      a1 = (-2 * c) / a0;
      a2 = (1 - al) / a0;
    }
    // 放完就沒有了，和播放一段錄音相同
    const x = hiss[start + i] ?? 0;
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[i] = y * g;
    if (i < n) {
      f *= ratio;
      g *= fall;
    }
  }
  return out;
}
