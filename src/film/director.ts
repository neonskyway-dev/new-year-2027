import { Sound } from '../audio/sound';
import { Stage, type TitlePlace } from '../gl/stage';
import type { Addressee } from '../lib/name';
import { CUE } from './timeline';

/** 名前の書体は字数が多いので、使う字の分だけ後から届く。それを待つ上限 */
/** オープニングのボタンが出そろう時刻 */
const HURRY_UNTIL = 4.9;
const FONT_PATIENCE = 2600;
/** 音楽が届くのを待つ上限。過ぎたら無音で始め、届きしだい途中から合流する */
const SOUND_PATIENCE = 6000;
/** 共有画面に移ったあと、演奏が終わってから環境音に戻す時刻 */
const MUSIC_END = 36.9;

type Listener = (t: number) => void;

/**
 * 進行役。時計・描画・音をひとつにまとめ、React には「いま何秒か」だけを伝える。
 * 映像の時計は音楽の再生位置に合わせるので、画と音がずれない。
 */
export class Director {
  readonly sound = new Sound();
  /** WebGL2 が使えない端末では null のまま。CSS の演出だけで最後まで届ける */
  stage: Stage | null = null;
  webgl = false;
  readonly reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  private canvas: HTMLCanvasElement | null = null;
  private raf = 0;
  private last = 0;
  private intro = 0;
  private introStarted = false;
  private rate = 1;
  /** 描画の準備ができない、または描画機能が失われている時間（秒） */
  private idleFor = 0;
  private left: number | null = null;
  private film: number | null = null;
  private stalled = 0;
  private audioClock = false;
  private lastAudio = -1;
  private ended = false;
  private returned = false;
  private images: Promise<void> | null = null;
  private skip = false;
  private readonly listeners = new Set<Listener>();
  private readonly introListeners = new Set<Listener>();

  onEnd: () => void = () => undefined;
  /** 電話の着信などで音が止められ、再開にタップが必要になったとき */
  onInterrupt: (waiting: boolean) => void = () => undefined;
  onWebgl: (on: boolean) => void = () => undefined;

  private readonly pace = new Pace();

