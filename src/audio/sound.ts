// 音の担当。iOS では <audio> の音量が変えられないため、すべて Web Audio で鳴らす。

type Clip = 'ambient' | 'open' | 'film';

const FILES: Record<Clip, string> = { ambient: 'audio/ambient.mp3', open: 'audio/open.mp3', film: 'audio/film.mp3' };
const LEVEL: Record<Clip, number> = { ambient: 0.34, open: 0.62, film: 1 };
/** ambient.mp3 の継ぎ目なく回る区間（秒） */
const LOOP = { start: 1, end: 13 };

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly bytes = new Map<Clip, Promise<ArrayBuffer>>();
  private readonly buffers = new Map<Clip, Promise<AudioBuffer>>();
  private readonly ready = new Map<Clip, AudioBuffer>();
  private ambient: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private film: { source: AudioBufferSourceNode | null; gain: GainNode; startedAt: number } | null = null;
  private level = 0.85;
  private silent = false;

  private fetchBytes(clip: Clip): Promise<ArrayBuffer> {
    const known = this.bytes.get(clip);
    if (known) return known;
    const attempt = (left: number): Promise<ArrayBuffer> =>
      fetch(`${import.meta.env.BASE_URL}${FILES[clip]}`)
        .then((r) => {
          if (!r.ok) throw new Error(`audio ${r.status}`);
          return r.arrayBuffer();
        })
        .catch((error) => {
          if (left <= 0) throw error;
          return new Promise<ArrayBuffer>((resolve) => setTimeout(() => resolve(attempt(left - 1)), 1200));
        });
    const task = attempt(3);
    task.catch(() => this.bytes.delete(clip)); // 次の機会に取り直せるように
    this.bytes.set(clip, task);
    return task;
  }

  /** ファイルだけ先に取りに行く（再生許可のいらない範囲） */
  preload(clip: Clip) {
    this.fetchBytes(clip).catch(() => undefined);
    if (this.ctx) this.decode(clip).catch(() => undefined);
  }

  private decode(clip: Clip): Promise<AudioBuffer> {
    const known = this.buffers.get(clip);
    if (known) return known;
    const task = this.fetchBytes(clip)
      .then((data) => this.ctx!.decodeAudioData(data.slice(0)))
      .then((buffer) => {
        this.ready.set(clip, buffer);
        return buffer;
      });
    task.catch(() => this.buffers.delete(clip));
    this.buffers.set(clip, task);
    return task;
  }

  /** 必ずタップの処理の中から呼ぶ。ブラウザの自動再生制限はここで解ける */
  unlock() {
    if (this.ctx) {
      void this.resume();
      return;
    }
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    try {
      // 映像作品として扱い、iPhone の消音スイッチが入っていても（音量に従って）鳴るようにする
      const session = (navigator as AudioSessionNavigator).audioSession;
      if (session) session.type = 'playback';
    } catch { /* 未対応の環境 */ }
    try {
      const ctx = new Context({ latencyHint: 'playback' });
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.silent ? 0 : curve(this.level);
      this.master.connect(ctx.destination);
      const blip = ctx.createBufferSource();
      blip.buffer = ctx.createBuffer(1, 1, 22050);
      blip.connect(this.master);
      blip.start();
      void this.resume();
    } catch {
      this.ctx = null;
      return;
    }
    for (const clip of ['open', 'ambient', 'film'] as const) this.decode(clip).catch(() => undefined);
  }

  resume(): Promise<void> {
    return this.ctx && this.ctx.state !== 'running' ? this.ctx.resume().catch(() => undefined) : Promise.resolve();
  }

  suspend() {
    if (this.ctx?.state === 'running') void this.ctx.suspend().catch(() => undefined);
  }

  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  has(clip: Clip): boolean {
    return this.ready.has(clip);
  }

  wait(clip: Clip): Promise<boolean> {
    return this.ctx ? this.decode(clip).then(() => true, () => false) : Promise.resolve(false);
  }

  get volume() { return this.level; }
  get muted() { return this.silent; }

  setVolume(level: number) {
    this.level = Math.min(1, Math.max(0, level));
    this.apply();
  }

  setMuted(muted: boolean) {
    this.silent = muted;
    this.apply();
  }

  /** 実際に出力へ掛かっている音量（検証用） */
  get output(): number {
    return this.master?.gain.value ?? 0;
  }

  private apply() {
    if (!this.ctx || !this.master) return;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(this.silent ? 0 : curve(this.level), this.ctx.currentTime, 0.04);
  }

  private voice(buffer: AudioBuffer, level: number) {
    const source = this.ctx!.createBufferSource();
    source.buffer = buffer;
    const gain = this.ctx!.createGain();
    gain.gain.value = level;
    source.connect(gain).connect(this.master!);
    return { source, gain };
  }

  /** 「贈り物を開く」の箏 */
  chime() {
    if (!this.ctx) return;
    const at = this.ctx.currentTime;
    void this.decode('open').then((buffer) => {
      if (!this.ctx || this.ctx.currentTime - at > 1.2) return; // 遅れて届いた音は鳴らさない
      this.voice(buffer, LEVEL.open).source.start();
    }, () => undefined);
  }

  /** 名前の画面で静かに流れ続ける音 */
  startAmbient(fade = 2.4) {
    if (!this.ctx || this.ambient) return;
    void this.decode('ambient').then((buffer) => {
      if (!this.ctx || this.ambient || this.film) return;
      const v = this.voice(buffer, 0);
      v.source.loop = true;
      v.source.loopStart = LOOP.start;
      v.source.loopEnd = LOOP.end;
      v.gain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
      v.gain.gain.linearRampToValueAtTime(LEVEL.ambient, this.ctx.currentTime + fade);
      v.source.start(0, LOOP.start);
      this.ambient = v;
    }, () => undefined);
  }

  stopAmbient(fade = 0.9) {
    const a = this.ambient;
    this.ambient = null;
    if (!a || !this.ctx) return;
    const now = this.ctx.currentTime;
    a.gain.gain.cancelScheduledValues(now);
    a.gain.gain.setTargetAtTime(0, now, fade / 3);
    a.source.stop(now + fade * 1.6);
  }

  /** 映像の音楽。まだ届いていなければ、届きしだい途中から合流する */
  startFilm(at = 0) {
    this.stopFilm(0.05);
    if (!this.ctx) return;
    const gain = this.ctx.createGain();
    gain.gain.value = LEVEL.film;
    gain.connect(this.master!);
    const film = { source: null as AudioBufferSourceNode | null, gain, startedAt: this.ctx.currentTime + 0.06 - at };
    this.film = film;
    const join = (buffer: AudioBuffer) => {
      if (!this.ctx || this.film !== film) return;
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(gain);
      const position = this.ctx.currentTime - film.startedAt;
      if (position <= 0) source.start(film.startedAt, 0);
      else if (position < buffer.duration) {
        gain.gain.setValueAtTime(0, this.ctx.currentTime);
        gain.gain.linearRampToValueAtTime(LEVEL.film, this.ctx.currentTime + 0.25);
        source.start(0, position);
      } else return;
      film.source = source;
    };
    const buffer = this.ready.get('film');
    if (buffer) join(buffer);
    else void this.decode('film').then(join, () => undefined);
  }

  stopFilm(fade = 0.5) {
    const film = this.film;
    this.film = null;
    if (!film || !this.ctx) return;
    const now = this.ctx.currentTime;
    film.gain.gain.cancelScheduledValues(now);
    film.gain.gain.setTargetAtTime(0, now, fade / 3);
    film.source?.stop(now + fade * 1.6);
  }

  /** 耳に届いている位置（秒）。Bluetooth などの遅れも差し引く */
  filmTime(): number | null {
    if (!this.film || !this.ctx) return null;
    const latency = this.ctx.outputLatency || this.ctx.baseLatency || 0;
    return this.ctx.currentTime - this.film.startedAt - Math.min(0.35, latency);
  }
}

/** つまみの位置を、耳で自然に感じる音量へ */
function curve(level: number): number {
  return level * level;
}
