import { _decorator, Component, EventKeyboard, game, Game, Input, input, KeyCode, Label, Node, Rect, ResolutionPolicy, screen, sys, tween, UIOpacity, UITransform, view } from 'cc';
import { Controls } from './Controls';
import { Demo } from './fx/demo';
import { guess, LANGS, lang, setLang, t, titleOf, unlockOf, type Lang } from './lang/index';
import { loadPrefs, savePrefs } from './prefs';
import { LEVELS, levelStatus, levelUnlocked, nextLevel, recordResult, type CampaignProgress, type LevelResult } from './sim/campaign';
import { STEP } from './sim/config';
import { gainXp, xpNeed } from './sim/growth';
import type { Level } from './sim/levels';
import { clamp } from './sim/rules';
import type { World } from './sim/types';
import { choose } from './sim/waves';
import { createLevelWorld, step } from './sim/world';
import { facts } from './sound/facts';
import { Haptics } from './sound/haptics';
import { mini, mustRebuild } from './sound/platform';
import { guard } from './sound/report';
import { isMuted, newSettings, toggleMute } from './sound/settings';
import { Sound } from './sound/sound';
import { Tape } from './sound/tape';
import { tensionOf } from './sound/tension';
import { Brief } from './view/Brief';
import { roomOf, type Room } from './view/device';
import { Field } from './view/Field';
import { Home } from './view/Home';
import { Hud, Tools } from './view/Hud';
import { alpha, artReady, Button, group, loadArt, onArt, Pen, picture, setSharp } from './view/kit';
import { levelLayout, type LevelLayout } from './view/layout';
import { Loading } from './view/Loading';
import { LIGHT, Pause, Pick, Verdict } from './view/Panels';
import { Check, Settings } from './view/Settings';
import { Sky } from './view/Sky';
import { Clouds, stageOf, Toast, type Stage } from './view/stage';
import { currentLevel, WorldMap } from './view/WorldMap';

const { ccclass } = _decorator;
type Phase = 'loading' | 'title' | 'map' | 'brief' | 'playing' | 'picking' | 'paused' | 'dying' | 'verdict';
/** 卡片出現後多久才能選（秒）。滑鼠和觸控較久，因為玩家通常正按著開火 */
const ARM_KEY = 0.25;
const ARM_POINTER = 0.5;
const hash = typeof location === 'undefined' ? '' : location.hash ?? '';
const flag = (name: string): number | null => {
  const m = new RegExp(`${name}=(\\d+)`).exec(hash);
  return m ? Number(m[1]) : null;
};
const prefs = loadPrefs();
setLang(prefs.lang);
/** 載入畫面要用的圖最先讀 */
const art = (): Promise<void> => loadArt([...LANGS[prefs.lang].logo, 'hull']);
// 引擎準備好就開始讀圖，和 Cocos 的標誌同時進行，不用等它播完
game.onPostProjectInitDelegate.add(() => void art().catch(() => {}));

/** 唯一掛在場景上的元件：讀素材、主迴圈、換畫面。規則在 sim/，聲音在 sound/，畫面在 view/ */
@ccclass('Main')
export class Main extends Component {
  private phase: Phase = 'loading';
  private phaseT = 0;
  private world!: World;
  private level: Level = LEVELS[0]!;
  private demo: Demo | null = null;
  /** 進度只留在記憶體，關掉就沒有 */
  private progress: CampaignProgress = {};
  private games = flag('games') ?? 0;
  private result: { r: LevelResult; fresh: boolean[]; lit: number } | null = null;

  private controls!: Controls;
  private settings = { ...newSettings(), music: prefs.music, sfx: prefs.sfx };
  /** 聲音出錯只會記下來，不會讓遊戲或按鈕跟著停住 */
  private sound = guard(new Sound(this.settings), 'sound');
  private haptics = new Haptics(true);
  private before: { music: boolean; sfx: boolean } | null = null;