  mount(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    window.addEventListener('resize', this.fit);
    window.addEventListener('orientationchange', this.fit);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.createStage();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  unmount() {
    cancelAnimationFrame(this.raf);
    this.canvas?.removeEventListener('webglcontextlost', this.onLost);
    this.canvas?.removeEventListener('webglcontextrestored', this.onRestored);
    window.removeEventListener('resize', this.fit);
    window.removeEventListener('orientationchange', this.fit);
    document.removeEventListener('visibilitychange', this.onVisibility);
  }

  private createStage() {
    if (!this.canvas) return;
    try {
      this.stage = new Stage(this.canvas);
      this.stage.calm = this.reduced;
      this.webgl = true;
      this.fit();
      void document.fonts?.load('400 80px "NY Latin"', '2027').catch(() => undefined).then(() => this.stage?.buildTitle('2027'));
    } catch (error) {
      this.giveUpDrawing(error);
    }
    this.onWebgl(this.webgl);
  }

  /** 描画を続けられない端末では、CSS だけの上映に切り替えて最後まで届ける */
  private giveUpDrawing(reason: unknown) {
    if (import.meta.env.DEV) console.warn(reason);
    this.stage = null;
    this.webgl = false;
    this.introStarted = true;
    this.idleFor = 0;
    this.onWebgl(false);
  }

  /** 待ちきれずに画面を触ったら、最初の演出を早送りする */
  hurry() {
    this.rate = 3.2;
  }

  /** 映像の素材を裏で取りに行く。最初の画面が出てから呼ぶ */
  loadFilm(): Promise<void> {
    this.sound.preload('film');
    this.sound.preload('open');
    this.sound.preload('ambient');
    this.images ??= (this.stage?.loadImages() ?? Promise.resolve()).catch(() => {
      this.images = null; // 次の機会に取り直す
    });
    return this.images;
  }

  private onLost = (event: Event) => {
    event.preventDefault();
  };

  private onRestored = () => {
    const title = this.titlePlace;
    this.images = null;
    this.createStage();
    void this.loadFilm();
    if (this.addressee) this.stage?.setName(this.addressee);
    this.stage?.setTitlePlace(title);
  };

  private onVisibility = () => {
    if (document.hidden) this.sound.suspend();
    else {
      this.last = performance.now();
      this.stalled = 0;
      void this.sound.resume();
    }
  };

  /** 画面の実寸に合わせる。高精細すぎる端末では面積に上限を設ける */
  readonly fit = () => {
    if (!this.stage) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2_300_000 / (w * h)));
    this.stage.resize(Math.round(w * ratio), Math.round(h * ratio));
  };

  private titlePlace: TitlePlace | null = null;
  /** DOM で組んだ「2027」の場所に、同じ大きさの金文字を重ねる */
  setTitleRect(rect: { left: number; top: number; width: number; height: number; fontSize: number } | null) {
    const h = window.innerHeight;
    this.titlePlace = rect && {
      x: (rect.left + rect.width / 2 - window.innerWidth / 2) / h,
      y: 0.5 - (rect.top + rect.height / 2) / h,
      size: rect.fontSize / h,
    };
    this.stage?.setTitlePlace(this.titlePlace);
  }

  // ---------------------------------------------------------------- 進行

  subscribeFilm(listener: Listener): () => void {
    this.listeners.add(listener);
    if (this.film !== null) listener(this.film);
    return () => this.listeners.delete(listener);
  }

  subscribeIntro(listener: Listener): () => void {
    this.introListeners.add(listener);
    listener(this.intro);
    return () => this.introListeners.delete(listener);
  }

  get filmTime() { return this.film; }

  /** 名前の画面へ */
  toName() {
    if (this.film !== null) {
      this.sound.stopFilm(1.2);
      this.film = null;
      this.intro = Math.max(this.intro, 60);
      this.left = this.intro - 3;
    } else this.left ??= this.intro;
    this.sound.startAmbient();
  }

  private addressee: Addressee | null = null;

  /** 上映の準備。書体・素材・音楽がそろうまで待つ（長くは待たせない） */
  async prepare(a: Addressee): Promise<void> {
    this.addressee = a;
    const patience = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    const fonts = document.fonts?.load(`800 80px "Shippori Mincho"`, a.name + a.suffix).then(() => undefined, () => undefined) ?? Promise.resolve();
    await Promise.race([fonts, patience(FONT_PATIENCE)]);
    this.stage?.setName(a);
    // 書体が遅れて届いたら、名前の場面までに組み直す
    void fonts.then(() => this.film !== null && this.film > 13 ? undefined : this.stage?.setName(a));
    await Promise.race([Promise.all([this.loadFilm(), this.sound.wait('film')]), patience(SOUND_PATIENCE)]);
    const until = performance.now() + 1500;
    while (this.stage && !this.stage.warmUp() && performance.now() < until) await patience(30);
  }

  play(from = 0) {
    this.sound.stopAmbient();
    this.sound.startFilm(from);
    this.film = from;
    this.stalled = 0;
    this.lastAudio = -1;
    this.audioClock = this.sound.running;
    this.ended = false;
    this.returned = false;
    this.pace.settle();
    void this.keepAwake();
  }

  /** 映像を流さず、結びの景色へ（名前を入れて贈り物を用意したとき） */
  showCard() {
    this.film = MUSIC_END + 0.5;
    this.stalled = 0;
    this.audioClock = false;
    this.ended = true;
    this.returned = true;
    this.pace.settle();
    this.sound.startAmbient();
  }

  /** 二度目以降の「最後の場面へ」 */
  skipToEnd() {
    if (this.film === null || this.film >= CUE.finale) return;
    this.sound.startFilm(CUE.finale);
    this.film = CUE.finale;
    this.skip = true;
  }

  private wake: WakeLockSentinel | null = null;
  /** 30秒で画面が暗くなる設定の端末でも、最後まで見届けられるように */
  private async keepAwake() {
    if (window.self !== window.top) return; // 枠の中では許可されない
    try {
      this.wake ??= (await navigator.wakeLock?.request('screen')) ?? null;
      this.wake?.addEventListener('release', () => { this.wake = null; });
    } catch { /* 未対応・省電力時 */ }
  }

  private advance(dt: number) {
    let t = this.film! + dt;
    const audio = this.sound.filmTime();
    if (audio !== null && this.audioClock) {
      const moving = audio !== this.lastAudio;
      this.lastAudio = audio;
      this.stalled = moving ? 0 : this.stalled + dt;
      if (this.stalled > 0.35 && this.film! < CUE.end) {
        // 音が外から止められた。映像も一緒に待つ
        if (this.stalled > 0.9) this.onInterrupt(true);
        void this.sound.resume();
        return;
      }
      if (this.stalled === 0) this.onInterrupt(false);
      const error = audio - t;
      t = Math.abs(error) > 0.12 ? Math.max(audio, this.skip ? audio : 0) : t + error * Math.min(1, dt * 4);
      this.skip = false;
    } else if (audio !== null && this.sound.running && audio > 0) this.audioClock = true;
    this.film = Math.max(0, t);

    if (!this.ended && this.film >= CUE.end) {
      this.ended = true;
      void this.wake?.release().catch(() => undefined);
      this.onEnd();
    }
    if (!this.returned && this.film >= MUSIC_END) {
      this.returned = true;
      this.sound.stopFilm(0.1);
      this.audioClock = false;
      this.sound.startAmbient(5);
    }
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const raw = (now - this.last) / 1000;
    const stage = this.stage;
    if (stage && !this.introStarted) {
      // 描ける状態になってから、最初の一秒を始める
      this.last = now;
      this.pace.calibrate(raw);
      this.idleFor += Math.min(raw, 0.25);
      try {
        if (stage.openingReady()) this.introStarted = true;
        else if (this.idleFor > 10) throw new Error('描画の準備が終わらない');
        else return;
      } catch (error) {
        this.giveUpDrawing(error);
        return;
      }
    }
    if (raw < 0.0105) return; // 毎秒120コマの画面でも60コマで描く（電池と熱のため）
    // 動きの少ない待ち受けの画面は、毎秒30コマに抑えて電池と熱を節約する
    const resting = this.film === null ? this.intro > 9 && (this.left === null || this.intro - this.left > 3) : this.film > 36;
    if (resting && raw < 0.028) return;
    this.last = now;
    const dt = Math.min(0.1, Math.max(0, raw));

    if (this.film === null) {
      this.intro += dt * (this.intro < HURRY_UNTIL ? this.rate : 1);
      this.introListeners.forEach((l) => l(this.intro));
    } else {
      this.advance(dt);
      if (this.film !== null) this.listeners.forEach((l) => l(this.film!));
    }

    if (!stage) return;
    try {
      // 描画機能が失われた・復帰して準備し直している間。戻ってこなければ簡易版へ
      const ready = !stage.lost && stage.openingReady();
      this.idleFor = ready ? 0 : this.idleFor + dt;
      if (this.idleFor > 5) throw new Error('描画機能が戻らない');
      if (!ready) return;
      if (!resting) stage.scale = this.pace.next(raw);
      if (this.film === null && this.intro > 5.5) stage.warmUp();
      stage.render({ film: this.film, intro: this.intro, left: this.left });
    } catch (error) {
      this.giveUpDrawing(error);
    }
  };
}

