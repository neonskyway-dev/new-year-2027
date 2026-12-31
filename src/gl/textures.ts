import { Program, dataTexture, imageTexture, random, type GL } from './core';
import { SCREEN_VS } from './shaders/common';
import { CLOUD_BAKE, FUJI_PACK, WATER_BAKE } from './shaders/bake';

const base = import.meta.env.BASE_URL;

export function loadImage(path: string): Promise<HTMLImageElement> {
  const attempt = (left: number): Promise<HTMLImageElement> =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      image.crossOrigin = 'anonymous'; // 別ドメインや枠の中に置かれても、映像の素材として使えるように
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`image: ${path}`));
      image.src = `${base}${path}`;
    }).catch((error) => {
      if (left <= 0) throw error;
      return new Promise<HTMLImageElement>((r) => setTimeout(() => r(attempt(left - 1)), 900));
    });
  return attempt(3);
}

function bake(gl: GL, program: Program, width: number, height: number, repeat: boolean, before?: (p: Program) => void): WebGLTexture {
  const texture = dataTexture(gl, width, height, null, { repeat });
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.viewport(0, 0, width, height);
  gl.disable(gl.BLEND);
  gl.disable(gl.DEPTH_TEST);
  program.use();
  before?.(program);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(framebuffer);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  return texture;
}

/** 岸の森（針葉樹のシルエット）と山並みを、横長1行のテクスチャに持つ */
function shoreline(gl: GL): WebGLTexture {
  const width = 4096;
  const rnd = random(41);
  const trees = new Float32Array(width);
  const hills = new Float32Array(width);
  const wave = (count: number, power: number) => {
    const parts = Array.from({ length: count }, (_, i) => ({ k: i + 1, a: (rnd() * 0.6 + 0.4) / Math.pow(i + 1, power), p: rnd() * Math.PI * 2 }));
    const sum = parts.reduce((s, q) => s + q.a, 0);
    return (x: number) => parts.reduce((s, q) => s + q.a * Math.sin(x * q.k * Math.PI * 2 + q.p), 0) / sum;
  };
  const ground = wave(9, 0.7);
  const density = wave(14, 0.5);
  const ridge = wave(48, 0.95);
  for (let x = 0; x < width; x++) {
    const u = x / width;
    trees[x] = 0.16 + 0.13 * ground(u);
    hills[x] = Math.min(1, Math.max(0, 0.5 + 0.9 * ridge(u)));
  }
  for (let i = 0; i < 950; i++) {
    const cx = rnd() * width;
    const grove = 0.5 + 0.9 * density(cx / width);
    const height = (0.18 + 0.52 * Math.pow(rnd(), 1.7)) * Math.min(1.1, Math.max(0.22, grove));
    const half = 3.2 + height * 11 * (0.7 + rnd() * 0.6);
    const base0 = 0.12 + 0.13 * ground(cx / width);
    for (let d = -Math.ceil(half); d <= half; d++) {
      const x = ((Math.round(cx + d) % width) + width) % width;
      const t = Math.abs(d) / half;
      const branch = 0.06 * Math.abs(((d * 0.45 + i) % 2) - 1) * t; // 枝のぎざぎざ
      trees[x] = Math.max(trees[x], base0 + height * Math.max(0, 1 - Math.pow(t, 0.72)) - branch * height);
    }
  }
  const data = new Uint8Array(width * 4);
  for (let x = 0; x < width; x++) {
    data[x * 4] = Math.min(255, Math.max(0, trees[x] * 255));
    data[x * 4 + 1] = hills[x] * 255;
    data[x * 4 + 3] = 255;
  }
  return dataTexture(gl, width, 1, data, { repeat: true });
}

export interface WorldTextures {
  cloud: WebGLTexture;
  water: WebGLTexture;
  shore: WebGLTexture;
  blank: WebGLTexture;
}

export class TextureBakery {
  private readonly cloud: Program;
  private readonly water: Program;
  private readonly pack: Program;

  constructor(private readonly gl: GL) {
    this.cloud = new Program(gl, SCREEN_VS, CLOUD_BAKE, 'bake-cloud');
    this.water = new Program(gl, SCREEN_VS, WATER_BAKE, 'bake-water');
    this.pack = new Program(gl, SCREEN_VS, FUJI_PACK, 'pack-fuji');
  }

  get programs() { return [this.cloud, this.water, this.pack]; }

  world(small: boolean): WorldTextures {
    const { gl } = this;
    return {
      cloud: bake(gl, this.cloud, small ? 512 : 1024, small ? 512 : 1024, true),
      water: bake(gl, this.water, 512, 512, true),
      shore: shoreline(gl),
      blank: dataTexture(gl, 1, 1, new Uint8Array([0, 0, 0, 0])),
    };
  }

  fuji(image: HTMLImageElement): WebGLTexture {
    const { gl } = this;
    const atlas = imageTexture(gl, image, { flip: true });
    const texture = bake(gl, this.pack, 2560, 512, false, (p) => p.tex('uAtlas', 0, atlas));
    gl.deleteTexture(atlas);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }
    return texture;
  }
}