  private top!: Node;
  private sky!: Sky;
  private field!: Field;
  private hudLayer!: Node;
  private flash!: Node;
  private pages!: Node;
  private tools!: Tools;
  private toast!: Toast;
  private clouds!: Clouds;
  private stage!: Stage;
  private room!: Room;
  private at: LevelLayout | null = null;
  private place = { x: 0, y: 0, scale: 1, flip: false, w: 1, h: 1 };
  private home: Home | null = null;
  private map: WorldMap | null = null;
  private brief: Brief | null = null;
  private hud: Hud | null = null;
  private pause: Pause | null = null;
  private pick: Pick | null = null;
  private verdict: Verdict | null = null;
  private prefs: Settings | null = null;
  private check: Check | null = null;

  private acc = 0;
  private time = 0;
  private toneIn = 8;
  /** 自動測試用：每一步的輸入，格式和 main 的操作紀錄相同，可以拿去重播 */
  private log: number[][] | null = null;

  start(): void {
    if (artReady()) return this.build();
    const { w, h } = this.fit();
    const page = new Loading(this.node, w, h);
    onArt((k) => {
      page.pieces();
      page.set(k);
    });
    // 網路不穩時多試幾次
    const go = (left: number): Promise<void> => art().catch((e) => {
      if (!left) throw e;
      return new Promise<void>((next) => setTimeout(next, 800)).then(() => go(left - 1));
    });
    void go(5).then(() => {
      onArt(() => {});
      this.build();
      page.root.destroy();
    });
  }

  private build(): void {
    this.controls = new Controls();
    // iPad 會自稱是電腦，所以也看主要的指標是不是手指
    this.controls.touch = sys.isMobile || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
    this.top = group('top', this.node);
    this.sky = new Sky(this.top);
    this.sky.show('isles');
    this.field = new Field(this.top);
    this.hudLayer = group('hud-layer', this.top);
    this.flash = picture('white', this.top);
    this.flash.active = false;
    this.pages = group('pages', this.top);
    this.tools = new Tools(this.top, { mute: () => this.mute(), pause: () => this.pauseGame() });
    this.toast = new Toast(this.top);
    this.clouds = new Clouds(this.top);
    this.controls.blocked = (x, y) => this.phase !== 'playing' || this.tools.covers(x, y);
    this.controls.onHeavy = (x, y) => {
      const b = this.at?.heavy;
      return !!b && Math.hypot(x - b.x, y - b.y) <= b.size / 2 + 4;
    };
    this.measure();
    screen.on('window-resize', this.resize, this);
    screen.on('orientation-change', this.resize, this);
    input.on(Input.EventType.KEY_DOWN, this.key, this);
    input.on(Input.EventType.KEY_UP, (e: EventKeyboard) => e.keyCode === KeyCode.SPACE && this.controls.releaseHeavy('space'));
    // 瀏覽器只准在玩家動手之後出聲：在任何地方點一下就開始放音樂
    const wake = (): void => this.sound.unlock();
    input.on(Input.EventType.TOUCH_END, wake);
    input.on(Input.EventType.MOUSE_UP, wake);
    input.on(Input.EventType.KEY_UP, wake);
    if (!mini && typeof window !== 'undefined') {
      window.addEventListener?.('contextmenu', (e) => e.preventDefault());
      window.addEventListener?.('blur', () => this.pauseGame());
    }
    game.on(Game.EVENT_HIDE, () => {
      this.pauseGame();
      this.sound.suspend();
    });
    game.on(Game.EVENT_SHOW, () => (mustRebuild() ? this.sound.rebuild() : this.sound.resume()));
    // 來電等中斷結束後，微信要自己恢復聲音
    (mini as { onAudioInterruptionEnd?(f: () => void): void } | null)?.onAudioInterruptionEnd?.(() => this.sound.resume());
    this.hook();
    this.showTitle();
  }

  // ---------- 版面 ----------

