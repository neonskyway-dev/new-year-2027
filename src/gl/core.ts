// WebGL2 の薄いラッパー。ライブラリは使わず、必要なものだけを持つ。

export type GL = WebGL2RenderingContext;

const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

export class Program {
  readonly handle: WebGLProgram;
  private readonly vs: WebGLShader;
  private readonly fs: WebGLShader;
  private readonly locations = new Map<string, WebGLUniformLocation | null>();
  private checked = false;

  constructor(private readonly gl: GL, vertex: string, fragment: string, readonly label: string) {
    // コンパイルは発行だけして結果は待たない（ドライバ側で並列に進む）
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, HEADER + source);
      gl.compileShader(shader);
      return shader;
    };
    this.vs = compile(gl.VERTEX_SHADER, vertex);
    this.fs = compile(gl.FRAGMENT_SHADER, fragment);
    this.handle = gl.createProgram()!;
    gl.attachShader(this.handle, this.vs);
    gl.attachShader(this.handle, this.fs);
    gl.linkProgram(this.handle);
  }

  /** ドライバのコンパイルが終わったか（並列コンパイル拡張がなければ常に true） */
  ready(ext: { COMPLETION_STATUS_KHR: number } | null): boolean {
    if (this.checked || !ext) return true;
    return this.gl.getProgramParameter(this.handle, ext.COMPLETION_STATUS_KHR) as boolean;
  }

  use(): this {
    const { gl } = this;
    if (!this.checked) {
      this.checked = true;
      if (!gl.getProgramParameter(this.handle, gl.LINK_STATUS) && !gl.isContextLost()) {
        const log = [gl.getShaderInfoLog(this.vs), gl.getShaderInfoLog(this.fs), gl.getProgramInfoLog(this.handle)];
        throw new Error(`shader "${this.label}": ${log.filter(Boolean).join('\n')}`);
      }
      gl.deleteShader(this.vs);
      gl.deleteShader(this.fs);
    }
    gl.useProgram(this.handle);
    return this;
  }

  private at(name: string) {
    let location = this.locations.get(name);
    if (location === undefined) {
      location = this.gl.getUniformLocation(this.handle, name);
      this.locations.set(name, location);
    }
    return location;
  }

  f(name: string, x: number): this { this.gl.uniform1f(this.at(name), x); return this; }
  v2(name: string, x: number, y: number): this { this.gl.uniform2f(this.at(name), x, y); return this; }
  v3(name: string, x: number, y: number, z: number): this { this.gl.uniform3f(this.at(name), x, y, z); return this; }
  v4(name: string, x: number, y: number, z: number, w: number): this { this.gl.uniform4f(this.at(name), x, y, z, w); return this; }
  fv(name: string, values: Float32Array): this { this.gl.uniform1fv(this.at(name), values); return this; }
  tex(name: string, unit: number, texture: WebGLTexture | null): this {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(this.at(name), unit);
    return this;
  }
}

export interface TextureOptions {
  repeat?: boolean;
  mipmap?: boolean;
  premultiply?: boolean;
  flip?: boolean;
}

function parameters(gl: GL, o: TextureOptions) {
  const wrap = o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
}

export function imageTexture(gl: GL, image: TexImageSource, o: TextureOptions = {}): WebGLTexture {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, o.flip ?? true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, o.premultiply ?? false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  if (o.mipmap) gl.generateMipmap(gl.TEXTURE_2D);
  parameters(gl, o);
  return texture;
}

export function dataTexture(gl: GL, width: number, height: number, data: Uint8Array | null, o: TextureOptions = {}): WebGLTexture {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  if (o.mipmap && data) gl.generateMipmap(gl.TEXTURE_2D);
  parameters(gl, o);
  return texture;
}

/** 描画先。half float が使えればHDR、使えなければ8bitに自動で落とす */
export class Target {
  texture: WebGLTexture | null = null;
  framebuffer: WebGLFramebuffer | null = null;
  private depth: WebGLRenderbuffer | null = null;
  private msColor: WebGLRenderbuffer | null = null;
  private msFramebuffer: WebGLFramebuffer | null = null;
  width = 0;
  height = 0;

  /** samples > 1 なら立体の輪郭を滑らかにするマルチサンプルで描き、resolve() でテクスチャへ書き出す */
  constructor(private readonly gl: GL, private readonly hdr: boolean, private readonly withDepth = false, private readonly samples = 0) {}

  resize(width: number, height: number): this {
    const { gl } = this;
    width = Math.max(1, Math.round(width));
    height = Math.max(1, Math.round(height));
    if (width === this.width && height === this.height && this.texture) return this;
    this.dispose();
    this.width = width;
    this.height = height;
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    if (this.hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    parameters(gl, {});
    this.framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    if (this.withDepth) {
      let samples = 0;
      const format = this.hdr ? gl.RGBA16F : gl.RGBA8;
      if (this.samples > 1) {
        const supported = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
        samples = supported && supported.length ? Math.min(this.samples, supported[0]) : 0;
      }
      if (samples > 1) {
        this.msFramebuffer = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.msFramebuffer);
        this.msColor = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, this.msColor);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.msColor);
      }
      this.depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
      if (samples > 1) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, width, height);
      else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
    }
    return this;
  }

  bind(): this {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msFramebuffer ?? this.framebuffer);
    gl.viewport(0, 0, this.width, this.height);
    return this;
  }

  resolve() {
    if (!this.msFramebuffer) return;
    const { gl, width, height } = this;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msFramebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.framebuffer);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
  }

  dispose() {
    const { gl } = this;
    if (this.texture) gl.deleteTexture(this.texture);
    if (this.framebuffer) gl.deleteFramebuffer(this.framebuffer);
    if (this.depth) gl.deleteRenderbuffer(this.depth);
    if (this.msColor) gl.deleteRenderbuffer(this.msColor);
    if (this.msFramebuffer) gl.deleteFramebuffer(this.msFramebuffer);
    this.texture = this.framebuffer = this.depth = this.msColor = this.msFramebuffer = null;
    this.width = this.height = 0;
  }
}

/** half float のレンダーターゲットが本当に使えるか、実際に作って確かめる */
export function supportsHdr(gl: GL): boolean {
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return false;
  gl.getExtension('OES_texture_float_linear');
  const probe = new Target(gl, true).resize(4, 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, probe.framebuffer);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  probe.dispose();
  return ok;
}

export interface Attribute {
  location: number;
  size: number;
  offset: number;
  divisor?: number;
}

export function vertexBuffer(gl: GL, data: Float32Array, usage: number = gl.STATIC_DRAW): WebGLBuffer {
  const buffer = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, usage);
  return buffer;
}

/** stride / offset は float 単位 */
export function attributes(gl: GL, buffer: WebGLBuffer, stride: number, list: Attribute[]) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const a of list) {
    gl.enableVertexAttribArray(a.location);
    gl.vertexAttribPointer(a.location, a.size, gl.FLOAT, false, stride * 4, a.offset * 4);
    if (a.divisor) gl.vertexAttribDivisor(a.location, a.divisor);
  }
}

/** 再現性のある乱数（何度見ても同じ構図になる） */
export function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
