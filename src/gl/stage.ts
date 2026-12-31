import { Target, imageTexture, supportsHdr, type GL, type Program } from './core';
import type { Camera } from './camera';
import { Gates } from './gates';
import { GoldText, buildTextPlate, disposePlate, type TextPlate, type TextState } from './goldText';
import { Hall } from './hall';
import { Lake } from './lake';
import { layoutName, type NameLayout } from './nameLayout';
import { Particles } from './petals';
import { Post, plainLook, type Look } from './post';
import { TextureBakery, loadImage, type WorldTextures } from './textures';
import { CUE, ease, smooth, track } from '../film/timeline';
import type { Addressee } from '../lib/name';

/** 朝日の光から鳥居の奥の光へ、同じ明るさでつなぐ瞬間 */
const CUT_GATES = 9.6;
/** 2027 が灯る時刻（オープニング / フィナーレ） */
export const TITLE_AT = 3.55;
export const FINALE_TITLE_AT = 27.5;

export const NAME_FONT = '"Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif';
const TITLE_FONT = '"NY Latin", "Shippori Mincho", "Times New Roman", serif';

/** いま描くべき瞬間 */
export interface Moment {
  /** 映像の経過秒。上映していないときは null */
  film: number | null;
  /** オープニングを開いてからの秒 */
  intro: number;
  /** 名前の画面へ移った時刻（intro の秒）。まだなら null */
  left: number | null;
}

/** DOM 側で組んだ「2027」の位置（画面の高さ=1、中央原点、y 上向き） */
export interface TitlePlace {
  x: number;
  y: number;
  size: number;
}

interface NamePlate {
  key: string;
  plate: TextPlate;
}