  /** 畫面單位等於 CSS 像素，版面計算才能和網頁版共用 */
  private fit(): { w: number; h: number } {
    const dpr = screen.devicePixelRatio;
    const { width, height } = screen.windowSize;
    const w = width / dpr;
    const h = height / dpr;
    setSharp(dpr);
    view.setDesignResolutionSize(w, h, ResolutionPolicy.EXACT_FIT);
    return { w, h };
  }
  private measure(): void {
    const { w, h } = this.fit();
    this.room = roomOf(w, h);
    this.stage = stageOf(w, h, this.room, this.controls.touch);
    this.top.setPosition(-w / 2, h / 2);
    this.sky.resize(w, h);
    this.clouds.resize(this.stage);
    this.flash.setScale(w / 8, h / 8, 1);
    this.capsule();
  }
  /** 網頁測試用：畫出假的膠囊按鈕，看有沒有東西被蓋住 */
  private capsule(): void {
    this.top.getChildByName('capsule')?.destroy();
    const c = this.room.capsule;
    if (!c || mini) return;
    const pen = new Pen(this.top, 'capsule');
    pen.round(c.x, c.y, c.w, c.h, c.h / 2).fill('#000000', 0.35);
    pen.round(c.x, c.y, c.w, c.h, c.h / 2).stroke('#ffffff', 1, 0.5);
  }
  /** 場地放在畫面的哪裡：關卡照 level-layout，首頁的示範鋪滿整個畫面 */
  private layout(): void {
    const { w, h } = this.stage;
    if (this.demo || !this.at) {
      const scale = Math.min(Math.max(0.72, Math.sqrt((w * h) / 920000)), Math.min(w, h) / 380);
      this.place = { x: 0, y: 0, scale, flip: false, w: w / scale, h: h / scale };
    } else {
      const { field, scale, flip } = this.at;
      this.place = { x: field.x, y: field.y, scale, flip, w: this.level.w, h: this.level.h };
    }
    const p = this.place;
    this.field.place(p.x, p.y, p.scale, p.flip, p.w, p.h);
  }
  private resize(): void {
    this.measure();
    this.toast.clear();
    const [prefs, check] = [this.prefs !== null, this.check !== null];
    this.redraw();
    if (prefs) this.showPrefs(true);
    if (check) this.showCheck();
  }
  /** 照現在的畫面大小和語言，把目前這一頁重做一次 */
  private redraw(): void {
    const { phase } = this;
    if (phase === 'title') return this.showTitle();
    if (phase === 'map') return this.showMap(this.level, null);
    if (phase === 'brief') return this.showBrief(this.level);
    this.setHud();
    this.layout();
    this.field.fx.trail = [];
    if (phase === 'paused') this.showPause();
    if (phase === 'picking') this.showPick();
    if (phase === 'verdict') this.showVerdict(true);
    this.hud!.rest(phase === 'playing');
  }
  private setHud(): void {
    const { w, h } = this.stage;
    this.at = levelLayout(this.level, w, h, this.room.play, this.controls.touch);
    this.hud?.root.destroy();
    this.hud = new Hud(this.hudLayer, this.stage, this.at, this.level);
  }

  // ---------- 階段切換 ----------

  private setPhase(p: Phase): void {
    this.phase = p;
    this.phaseT = 0;
    const inGame = p === 'playing' || p === 'picking' || p === 'paused' || p === 'dying' || p === 'verdict';
    this.tools.place(this.stage, inGame ? this.at : null, p === 'playing', isMuted(this.settings));
    // 選卡時整個畫面都是卡片，按鈕退到後面
    alpha(this.tools.root, p === 'picking' ? 0.25 : 1);
    this.hudLayer.active = inGame;
    this.hud?.rest(p === 'playing');
    this.music();
  }
  /** 現在該放哪一首、要不要悶住。結算沿用同一首，馬上重來時音樂不會斷 */
  private music(): void {
    const { phase, sound } = this;
    const idle = phase === 'picking' || phase === 'paused' || (phase === 'verdict' && !this.result?.r.win);
    sound.muffle(idle);
    if (idle || phase === 'dying') return;
    sound.play(phase !== 'playing' ? 'title' : 'battle');
  }
  /** 收掉所有疊在上面的畫面 */
  private clear(): void {
    for (const p of [this.home, this.map, this.brief, this.pause, this.pick, this.verdict, this.prefs, this.check]) p?.root.destroy();
    this.home = this.map = this.brief = this.pause = this.pick = this.verdict = this.prefs = this.check = null;
    this.toast.clear();
  }
  /** 按鈕的動作：先做事，再出聲；back 是往回走的聲音 */
  private act(f: () => void, back = false): () => void {
    return () => {
      f();
      this.sound.unlock();
      if (back) this.sound.back();
      else this.sound.ui();
    };
  }
  private no = (): void => {
    this.toast.say(t().trial.none, this.stage);
    this.sound.unlock();
    this.sound.back();
  };

