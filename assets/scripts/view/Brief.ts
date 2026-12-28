import { Node, UITransform } from 'cc';
import { goalOf, hintOf, nameOf, starOf, t } from '../lang/index';
import type { CampaignProgress } from '../sim/campaign';
import type { Level } from '../sim/levels';
import { Button, C, enter, ghost, group, panel, picture, primary, stretch, Words } from './kit';
import { Night } from './Sky';
import type { Stage } from './stage';

/** 關卡開始前的說明。三種版面的位置照 style.css 的 #brief */
export class Brief {
  readonly root: Node;
  private night: Night;

  constructor(parent: Node, s: Stage, l: Level, p: CampaignProgress, tap: { go(): void; back(): void; none(): void }) {
    this.root = group('brief', parent);
    const { w, h, narrow, flat } = s;
    const { page } = s.room;
    this.night = new Night(this.root);
    this.night.resize(w, h);
    const low = flat && h <= 350;
    const body = group('body', this.root);
    const tall = h > w;
    const had = p[l.id]?.stars;
    const say = t().brief;

    const kicker = new Words(say.kicker(l.no, t().level.kind[l.kind]), flat ? 16 : 17, body, { tint: C.dim });
    const title = new Words(nameOf(l), narrow ? 38 : flat ? (w <= 700 ? 23 : 28) : 44, body, { tint: C.pop, line: flat ? 4 : 5 });
    const goalSize = narrow ? Math.min(19, w * 0.049) : flat ? 18 : 22;
    const tag = group('tag', body);
    stretch(panel('tag', tag, 15), 56, 36);
    const tagText = new Words(say.goal, 16, tag);
    tagText.at(-tagText.w / 2, -tagText.h / 2 - 1);
    const goal = new Words(goalOf(l), goalSize, body);
    const rightW = narrow ? w - 40 - 138 : 400;
    const hintSize = narrow ? Math.min(17, w * 0.042) : flat ? 16 : 17;
    const hint = new Words(hintOf(l), hintSize, body, { max: rightW, lh: 1.4, left: true });
    const notes = [l.heavy ? '' : say.noHeavy, l.upgrades ? say.canUpgrade : ''].filter(Boolean).join('　');
    const note = new Words(notes, flat ? 15 : 16, body, { tint: C.pop });

    // 三顆星的條件
    const [first, pitch, star, fs, boxH] = narrow ? [13, 34, 27, 16, 127] : flat ? [11, 26, 22, 16, 100] : [15, 34, 27, 17, 129];
    const stars = group('stars', body);
    const starBox = (width: number) => {
      const back = panel('card', stars, 23);
      stretch(back, width, boxH);
      back.setPosition(width / 2, -boxH / 2);
      l.stars.forEach((c, i) => {
        const y = first + pitch * i + star / 2;
        const x = narrow ? 15 : 20;
        const n = picture(had?.[i] ? 'star-on' : 'star-off', stars);
        n.setPosition(x + star / 2, -y);
        n.setScale(star / 27, star / 27, 1);
        // 窄的手機放不下就把字縮小一點
        const room = width - x - star - 9 - 16;
        const line = starOf(c, 'comet');
        const need = new Words(line, fs, stars);
        const fit = need.w <= room ? need : (need.node.destroy(), new Words(line, (fs * room) / need.w, stars));
        fit.at(x + star + 9, y - fit.h / 2);
        enter(n, 0.22 + i * 0.07, { k: 0.2, t: 0.3 });
      });
    };
    const map = picture(`${l.no === 1 ? 'map' : 'map2'}-${tall ? 'tall' : 'wide'}`, body);
    const mapAt = (x: number, y: number, mw: number, mh: number) => {
      const size = map.getComponent(UITransform)!;
      const k = Math.min(mw / size.width, mh / size.height);
      map.setPosition(x + mw / 2, -(y + mh / 2));
      map.setScale(k, k, 1);
      enter(map, 0.08, { k: 0.86, t: 0.34 });
    };
    const how = new Words(say.how, flat ? 15 : 16, body);
    /** 四艘船；只有彗星能選，其他是剪影 */
    const ships = (cx: number, y: number, pw: number, ph: number, gap: number, hull: number, hullY: number, textY: number) => {
      const x0 = cx - (pw * 4 + gap * 3) / 2;
      [say.comet, say.unknown, say.unknown, say.unknown].forEach((name, i) => {
        const b = new Button(i ? `locked${i}` : 'comet', body, i ? 'pick-off' : 'pick-on', pw, ph, i ? tap.none : () => {});
        const n = picture(i ? `hull-x${i as 1 | 2 | 3}` : 'hull', b.face);
        n.setScale(hull, hull, 1);
        n.setPosition(0, ph / 2 - hullY);
        const label = new Words(name, flat ? 15 : 16, b.face, { tint: i ? C.dim : C.ink });
        label.at(-label.w / 2, textY - ph / 2 - label.h / 2);
        b.at(x0 + i * (pw + gap), y);
      });
      how.at(cx - how.w / 2, y + ph + (flat ? 4 : 8));
    };
    const go = primary('go', say.go, body, tap.go, flat ? 61 : 70, 220);
    const back = ghost('back', say.back, body, tap.back, flat ? 18 : 24, flat ? 9 : 12, flat ? 44 : 0);

    let total: number;
    if (narrow) {
      const wide = w - 40;
      const mh = Math.min(236, (122 * 1068) / 588);
      kicker.at(0, 0);
      title.at(0, 25 + 22.8 - title.h / 2);
      let y = 80.6;
      tag.setPosition(28, -(y + 18));
      goal.at(64, y + 17 - goal.h / 2);
      y += 46;
      const extra = Math.max(0, (mh - hint.h - 24 - boxH - 20) / 3);
      const rows = Math.max(mh, hint.h + 24 + boxH + 20);
      mapAt(0, y + (rows - mh) / 2, 122, mh);
      hint.at(138, y + extra);
      note.at(138, y + hint.h + extra + 10);
      stars.setPosition(138, -(y + rows - boxH));
      starBox(wide - 138);
      y += rows + 10;
      ships(wide / 2, y, (wide - 24) / 4, 91, 8, 46 / 56, 31, 66);
      y += 91 + 8 + 22.4 + 14;
      go.at((wide - 220) / 2, y);
      back.at((wide - back.w) / 2, y + 74);
      total = y + 74 + back.h;
      // 矮的手機放不下時先往上移（左上角的關卡名不會碰到右邊的膠囊），還是不夠才整組縮小
      const floor = h - page.bottom - 2;
      const k = Math.min(1, (floor - s.room.top - 4) / total);
      const y0 = page.top + (h - page.top - page.bottom - total) / 2;
      body.setScale(k, k, 1);
      body.setPosition(20 + (wide * (1 - k)) / 2, -Math.max(s.room.top + 4, Math.min(y0, floor - total * k)));
    } else if (flat) {
      const wide = w - page.left - page.right - 90;
      const col = (wide - 22) / 2;
      const mh = low ? 146 : 176;
      const x = col + 22;
      kicker.at(x, 20 - kicker.h / 2);
      title.at(x + kicker.w + 10, 16 - title.h / 2);
      tag.setPosition(x + 28, -80);
      goal.at(x + 66, 79 - goal.h / 2);
      hint.at(x, 103);
      note.at(x, 132);
      mapAt(0, 0, col, mh);
      const y = mh + 6;
      const pw = Math.min(78, (col - 21) / 4);
      ships(col / 2, y, pw, 73, 7, Math.min(38 / 56, (pw - 24) / 66), 23, 52);
      stars.setPosition(x, -Math.max(y, 158));
      starBox(col);
      const gy = y + (low ? 104 : 108);
      const gx = (wide - 220 - 12 - back.w) / 2;
      go.at(gx, gy);
      back.at(gx + 232, gy + (61 - back.h) / 2);
      total = gy + 61;
      body.setPosition(page.left + 20, -(page.top + (h - page.top - page.bottom - total) / 2));
    } else {
      const wide = Math.min(900, w - 40);
      const a = ((wide - 30) * 1.15) / 2.15;
      const x = a + 30;
      kicker.at(x, 0);
      title.at(x, 25 + 26.4 - title.h / 2);
      tag.setPosition(x + 28, -109);
      goal.at(x + 66, 106 - goal.h / 2);
      hint.at(x, 133);
      note.at(x, 163);
      stars.setPosition(x, -200);
      starBox(wide - x);
      const mh = (a * 588) / 1068;
      mapAt(0, (329 - mh) / 2, a, mh);
      ships(wide / 2, 341, 104, 97, 10, 52 / 56, 34, 72);
      const gx = (wide - 220 - 12 - back.w) / 2;
      go.at(gx, 482);
      back.at(gx + 232, 482 + 10.5);
      total = 552;
      body.setPosition((w - wide) / 2, -(page.top + (h - page.top - page.bottom - total) / 2));
    }
    enter(go.node, 0.24, { dy: 30, k: 0.8 });
  }

  update(time: number): void {
    this.night.draw(time);
  }
}