export class Stage {
  private readonly gl: GL;
  private readonly vao: WebGLVertexArrayObject;
  private readonly parallel: { COMPLETION_STATUS_KHR: number } | null;
  /** 全画面の景色用と、輪郭を滑らかにする必要のある立体（鳥居）用 */
  private readonly scene: Target;
  private readonly solid: Target;
  private readonly post: Post;
  private readonly lake: Lake;
  private readonly gates: Gates;
  private readonly hall: Hall;
  private readonly particles: Particles;
  private readonly gold: GoldText;
  private readonly bakery: TextureBakery;
  private world: WorldTextures | null = null;
  private fuji: WebGLTexture | null = null;
  private white: WebGLTexture | null = null;
  private red: WebGLTexture | null = null;
  private name: NamePlate | null = null;
  private addressee: Addressee | null = null;
  private title: TextPlate | null = null;
  private titlePlace: TitlePlace | null = null;
  width = 1;
  height = 1;
  /** 描画解像度の倍率。端末の余裕に合わせて動かす */
  scale = 1;
  /** 視差効果を減らす設定のとき、閃光と疾走感を抑える */
  calm = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2 unavailable');
    this.gl = gl;
    this.parallel = gl.getExtension('KHR_parallel_shader_compile');
    this.vao = gl.createVertexArray()!;
    const hdr = supportsHdr(gl);
    this.scene = new Target(gl, hdr);
    this.solid = new Target(gl, hdr, true, 4);
    this.bakery = new TextureBakery(gl);
    this.lake = new Lake(gl);
    this.post = new Post(gl, hdr);
    this.gold = new GoldText(gl, this.vao);
    this.particles = new Particles(gl, this.vao);
    this.gates = new Gates(gl, hdr, this.vao);
    this.hall = new Hall(gl, this.vao);
  }

  private compiled(list: readonly Program[]): boolean {
    return list.every((p) => p.ready(this.parallel));
  }

  get lost(): boolean {
    return this.gl.isContextLost();
  }

  /** 最初の画面を描けるか。描けるようになった時点で素材を焼く */
  openingReady(): boolean {
    if (this.world) return true;
    if (!this.compiled([...this.bakery.programs, ...this.post.programs, this.lake.program])) return false;
    this.world = this.bakery.world(false);
    return true;
  }

  filmReady(): boolean {
    return !!this.world && !!this.fuji && !!this.white && !!this.red && this.compiled([...this.gold.programs, ...this.particles.programs, ...this.gates.programs, ...this.hall.programs]);
  }

  /** 1枚ずつ、届いたものから使う。失敗したものだけ、次に呼ばれたとき取り直す */
  async loadImages(): Promise<void> {
    const put = async (loaded: WebGLTexture | null, path: string, use: (image: HTMLImageElement) => void) => {
      if (loaded) return;
      const image = await loadImage(path);
      if (!this.gl.isContextLost()) use(image);
    };
    const plum = (image: HTMLImageElement) => imageTexture(this.gl, image, { premultiply: true, mipmap: true });
    await Promise.all([
      put(this.fuji, 'img/fuji.webp', (image) => { this.fuji = this.bakery.fuji(image); }),
      put(this.white, 'img/plum-white.webp', (image) => { this.white = plum(image); }),
      put(this.red, 'img/plum-red.webp', (image) => { this.red = plum(image); }),
    ]);
  }

  resize(width: number, height: number) {
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    this.width = width;
    this.height = height;
  }

  // ---------------------------------------------------------------- 文字

  setName(addressee: Addressee) {
    this.addressee = addressee;
    this.prepareName();
  }

  /** 名前を金の板にしておく。画面の縦横比が変わったときは組み直す */
  private prepareName() {
    const a = this.addressee;
    if (!a || !a.name) return;
    const aspect = this.width / this.height;
    const key = `${a.name}|${a.suffix}|${aspect.toFixed(2)}`;
    if (key === this.name?.key) return;
    const context = document.createElement('canvas').getContext('2d')!;
    context.font = `800 100px ${NAME_FONT}`;
    const layout = layoutName(a, aspect, (text) => context.measureText(text).width / 100);
    if (this.name) disposePlate(this.gl, this.name.plate);
    const limit = Math.min(1280, Math.max(this.width, this.height));
    this.name = { key, plate: buildTextPlate(this.gl, layout, { font: NAME_FONT, weight: 800, embolden: 0.012 }, limit) };
  }

  /** 「2027」。フォントが届いてから一度だけ組む */
  buildTitle(text: string) {
    const context = document.createElement('canvas').getContext('2d')!;
    context.font = `400 100px ${TITLE_FONT}`;
    const chars = Array.from(text);
    const widths = chars.map((c) => context.measureText(c).width / 100 + 0.012);
    const width = widths.reduce((s, w) => s + w, 0);
    let x = -width / 2;
    const layout: NameLayout = {
      vertical: false, width, height: 0.86,
      glyphs: chars.map((c, i) => {
        const glyph = { text: c, x: x + widths[i] / 2, y: 0.02, size: 1, rotate: 0, order: i / (chars.length - 1), run: true };
        x += widths[i];
        return glyph;
      }),
    };
    disposePlate(this.gl, this.title);
    this.title = buildTextPlate(this.gl, layout, { font: TITLE_FONT, weight: 400, embolden: 0.010 }, 1024);
  }

  setTitlePlace(place: TitlePlace | null) {
    this.titlePlace = place;
  }

  private drawTitle(target: Target, time: number, arrive: number, leave: number, alpha: number, slow: number, shadow = 0.34) {
    const { title, titlePlace } = this;
    if (!title || !titlePlace || !this.compiled(this.gold.programs) || time < arrive - 1.6) return;
    const since = time - arrive;
    const span = 0.62 * slow;
    const state: TextState = {
      x: titlePlace.x, y: titlePlace.y, scale: titlePlace.size, time, arrive, leave,
      reveal: smoothless(arrive - 0.06, arrive + span, time), dissolve: smoothless(leave, leave + 1.1, time),
      flash: since >= 0 ? 0.55 * Math.exp(-since * 3) : 0,
      sweep: -1.7 + 3.4 * (((since - 1.1) % 6.4) / 1.9), glow: 0.8, shadow, alpha, spread: 0.55, slow, zoom: 1 + 0.012 * Math.sin(time * 0.35),
      yaw: 0.10 * Math.sin(time * 0.5), pitch: 0.05 * Math.sin(time * 0.41 + 1),
    };
    this.gold.draw(title, target.width / target.height, target.height, this.world!.cloud, state);
  }

  // ---------------------------------------------------------------- 場面

  private drawLake(m: Moment, look: Look) {
    const { scene, gl } = this;
    scene.resize(this.width * this.scale, this.height * this.scale).bind();
    gl.bindVertexArray(this.vao);
    const view = this.lake.draw(m, scene.width, scene.height, this.world!, this.fuji);
    const extras = this.compiled(this.particles.programs);
    look.starX = look.raysX = look.veilX = view.sun.x;
    look.starY = look.raysY = look.veilY = view.sun.y;
    const t = m.film;
    if (t === null) {
      if (extras) this.air(m.intro, 0.5, view.horizon, smooth(0.8, 4, m.intro) * 0.8, 0);
      this.drawTitle(scene, m.intro, TITLE_AT, m.left ?? 1e6, 1, 1.2);
      look.fade = smooth(0.0, 1.6, m.intro);
      look.bloom = 1.15;
      look.rays = 0.22 * smooth(1, 4, m.intro);
      look.raysX = 0.5;
      look.raysY = view.horizon;
      look.raysLength = 0.55;
      look.vignette = 0.5;
      return;
    }
    if (t < CUT_GATES) {
      if (extras) this.air(t, view.sun.x, view.sun.y, track(t, [[1.0, 0], [3.5, 0.35], [6, 1]]), track(t, [[6.3, 0], [8.2, 1]]));
      look.star = track(t, [[5.82, 0], [CUE.burst + 0.05, 1, ease.out], [7.4, 0.55], [9.0, 0.22]]);
      look.rays = track(t, [[5.7, 0], [6.3, 0.55], [9, 0.45]]);
      look.raysLength = 0.75;
      look.bloom = track(t, [[0, 1], [6, 1.15], [9, 1]]);
      look.exposure = track(t, [[0, 1], [5.9, 1], [6.08, this.calm ? 1.1 : 1.32, ease.out], [7.6, 1]]);
      look.fade = smooth(0, 0.8, t);
      look.veil = track(t, [[9.05, 0], [CUT_GATES, 0.82, ease.in]]);
    } else {
      if (extras) this.air(t, view.sun.x, view.sun.y, 1, 1);
      this.drawTitle(scene, t, FINALE_TITLE_AT, 1e6, 1, 1, 0.66);
      look.star = 0.16;
      look.rays = 0.42;
      look.raysLength = 0.7;
      look.bloom = 0.95;
      look.veil = track(t, [[CUE.finale, 0.80], [26.75, 0, ease.out]]);
      look.shade = track(t, [[27.8, 0], [29.6, 0.78]]);
    }
  }

  private drawGates(t: number, look: Look) {
    const target = this.solid.resize(this.width * this.scale, this.height * this.scale);
    const v = this.gates.draw(t, target, this.world!, this.white, this.red, this.calm);
    const wide = v.camera.aspect > 1 ? 1.7 : 1;
    this.particles.petals(v.camera, t, {
      count: 190, size: 0.052, box: [1.9 * wide, 1.9, 6.5], center: [0, 1.7, v.camera.z + 6.2], travel: [0, 0, v.camera.z],
      wind: [0.22, -0.34, -0.7], focus: 3.2, aperture: 0.55, gold: 0.34, red: 0.26,
      light: [0, 0.16, 1], color: [1.15 * v.light, 0.92 * v.light, 0.74 * v.light], ambient: 0.30, alpha: 1,
    }, true);
    this.particles.goldDust(v.camera, t, target.height, {
      count: 420, size: 0.0085, box: [2.4 * wide, 2.0, 7], center: [0, 1.8, v.camera.z + 6.6], travel: [0, 0, v.camera.z],
      wind: [0.05, 0.05, -0.2], focus: 4, aperture: 5, color: [1.5, 1.3, 1.0], alpha: 0.9,
    }, true);
    look.raysX = look.veilX = look.starX = v.vp.x;
    look.raysY = look.veilY = look.starY = v.vp.y;
    look.rays = track(t, [[9.6, 0.5], [12, 0.45], [12.9, 0.9]]);
    look.raysLength = 0.8;
    look.bloom = 1.1;
    look.aberr = this.calm ? 0 : track(t, [[9.6, 0.0], [10.2, 0.03], [11.8, 0.05], [12.8, 0.12, ease.in]]);
    look.veil = track(t, [[CUT_GATES, 0.82], [9.98, 0, ease.out], [12.55, 0], [13.0, 0.9, ease.in]]);
    look.vignette = 0.75;
  }

  /** 名前と手紙の場面 */
  private drawHall(t: number, look: Look) {
    const { scene } = this;
    scene.resize(this.width * this.scale, this.height * this.scale).bind();
    const aspect = scene.width / scene.height;
    const wide = smooth(0.7, 1.5, aspect);
    const camera: Camera = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, tan: 0.6, aspect };
    const since = t - CUE.name;
    const letter = smooth(19.4, 21.4, t);
    const punch = this.calm ? 0.45 : 1;
    const cy = 0.012 + letter * 0.30;
    this.hall.background(t, aspect, this.world!, {
      light: track(t, [[13.0, 0.05], [13.96, 0.22, ease.in], [14.07, 0.8 + 0.65 * punch, ease.out], [15.6, 0.92], [19.5, 0.80], [21.5, 0.60], [26, 0.85]]),
      ring: since > 0 ? 1.55 * (1 - Math.exp(-since * 1.25)) : 0,
      pattern: 1 - 0.55 * letter, warm: letter, rays: track(t, [[13.96, 0.05], [14.1, 1.25, ease.out], [16, 0.75], [20, 0.45], [26, 0.55]]),
      centerX: 0, centerY: cy,
    });
    if (this.white && this.red && letter > 0.004) {
      const drift = (t - 20) * 0.004;
      const light = { x: 0.5, y: 0.5 + cy, power: 0.62 };
      const w = Math.min(aspect, 1.9);
      const size = 0.42 + 0.16 * wide;
      this.hall.branch(t, camera, scene.width, scene.height, this.white, this.red, { x: -w / 2 + size * 0.36 - drift, y: 0.5 - size * 0.40 + drift * 0.4, size, red: false, tilt: -0.06, depth: 2.6, alpha: letter }, light, 2.5);
      this.hall.branch(t, camera, scene.width, scene.height, this.white, this.red, { x: w / 2 - size * 0.33 + drift * 1.5, y: -0.5 + size * 0.36 - drift * 0.6, size: size * 1.02, red: true, tilt: 0.06, depth: 2.1, alpha: letter * 0.92 }, light, 2.4);
    }
    this.particles.goldDust(camera, t, scene.height, {
      count: 520, size: 0.0070, box: [Math.max(1.3, aspect * 1.7), 2.0, 2.2], center: [0, 0, 3.1], wind: [0.04, 0.09, 0], focus: 3.0, aperture: 8, color: [1.2, 1.0, 0.78],
      alpha: track(t, [[13.0, 0.0], [13.6, 0.3], [14.1, 1.0], [20, 0.85], [26, 0.9]]),
    });
    if (t < 21.4) {
      this.prepareName();
      if (this.name) {
        this.gold.draw(this.name.plate, aspect, scene.height, this.world!.cloud, {
          x: 0, y: 0.012, scale: 1, time: t, arrive: CUE.name, leave: CUE.nameOut,
          reveal: smoothless(CUE.name - 0.06, CUE.name + 0.62, t), dissolve: smoothless(CUE.nameOut, CUE.nameOut + 1.15, t),
          flash: since >= 0 ? 1.1 * punch * Math.exp(-since * 4.2) : 0,
          // 小節の頭ごとに、光が文字の上を走る
          sweep: t < 15.2 ? track(t, [[14, -1.6], [15.2, 1.7]]) : t < 16.7 ? track(t, [[15.35, -1.7], [16.7, 1.7]]) : track(t, [[16.9, -1.7], [18.4, 1.7]]),
          glow: 1, shadow: 0.34, alpha: 1, spread: 1, slow: 1,
          zoom: track(t, [[13.95, 0.955], [14.5, 1.0, ease.out], [20.4, 1.055, ease.linear]]),
          yaw: 0.10 * Math.sin((t - 14) * 0.62 - 0.5), pitch: 0.05 * Math.sin((t - 14) * 0.5 + 0.8),
        });
      }
    }
    this.particles.petals(camera, t, {
      count: since > 0 ? 74 : 0, size: 0.046, box: [Math.max(1.35, aspect * 1.75), 2.1, 1.9], center: [0, 0.1, 2.75], wind: [0.18, -0.30, 0.04], focus: 2.9, aperture: 0.75, gold: 0.40, red: 0.28,
      light: [0, cy * 1.2, 0.9], color: [1.15, 0.90, 0.72], ambient: 0.22, alpha: smooth(0.05, 0.7, since) * (1 - 0.25 * letter), burst: 1.5 * Math.exp(-Math.max(0, since) * 2.2),
    });
    look.raysX = look.veilX = look.starX = 0.5;
    look.raysY = look.veilY = look.starY = 0.5 + cy;
    look.rays = track(t, [[13.96, 0], [14.05, 0.45 + 0.55 * punch, ease.out], [15.4, 0.42], [19.4, 0.36], [20.4, 0.5], [21.6, 0.2]]);
    look.raysLength = 0.62;
    look.bloom = track(t, [[13.96, 1.1], [14.06, 1.2 + 0.8 * punch, ease.out], [15.2, 1.15], [26, 1.1]]);
    look.veil = Math.max(track(t, [[13.0, 0.9], [13.28, 0, ease.out]]), punch * track(t, [[13.96, 0], [14.02, 0.40], [14.5, 0, ease.out]]), track(t, [[25.55, 0], [26.0, 0.80, ease.in]]));
    look.veilWhite = t < 13.5 ? 1 : 0.4;
    look.threshold = 0.85;
    look.vignette = 0.6;
  }

  /** 湖の景色の手前に舞う、金の粒子と花びら */
  private air(t: number, sunX: number, sunY: number, dust: number, petals: number) {
    const { scene } = this;
    const aspect = scene.width / scene.height;
    const camera: Camera = { x: 0, y: 0, z: 0, pitch: 0, roll: 0, tan: 0.6, aspect };
    const w = Math.max(1, aspect * 1.9);
    this.particles.goldDust(camera, t, scene.height, {
      count: 260, size: 0.0075, box: [1.6 * w, 2.2, 2.4], center: [0, 0, 3.0], wind: [0.05, 0.07, 0], focus: 3.2, aperture: 7, color: [1.25, 1.08, 0.86], alpha: dust * 0.75,
    });
    this.particles.petals(camera, t, {
      count: 46, size: 0.044, box: [1.7 * w, 2.4, 1.9], center: [0, 0.1, 2.7], wind: [0.30, -0.26, 0.05], focus: 2.8, aperture: 0.7, gold: 0.42, red: 0.24,
      light: [(sunX - 0.5) * 1.2 * aspect, (sunY - 0.5) * 1.2, 1], color: [1.25, 0.95, 0.74], ambient: 0.20, alpha: petals,
    });
  }

  render(m: Moment) {
    if (!this.world || this.gl.isContextLost()) return;
    const look = plainLook();
    const t = m.film;
    this.gl.bindVertexArray(this.vao);
    if (t !== null && t >= CUT_GATES && t < CUE.breath) this.drawGates(t, look);
    else if (t !== null && t >= CUE.breath && t < CUE.finale) this.drawHall(t, look);
    else this.drawLake(m, look);
    const solid = t !== null && t >= CUT_GATES && t < CUE.breath;
    if (solid) this.solid.resolve();
    this.gl.bindVertexArray(this.vao);
    this.post.run(solid ? this.solid : this.scene, look, t ?? m.intro, this.width, this.height);
  }

  private warmed = 0;
  /**
   * 上映前の空き時間に、各場面を一度ずつ下描きしておく。
   * ドライバの遅延コンパイルが本番中に起きて、映像が引っかかるのを防ぐ。
   */
  warmUp(): boolean {
    const shots = [11, 14.4, 20.2, 22.5, 7, 28.2];
    if (this.warmed >= shots.length) return true;
    if (!this.filmReady()) return false;
    this.render({ film: shots[this.warmed++], intro: 0, left: null });
    return this.warmed >= shots.length;
  }
}

/** 直線の 0→1 */
function smoothless(a: number, b: number, x: number) {
  return Math.min(1, Math.max(0, (x - a) / (b - a)));
}