  private showTitle(): void {
    this.clear();
    const now = currentLevel(this.progress);
    this.at = null;
    this.hud?.root.destroy();
    this.hud = null;
    this.home = new Home(this.pages, this.stage, titleOf(now), { map: this.act(() => this.openMap()), none: this.no, settings: this.act(() => this.showPrefs()) });
    this.demo = null;
    this.layout();
    const { x, y, scale, w, h } = this.place;
    const s = this.home.show;
    this.demo = new Demo(w, h, { x: (s.x - x) / scale, y: (s.y - y) / scale, w: s.w / scale, h: s.h / scale }, 'comet');
    this.world = this.demo.world;
    this.acc = 0;
    this.sky.show('isles');
    this.field.reset(w, h, null);
    this.setPhase('title');
  }
  private showMap(focus: Level, fresh: string | null): void {
    this.clear();
    this.at = null;
    this.level = focus;
    this.map = new WorldMap(this.pages, this.stage, this.progress, focus, fresh, {
      home: this.act(() => this.clouds.pass(() => this.showTitle()), true),
      level: (l) => this.act(() => this.openBrief(l))(),
      locked: (no) => {
        const l = LEVELS[no - 1];
        this.toast.say(l ? unlockOf(this.progress, l) : t().trial.levels, this.stage);
        this.sound.unlock();
        this.sound.back();
      },
    });
    this.setPhase('map');
  }
  private openMap(focus = currentLevel(this.progress), fresh: string | null = null): void {
    this.clouds.pass(() => this.showMap(focus, fresh));
  }
  private showBrief(l: Level): void {
    this.brief?.root.destroy();
    this.toast.clear();
    this.level = l;
    this.brief = new Brief(this.pages, this.stage, l, this.progress, { go: () => this.startLevel(l), back: this.act(() => this.closeBrief(), true), none: this.no });
    this.setPhase('brief');
  }
  /** 說明頁從下面滑上來，蓋住原本的畫面 */
  private openBrief(l: Level): void {
    if (this.clouds.busy) return;
    this.showBrief(l);
    const n = this.brief!.root;
    n.setPosition(0, -this.stage.h);
    tween(n).to(0.34, { position: n.position.clone().set(0, 0, 0) }, { easing: 'quartOut' }).call(() => {
      // 蓋滿之後下面的畫面就不用畫
      this.verdict?.root.destroy();
      this.verdict = null;
      if (this.map && this.brief) this.map.root.active = false;
    }).start();
  }
  private closeBrief(): void {
    const old = this.brief;
    if (!old) return;
    this.brief = null;
    if (this.map) this.map.root.active = true;
    else this.showMapUnder(old.root);
    this.setPhase('map');
    this.slideAway(old.root);
  }
  /** 從結算直接進說明頁時，下面還沒有地圖 */
  private showMapUnder(over: Node): void {
    over.setParent(this.top);
    this.showMap(this.level, null);
    over.setParent(this.pages);
  }
  private slideAway(n: Node): void {
    tween(n).to(0.24, { position: n.position.clone().set(0, -this.stage.h, 0) }, { easing: 'quadIn' }).call(() => n.destroy()).start();
  }

  // ---------- 一局 ----------

