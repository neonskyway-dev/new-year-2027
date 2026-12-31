// 閃光の安全性を測る。WCAG 2.3.1（1秒に3回を超える明滅・赤い明滅がないこと）に沿った簡易計測。
//   npm run dev -- --port 5199   を起動した状態で   node tools/dev/flash_check.cjs [開始秒] [終了秒]
const { chromium } = require('playwright');
const [from, to] = [Number(process.argv[2] ?? 0), Number(process.argv[3] ?? 30)];
const URL_ = process.env.URL || 'http://localhost:5199/tools/dev/stage.html';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage();
  await p.goto(URL_);
  await p.waitForFunction(() => window.ready || window.failed);
  const result = await p.evaluate(async ([from, to]) => {
    const W = 118, H = 256, stage = window.stage, gl = stage.canvas.getContext('webgl2');
    window.shot(W, H, 'film', from);
    await window.setName('翔太');
    const n = W * H, px = new Uint8Array(n * 4);
    const lin = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    // 画素ごとに、0.1 以上の明暗の往復と、鮮やかな赤の往復を数える
    const track = () => ({ low: new Float32Array(n).fill(1e9), high: new Float32Array(n).fill(-1e9), dir: new Int8Array(n), times: Array.from({ length: n }, () => []) });
    const lum = track(), red = track();
    const step = (s, i, v, need, t, ok) => {
      if (v < s.low[i]) s.low[i] = v;
      if (v > s.high[i]) s.high[i] = v;
      if (s.dir[i] <= 0 && v - s.low[i] >= need && ok(s.low[i], v)) { s.dir[i] = 1; s.times[i].push(t); s.high[i] = v; s.low[i] = v; }
      else if (s.dir[i] >= 0 && s.high[i] - v >= need && ok(v, s.high[i])) { s.dir[i] = -1; s.times[i].push(t); s.high[i] = v; s.low[i] = v; }
    };
    const curve = [];
    for (let t = from; t <= to; t += 1 / 30) {
      stage.render({ film: t, intro: 0, left: null });
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let mean = 0;
      for (let i = 0; i < n; i++) {
        const r = lin[px[i * 4]], g = lin[px[i * 4 + 1]], bl = lin[px[i * 4 + 2]];
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * bl; mean += y;
        step(lum, i, y, 0.1, t, (dark) => dark < 0.8);
        const sum = r + g + bl; const v = sum > 0.02 && r / sum >= 0.8 ? Math.max(0, (r - g - bl) * 320) : 0;
        step(red, i, v, 20, t, () => true);
      }
      curve.push([Number(t.toFixed(2)), Number((mean / n).toFixed(3))]);
    }
    const worst = (s) => {
      let top = { area: 0, at: 0 }; const by = {};
      for (let t = from; t <= to; t += 0.1) {
        let over = 0;
        for (let i = 0; i < n; i++) if (s.times[i].filter((x) => x > t - 1 && x <= t).length / 2 > 3) over++;
        by[t.toFixed(1)] = over / n; if (over / n > top.area) top = { area: over / n, at: Number(t.toFixed(1)) };
      }
      return top;
    };
    const jump = curve.slice(1).map(([t, m], i) => [t, Number((m - curve[i][1]).toFixed(3))]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 5);
    return { flash: worst(lum), red: worst(red), jump };
  }, [from, to]);
  await b.close();
  const pass = result.flash.area < 0.25 && result.red.area < 0.25;
  console.log(`${from}-${to}s 明滅3回/秒超の面積 最大 ${(result.flash.area * 100).toFixed(1)}% (${result.flash.at}s)  赤 ${(result.red.area * 100).toFixed(1)}% (${result.red.at}s)  基準25%未満 → ${pass ? '合格' : '不合格'}  平均輝度の急変 ${JSON.stringify(result.jump)}`);
  process.exit(pass ? 0 : 1);
})();