/** 端末の余裕を見ながら、描画解像度だけを静かに上下させる（画の内容は変えない） */
class Pace {
  private base = 1 / 60;
  private readonly idle: number[] = [];
  private average = 0;
  private hold = 0;
  private scale = 1;
  private lowered = 0;

  /** 描画していない間の間隔から、画面の更新間隔（省電力時の30fpsなど）を知る */
  calibrate(interval: number) {
    if (interval > 0.004 && interval < 0.06) this.idle.push(interval);
    if (this.idle.length >= 5) {
      const sorted = [...this.idle].sort((a, b) => a - b);
      this.base = Math.min(1 / 28, Math.max(1 / 60, sorted[Math.floor(sorted.length / 2)]));
    }
  }

  settle() {
    this.average = 0;
    this.hold = 0.5;
  }

  next(interval: number): number {
    if (interval > 0.5) return this.scale; // タブを離れていた
    if (this.hold > 0) {
      this.hold -= interval;
      return this.scale;
    }
    this.average = this.average ? this.average * 0.92 + interval * 0.08 : interval;
    const load = this.average / this.base;
    if (load > 1.28 && this.scale > 0.42) {
      // 面積は倍率の二乗で効く。遅れが大きいほど大きく下げる
      this.scale = Math.max(0.42, this.scale * Math.max(0.66, Math.min(0.90, Math.sqrt(1.12 / load))));
      this.lowered++;
      this.settle();
    } else if (load < 1.06 && this.scale < 1 && this.lowered < 3) {
      this.scale = Math.min(1, this.scale * 1.05);
      this.average = 0;
      this.hold = 2.5;
    }
    return this.scale;
  }
}