  private startLevel(l: Level): void {
    if (!levelUnlocked(this.progress, l) || this.clouds.busy) return;
    // 說明頁往下滑走，遊戲立刻開始，不等動畫
    const page = this.brief?.root ?? null;
    this.brief = null;
    if (page) page.setParent(this.top);
    this.clear();
    if (page) {
      page.setParent(this.pages);
      this.slideAway(page);
    }
    this.level = l;
    this.demo = null;
    this.result = null;
    this.setHud();
    this.layout();
    this.sky.show(l.scene as 'isles' | 'ringed', true);
    this.world = createLevelWorld(l, 'comet');
    this.field.reset(l.w, l.h, l);
    this.acc = 0;
    this.log?.splice(0);
    this.controls.release();
    const { touch } = this.controls;
    // 還沒上手的人多一行操作
    const say = t().play;
    const how = this.games >= 3 ? '' : l.heavy ? (touch ? say.howHeavyTouch : say.howHeavyMouse) : touch ? say.howTouch : say.howMouse;
    this.hud!.say(this.stage, l, how, how ? 3.4 : 2.6);
    this.setPhase('playing');
    this.sound.unlock();
    this.sound.ui();
  }
  private pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.controls.release();
    // 放開按鍵不代表要開砲
    this.world.player.wind = 0;
    this.showPause();
    this.setPhase('paused');
    this.haptics.stop();
  }
  private showPause(): void {
    this.pause?.root.destroy();
    this.pause = new Pause(this.pages, this.stage, this.world.upgrades, {
      resume: () => this.resumeGame(), again: () => this.startLevel(this.level), settings: this.act(() => this.showPrefs()), leave: () => this.leave(),
    });
  }
  private resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.pause?.root.destroy();
    this.pause = null;
    this.toast.clear();
    this.setPhase('playing');
    this.sound.unlock();
  }
  private leave(): void {
    if (this.clouds.busy) return;
    this.sound.back();
    this.openMap(this.level);
  }

  private openPick(): void {
    this.controls.dropHeavy();
    this.sound.levelUp();
    this.showPick();
    this.setPhase('picking');
  }
  private showPick(): void {
    const g = this.world.growth!;
    this.pick?.root.destroy();
    this.pick = new Pick(this.pages, this.stage, this.world.offer!, this.world.upgrades, g.level - g.pending + 1, g.pending - 1, (i) => this.phaseT >= ARM_POINTER && this.choose(i));
  }
  private choose(i: number): void {
    if (this.phase !== 'picking' || Button.locked || !this.world.offer?.[i]) return;
    this.sound.ui();
    this.pick!.taken(i, () => {
      choose(this.world, i);
      this.log?.push([-1, i]);
      this.pick?.root.destroy();
      this.pick = null;
      if (this.world.offer) this.openPick();
      else this.setPhase('playing');
    });
  }

  /** 結束當下就記進度 */
  private settle(): void {
    this.games++;
    const r = this.world.course!.result!;
    this.result = { r, fresh: recordResult(this.progress, r), lit: 0 };
  }
  private showVerdict(again = false): void {
    const { r, fresh, lit } = this.result!;
    const l = this.level;
    const after = nextLevel(l);
    const next = r.win && after && levelUnlocked(this.progress, after) ? after : null;
    this.verdict?.root.destroy();
    this.verdict = new Verdict(this.pages, this.stage, r, fresh, this.progress[l.id]!, next !== null, {
      main: () => this.verdictMain(), again: this.act(() => this.startLevel(l)), map: this.act(() => this.openMap(l, l.id), true),
    });
    if (again) {
      for (let i = 0; i < lit; i++) if (r.stars[i]) this.verdict.light(i);
      return;
    }
    this.controls.release();
    this.setPhase('verdict');
    if (r.win) this.sound.win();
    else this.sound.lose();
  }
  private verdictMain(): void {
    const l = this.level;
    const next = this.result!.r.win ? nextLevel(l) : l;
    if (!this.result!.r.win) this.act(() => this.startLevel(l))();
    else if (next && levelUnlocked(this.progress, next)) this.act(() => this.openBrief(next))();
    else this.act(() => this.openMap(l, l.id))();
  }
  private lightStars(): void {
    const v = this.result!;
    while (v.lit < 3 && this.phaseT >= LIGHT[v.lit]!) {
      if (v.r.stars[v.lit]) {
        this.verdict?.light(v.lit);
        this.sound.star(v.r.stars.slice(0, v.lit).filter(Boolean).length);
        this.haptics.buzz([15]);
      }
      v.lit++;
    }
  }
  // ---------- 設定 ----------

  /** 蓋在首頁或暫停上面的一整頁。下面那頁先收起來，不然還點得到 */
  private showPrefs(still = false): void {
    this.toast.clear();
    this.prefs?.root.destroy();
    this.under(false);
    this.prefs = new Settings(this.pages, this.stage, this.settings, still, {
      lang: (l) => this.act(() => this.speak(l))(),
      flip: (k) => {
        this.settings[k] = !this.settings[k];
        this.before = null;
        this.soundChanged();
        this.showPrefs(true);
      },
      done: this.act(() => this.closePrefs(), true),
      check: () => this.showCheck(),
    });
  }
  private closePrefs(): void {
    this.prefs?.root.destroy();
    this.prefs = null;
    this.under(true);
  }
  private under(on: boolean): void {
    for (const p of [this.home, this.pause]) if (p) p.root.active = on;
    this.tools.root.active = on;
  }
  /** 換語言：目前的畫面整個用新的語言重做，不用重開 */
  private speak(l: Lang): void {
    if (l === lang()) return;
    setLang(l);
    this.save();
    this.field.relabel();
    this.redraw();
    this.showPrefs(true);
  }
  /** 找問題用：列出平台和聲音的狀態讓人截圖 */
  private showCheck(): void {
    this.check?.root.destroy();
    if (this.prefs) this.prefs.root.active = false;
    const { w, h, room } = this.stage;
    const c = room.capsule;
    const size = `${Math.round(w)}x${Math.round(h)}@${screen.devicePixelRatio} capsule=${c ? `${Math.round(c.x)},${Math.round(c.y)},${Math.round(c.w)},${Math.round(c.h)}` : '-'}`;
    this.check = new Check(this.pages, this.stage, () => facts(this.sound, size), {
      beep: () => {
        this.sound.unlock();
        this.sound.levelUp();
      },
      swap: () => {
        if (this.sound.music instanceof Tape) this.sound.music.other();
        else this.sound.rebuild();
      },
      close: this.act(() => {
        this.check?.root.destroy();
        this.check = null;
        if (this.prefs) this.prefs.root.active = true;
      }, true),
    });
  }
  private save(): void {
    savePrefs({ lang: lang(), music: this.settings.music, sfx: this.settings.sfx });
  }
  private soundChanged(): void {
    this.save();
    this.sound.configure(this.settings);
    this.sound.unlock();
    this.sound.ui();
  }
  private mute(): void {
    this.before = toggleMute(this.settings, this.before);
    this.soundChanged();
    this.tools.place(this.stage, this.hud ? this.at : null, this.phase === 'playing', isMuted(this.settings));
  }

  // ---------- 主迴圈 ----------

  private toScreen = (x: number, y: number): { x: number; y: number } => {
    const p = this.place;
    return { x: p.x + (p.flip ? y : x) * p.scale, y: p.y + (p.flip ? x : y) * p.scale };
  };

  update(gap: number): void {
    if (this.phase === 'loading') return;
    // 滑鼠和觸控互換：關卡替重擊鈕找的位置只有觸控才需要
    if (this.controls.touch !== this.stage.touch) {
      this.stage.touch = this.controls.touch;
      if (this.hud) {
        this.setHud();
        this.layout();
      }
    }
    const { phase, field, world } = this;
    const dt = clamp(gap, 0, 0.1);
    this.time += dt;
    this.phaseT += dt;
    this.sound.tick(this.demo ? 0 : tensionOf(world), dt);
    this.toast.update(dt);
    // 素材都好了才輪到音色，開啟速度不受影響
    if (this.toneIn > 0 && --this.toneIn === 0 && this.sound.prepare()) this.toneIn = 2;
    this.map?.update(this.time);
    this.brief?.update(this.time);
    this.prefs?.update(this.time);
    this.check?.update(this.time, dt);
    // 被整頁介面蓋住時不用算下面的
    const covered = this.prefs !== null || phase === 'map' || (phase === 'brief' && this.phaseT > 0.4);
    this.sky.root.active = this.field.root.active = !covered;
    if (covered) return;
    if (phase === 'paused' && this.phaseT > 0.1) return;
    if (phase === 'picking' && this.phaseT >= ARM_POINTER && this.phaseT - dt < ARM_POINTER) this.pick?.arm();

    if (phase === 'title' || phase === 'playing' || phase === 'dying') this.advance(dt);
    if (this.phase !== 'paused') field.update(dt * (this.phase === 'dying' ? 0.55 : 1), this.world);
    const mouse = this.phase === 'playing' && !this.controls.touch && this.controls.mouse.seen;
    const at = field.draw(this.world, clamp(this.acc / STEP, 0, 1), this.time, mouse ? this.toWorld(this.controls.mouse.x, this.controls.mouse.y) : null);
    this.sky.draw(at.x, at.y, at.kx, at.ky, this.time);
    const white = field.fx.heavyFlash * 0.1 + Math.max(0, field.fx.hurtFlash - 0.8) * 1.1;
    this.flash.active = white > 0.004;
    if (this.flash.active) alpha(this.flash, white);
    this.home?.update(dt);
    if (this.hud && this.phase !== 'verdict') this.hud.update(dt, this.world, levelStatus(this.world)!, this.controls.stick, this.controls.touch, this.phase === 'playing', this.toScreen);
    if (this.phase === 'verdict' && !this.clouds.busy) this.lightStars();
    if (this.phase === 'dying' && this.phaseT > 0.75) this.showVerdict();
  }
  private toWorld(x: number, y: number): { x: number; y: number } {
    const p = this.place;
    const a = (x - p.x) / p.scale;
    const b = (y - p.y) / p.scale;
    return p.flip ? { x: b, y: a } : { x: a, y: b };
  }

  private timeScale(): number {
    if (this.phase === 'dying') return 0.3;
    // 開始和從暫停回來時緩緩加速，讓玩家有時間接手
    return this.phase === 'playing' ? clamp(0.25 + this.phaseT * 1.6, 0, 1) : 1;
  }
  private advance(dt: number): void {
    const { fx } = this.field;
    if (fx.hitstop > 0) {
      fx.hitstop -= dt;
      return;
    }
    this.acc += dt * this.timeScale();
    while (this.acc >= STEP) {
      this.acc -= STEP;
      const { world, demo } = this;
      const p = world.player;
      const order = demo ? demo.input(STEP) : this.controls.read(this.toScreen(p.x, p.y));
      if (!demo) {
        if (this.place.flip) order.aim = Math.PI / 2 - order.aim;
        this.log?.push([1, order.aim, (order.fire ? 1 : 0) | (order.heavy ? 2 : 0) | (order.cancel ? 4 : 0)]);
      }
      step(world, order, STEP);
      this.field.consume(world.events);
      if (demo) {
        for (const e of world.events) if (e.type === 'shot') this.home?.kick(e.aim);
      } else {
        this.controls.consumed();
        this.sound.consume(world.events);
        this.haptics.consume(world.events);
        if (world.over && this.phase === 'playing') {
          this.settle();
          // 過關的收尾動畫規則已經播完了，不用再等
          if (this.result!.r.win) {
            this.showVerdict();
            break;
          }
          this.setPhase('dying');
        }
        if (world.offer) {
          this.openPick();
          break;
        }
      }
      if (fx.hitstop > 0) break;
    }
  }

  // ---------- 鍵盤 ----------

  private key(e: EventKeyboard): void {
    const { phase, phaseT } = this;
    if (this.clouds.busy) return;
    if (this.prefs) {
      if (e.keyCode === KeyCode.ESCAPE && !this.check) this.act(() => this.closePrefs(), true)();
      return;
    }
    switch (e.keyCode) {
      case KeyCode.SPACE:
      case KeyCode.ENTER:
        if (phase === 'playing') {
          if (e.keyCode === KeyCode.SPACE) this.controls.pressHeavy('space');
        } else if (phase === 'title') this.act(() => this.openMap())();
        else if (phase === 'map') this.act(() => this.openBrief(currentLevel(this.progress)))();
        else if (phase === 'brief') this.startLevel(this.level);
        else if (phase === 'verdict' && phaseT >= 0.35) this.verdictMain();
        break;
      case KeyCode.DIGIT_1:
      case KeyCode.DIGIT_2:
      case KeyCode.DIGIT_3:
        if (phaseT >= ARM_KEY) this.choose(e.keyCode - KeyCode.DIGIT_1);
        break;
      case KeyCode.KEY_R:
        if (phase === 'playing' || phase === 'paused' || phase === 'dying' || phase === 'verdict') this.startLevel(this.level);
        break;
      case KeyCode.KEY_M:
        this.mute();
        break;
      case KeyCode.ESCAPE:
      case KeyCode.KEY_P:
        if (phase === 'map') this.act(() => this.clouds.pass(() => this.showTitle()), true)();
        else if (phase === 'brief') this.act(() => this.closeBrief(), true)();
        else if (phase === 'verdict') this.leave();
        else if (phase === 'paused') this.resumeGame();
        else this.pauseGame();
        break;
    }
  }

  // ---------- 測試 ----------

  /** 網址加 #debug 才有：自動測試用來讀狀態，一般遊玩不會出現 */
  private hook(): void {
    if (!hash.includes('debug')) return;
    this.log = [];
    const self = this;
    Object.assign(globalThis, {
      __trial: {
        get phase() { return self.phase; },
        get phaseT() { return self.phaseT; },
        get busy() { return self.clouds.busy; },
        get world() { return self.world; },
        get level() { return self.level.id; },
        get layout() { return self.at; },
        get room() { return self.room; },
        get log() { return self.log; },
        get sound() { return self.sound; },
        get haptics() { return self.haptics; },
        get progress() { return self.progress; },
        get field() { return self.field; },
        get lang() { return lang(); },
        get words() { return LANGS; },
        guess,
        offer: (list: World['offer']) => {
          self.world.offer = list;
          self.showPick();
        },
        /** 畫面上有沒有這張圖 */
        shows: (name: string) => {
          const walk = (n: Node): boolean => n.activeInHierarchy && (n.name === name || n.children.some(walk));
          return walk(self.top);
        },
        /** 重擊鈕畫的是不是「好了」；沒有這顆鈕時是 null */
        get lit() { return self.hud && self.at?.heavy ? self.hud.mark : null; },
        get wiping() { return self.sky.wiping; },
        toScreen: self.toScreen,
        cheat: (what: 'win' | 'fail' | 'levelUp') => {
          const w = self.world;
          const p = w.player;
          if (what === 'levelUp') gainXp(w, w.growth!.need + xpNeed(w.growth!.level + 1));
          else if (what === 'win') Object.assign(w.course!, { t: 18.4, hurts: 1, outro: 0.01 });
          else {
            Object.assign(p, { hp: 1, invuln: 0 });
            w.enemyShots.push({ x: p.x, y: p.y, px: p.x, py: p.y, vx: 0, vy: 0, r: 40, dead: false, age: 1 });
          }
        },
        startLevel: (id: string) => self.startLevel(LEVELS.find((l) => l.id === id)!),
        /** 畫面上每段文字和按鈕的位置，檢查有沒有超出畫面或重疊。scroll 是跟著地圖捲動的 */
        boxes: () => {
          const out: { name: string; text: string; layer: string; scroll: boolean; x: number; y: number; w: number; h: number }[] = [];
          const o = self.node.worldPosition;
          const { w, h } = self.stage;
          const walk = (n: Node, layer: string, scroll: boolean): void => {
            if (!n.activeInHierarchy || n.getComponent(UIOpacity)?.opacity === 0) return;
            const l = n.getComponent(Label);
            const button = n.name.startsWith('button:');
            if (l?.string || button) {
              // getBoundingBoxToWorld 會把子節點也算進去，所以自己換算
              const t = n.getComponent(UITransform)!;
              // 文字節點上下有空白，只算字本身的高度
              const high = l && !button ? (l.string.split('\n').length - 1) * l.lineHeight + l.fontSize : t.height;
              const b = new Rect(-t.anchorX * t.width, -t.anchorY * t.height + (t.height - high) / 2, t.width, high).transformMat4(n.worldMatrix);
              // 畫布節點永遠在畫面正中央
              out.push({ name: button ? 'button' : 'text', text: button ? n.name.slice(7) : l!.string, layer, scroll, x: b.x - o.x + w / 2, y: h / 2 - (b.y - o.y) - b.height, w: b.width, h: b.height });
            }
            for (const c of n.children) walk(c, layer, scroll || n.name === 'content');
          };
          for (const n of self.top.children) walk(n, n.name, false);
          return out;
        },
      },
    });
  }
}
