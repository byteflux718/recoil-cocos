import { Node } from 'cc';
import { LANGS, lang, t, type Lang } from '../lang/index';
import { VERSION } from '../version';
import { Button, C, column, enter, gap, ghost, group, type Item, primary, row, second, text, Words, wrap } from './kit';
import { Night } from './Sky';
import type { Stage } from './stage';

/** 整頁介面共用：底圖，內容放在正中間 */
function page(parent: Node, name: string, s: Stage): { root: Node; body: Node; night: Night; middle(all: Item): void } {
  const root = group(name, parent);
  const night = new Night(root);
  night.resize(s.w, s.h);
  const body = group('body', root);
  const { page: e } = s.room;
  return { root, body, night, middle: (all) => all.at(e.left + (s.w - e.left - e.right - all.w) / 2, e.top + Math.max(4, (s.h - e.top - e.bottom - all.h) / 2)) };
}

/** 設定：語言、音樂、音效。改了馬上生效並記住 */
export class Settings {
  readonly root: Node;
  private night: Night;
  private taps = 0;
  /** still：只是換了內容，不要再播一次進場動畫 */
  constructor(parent: Node, s: Stage, now: { music: boolean; sfx: boolean }, still: boolean, tap: { lang(l: Lang): void; flip(k: 'music' | 'sfx'): void; done(): void; check(): void }) {
    const { root, body, night, middle } = page(parent, 'settings', s);
    this.root = root;
    this.night = night;
    const say = t().settings;
    const { flat } = s;
    const low = flat && s.h <= 350;
    const [bw, bh, fs, wide] = [s.w <= 350 ? 82 : 92, low ? 42 : 48, 18, Math.min(340, s.w - 48)];
    const line = (name: string, list: Button[]): Item => {
      const label = new Words(name, 20, body);
      const keys = row(list, 8);
      return { w: wide, h: bh, at: (x, y) => {
        label.at(x, y + (bh - label.h) / 2);
        keys.at(x + wide - keys.w, y);
      } };
    };
    const langs = (Object.keys(LANGS) as Lang[]).map((l) => {
      const on = l === lang();
      const b = new Button(`lang-${l}`, body, on ? 'btn-gold' : 'pick-off', bw, bh, () => tap.lang(l));
      return b.put(new Words(LANGS[l].table.self, fs, b.face, on ? { tint: C.out, line: 0 } : {}), 2);
    });
    const flip = (k: 'music' | 'sfx'): Button => {
      const on = now[k];
      const b = new Button(`set-${k}`, body, on ? 'btn-gold' : 'pick-off', bw, bh, () => tap.flip(k));
      return b.put(new Words(on ? say.on : say.off, fs, b.face, on ? { tint: C.out, line: 0 } : { tint: C.dim }), 2);
    };
    const head = new Words(say.title, low ? 26 : flat ? 30 : 44, body, { tint: C.pop, line: flat ? 4 : 5 });
    head.node.angle = 2;
    const rows = [line(say.language, langs), line(say.music, [flip('music')]), line(say.sfx, [flip('sfx')])];
    const done = primary('done', say.done, body, tap.done, flat ? 56 : 70);
    // 連點五下版本號會打開聲音檢查，一般玩家不會發現
    const about = ghost('version', say.version(VERSION), body, () => {
      if (++this.taps >= 5) tap.check();
    }, 20, 6);
    const space = low ? 5 : flat ? 8 : 16;
    middle(column([head, gap(1, flat ? 0 : 6), ...rows, gap(1, flat ? 0 : 6), done, about], space));
    if (still) return;
    enter(head.node, 0, { k: 1.5, t: 0.26 });
    [...langs, done].forEach((b, i) => enter(b.node, 0.03 + i * 0.04, { dy: 18, k: 0.88, t: 0.26 }));
  }
  update(time: number): void {
    this.night.draw(time);
  }
}

/** 聲音檢查：把平台、聲音走哪條路、出過什麼錯列出來，讓人截圖回報。只顯示，不傳出去 */
export class Check {
  readonly root: Node;
  private night: Night;
  private list: Node;
  private s: Stage;
  private facts: () => string[];
  private shown = '';
  private wait = 0;
  constructor(parent: Node, s: Stage, facts: () => string[], tap: { beep(): void; swap(): void; close(): void }) {
    const { root, body, night } = page(parent, 'check', s);
    this.root = root;
    this.night = night;
    this.s = s;
    this.facts = facts;
    this.list = group('list', root);
    const say = t().check;
    const { page: e } = s.room;
    const [bw, bh] = [Math.min(150, (s.w - e.left - e.right - 40) / 3), 44];
    const head = new Words(say.title, s.flat ? 20 : 26, body, { tint: C.pop, line: 4 });
    const note = new Words(say.note, 14, body, { tint: C.dim });
    const x = e.left + 16;
    head.at(x, e.top + 6);
    if (s.flat) note.at(x + head.w + 16, e.top + 6 + (head.h - note.h) / 2);
    else note.at(x, e.top + 8 + head.h);
    this.top = e.top + 14 + head.h + (s.flat ? 0 : note.h);
    const keys = row([second('beep', say.beep, body, tap.beep, 16, bw, bh), second('swap', say.swap, body, tap.swap, 16, bw, bh), second('close', say.close, body, tap.close, 16, bw, bh)], 8);
    keys.at((s.w - keys.w) / 2, s.h - e.bottom - 10 - keys.h);
    this.update(0, 1);
  }
  private top = 0;
  update(time: number, dt: number): void {
    this.night.draw(time);
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.5;
    const lines = this.facts();
    if (!lines.some((l) => l.startsWith('!'))) lines.push(t().check.fine);
    const all = lines.join('\n');
    if (all === this.shown) return;
    this.shown = all;
    this.list.destroyAllChildren();
    this.list.removeAllChildren();
    const { s } = this;
    const { page: e } = s.room;
    // 橫向時分兩欄才放得下
    const cols = s.flat ? 2 : 1;
    const max = (s.w - e.left - e.right - 32 - (cols - 1) * 16) / cols;
    const size = s.narrow ? 12 : 13;
    const rows = lines.reduce<[string, string][]>((all, l) => all.concat(wrap(l, size, max).map((r): [string, string] => [r, l.startsWith('!') ? '#ffb39a' : C.ink])), []);
    const half = Math.ceil(rows.length / cols);
    rows.forEach(([r, tint], i) => {
      const n = text(r, size, this.list, { tint, line: 1.6, left: true, ax: 0 }).node;
      n.setPosition(e.left + 16 + Math.floor(i / half) * (max + 16), -(this.top + (i % half) * size * 1.6 + size));
    });
  }
}
