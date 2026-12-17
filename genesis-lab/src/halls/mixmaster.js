// Copyright (c) 2026 Zechen Bian. All rights reserved. 版权所有，保留所有权利。
// Not open source. See LICENSE at the repository root. 非开源，详见仓库根目录 LICENSE。
// Mixmaster 展区的页面逻辑：引擎在 mixmaster.js；这里只管旋钮、椭球动画、乐谱图、Kasner 圆和时代表。
(function () {
  const G = window.GENESIS, $ = G.$, chart = G.chart, fit = G.fit, sig = G.sig, CSS = G.CSS, toast = G.toast;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const P = { mode: 'kasner', u: 3.7, shear: 0.9, chi: 0.7, a0: 0.02, M: 0, L: 0 };
  const st = { R: null, i: 0, playing: false, raf: 0, last: 0, yaw: 0.7, pitch: 0.45, drag: null, end: 'bang', chaos: null, timer: null, bounds: [] };
  const PRESETS = [
    { id: 'pure', name: '纯 Mixmaster', sub: '真空，u = 3.7', p: { mode: 'kasner', u: 3.7, a0: 0.02, M: 0, L: 0 } },
    { id: 'long', name: '长纪元', sub: 'u = 5.5：先连跳四次', p: { mode: 'kasner', u: 5.5, a0: 0.02, M: 0, L: 0 } },
    { id: 'golden', name: '黄金比', sub: 'u = 1.618…：永远同一种跳法', p: { mode: 'kasner', u: (1 + Math.sqrt(5)) / 2, a0: 0.02, M: 0, L: 0 } },
    { id: 'dust', name: '装上尘埃', sub: 'M = 1：先膨胀再坍缩', p: { mode: 'general', shear: 0.9, chi: 0.7, a0: 0.3, M: 1, L: 0 } },
    { id: 'lambda', name: '加上 Λ', sub: 'Λ = 0.4：被抹平，永远膨胀', p: { mode: 'general', shear: 0.9, chi: 0.7, a0: 0.3, M: 1, L: 0.4 } },
    { id: 'iso', name: '各向同性', sub: '剪切 0：就是封闭 FLRW', p: { mode: 'general', shear: 0, chi: 0, a0: 0.3, M: 1, L: 0 } },
  ];
  function params() { return P.mode === 'kasner' ? { u: P.u, a0: P.a0, lambda: 1, M: P.M, L: P.L } : { a0: P.a0, shear: P.shear, chi: P.chi, M: P.M, L: P.L }; }
  function labels() {
    $('mix-v-u').textContent = P.u.toFixed(3); $('mix-v-shear').textContent = P.shear.toFixed(2); $('mix-v-chi').textContent = P.chi.toFixed(2); $('mix-v-a0').textContent = sig(P.a0, 3); $('mix-v-M').textContent = P.M.toFixed(2); $('mix-v-L').textContent = P.L.toFixed(2);
    $('mix-ctl-u').hidden = P.mode !== 'kasner'; $('mix-ctl-shear').hidden = P.mode === 'kasner'; $('mix-ctl-chi').hidden = P.mode === 'kasner';
    for (const b of document.querySelectorAll('#mix-presets .chip')) { const pr = PRESETS.find((x) => x.id === b.dataset.id); b.classList.toggle('on', !!pr && Object.keys(pr.p).every((k) => (k === 'mode' ? pr.p[k] === P[k] : Math.abs(pr.p[k] - P[k]) < 1e-9))); }
  }
  function sync() { $('mix-u').value = P.u; $('mix-shear').value = P.shear; $('mix-chi').value = P.chi; $('mix-a0').value = Math.log10(P.a0); $('mix-M').value = P.M; $('mix-L').value = P.L; for (const r of document.querySelectorAll('input[name=mix-mode]')) r.checked = r.value === P.mode; labels(); }
  // ---- 求解 ----
  function solveNow() {
    const t0 = performance.now(); const R = MIXMASTER.solve(params());
    if (!R) { toast('这组初始条件不允许：曲率太强，连静止都不行——把 a₀ 调小'); return; }
    st.R = R; st.chaos = null; $('mix-chaos-out').textContent = '';
    // 反弹的位置：时代的边界（两端的都算），供"下一次反弹"用
    const b = new Set(); for (const e of R.epochs.concat(R.epochsCrunch)) { b.add(e.iStart); b.add(e.iEnd); } st.bounds = Array.from(b).sort((x, y) => x - y);
    $('mix-s').max = R.y.length - 1; let i0 = 0; for (let i = 0; i < R.tau.length; i++) if (R.tau[i] <= 0) i0 = i; st.i = i0; $('mix-s').value = i0;
    let cm = 0; for (const c of R.cerr) if (c > cm) cm = c; $('mix-cerr').textContent = `约束相对误差最大 ${cm.toExponential(1)} · ${R.y.length} 个采样点 · ${Math.round(performance.now() - t0)} ms`;
    render();
  }
  function solveSoon() { clearTimeout(st.timer); st.timer = setTimeout(solveNow, 250); }
  // ---- 渲染 ----
  function render() { if (!st.R) return; drawShape(); hud(); drawLog(); drawKasner(); epochTable(); cards(); }
  function cur() { const R = st.R, i = clamp(st.i, 0, R.y.length - 1), y = R.y[i]; const lnV = y[0] + y[1] + y[2], p = MIXMASTER.velocityExponents(y), s2 = p ? p[0] * p[0] + p[1] * p[1] + p[2] * p[2] : NaN;
    // 撞墙 = 曲率势的各向异性部分在起作用（各向同性的曲率、尘埃和 Λ 对三根轴一视同仁，不算墙）
    const r0 = MIXMASTER.rhs(y, 0, 0), mean = (r0[3] + r0[4] + r0[5]) / 3, an = [Math.abs(r0[3] - mean), Math.abs(r0[4] - mean), Math.abs(r0[5] - mean)], rf = MIXMASTER.rhs(y, R.M, R.L), iso = Math.max(Math.abs(mean), Math.abs(rf[3] - r0[3]));
    const vel = Math.max(1e-9, Math.abs(y[3]), Math.abs(y[4]), Math.abs(y[5])); const wall = Math.max(...an) > 1e-4 * vel * vel ? an.indexOf(Math.max(...an)) : -1, isoActs = iso > 1e-4 * vel * vel;
    return { i, y, lnV, p, s2, wall, isoActs, Tb: R.Tbang ? R.Tbang[i] : NaN, Tc: R.Tcrunch ? R.Tcrunch[i] : NaN }; }
  function hud() {
    const R = st.R, c = cur(), y = c.y, names = ['a', 'b', 'c'];
    $('mix-tau').textContent = `τ = ${sig(R.tau[c.i], 3)}`;
    const K = [];
    K.push(['gold', '宇宙时 t', isFinite(c.Tb) ? `${sig(c.Tb, 3)}` : sig(y[6], 3), isFinite(c.Tb) ? `从大爆炸算起${isFinite(c.Tc) ? `；离大坍缩还有 ${sig(c.Tc, 3)}` : ''}` : '以 τ = 0 为零点']);
    K.push(['teal', '三根轴 ln a, ln b, ln c', `${y[0].toFixed(1)}, ${y[1].toFixed(1)}, ${y[2].toFixed(1)}`, `体积 ln V = ${c.lnV.toFixed(1)}`]);
    if (c.p) K.push([Math.abs(c.s2 - 1) < 0.03 ? 'violet' : 'coral', '指数 p₁, p₂, p₃', c.p.map((v) => v.toFixed(3)).join(', '), Math.abs(c.s2 - 1) < 0.03 ? `Kasner 时代：Σp² = ${c.s2.toFixed(3)}，u = ${sig(MIXMASTER.uFromKasner(c.p), 3)}；${names[c.p.indexOf(Math.min(...c.p))]} 轴在往最近的奇点方向变长，另外两根在缩` : (c.wall >= 0 ? `反弹中（Σp² = ${c.s2.toFixed(2)} ≠ 1）：${names[c.wall]} 轴撞墙` : `不是 Kasner（Σp² = ${c.s2.toFixed(2)} ≠ 1）：${R.M > 0 && R.L > 0 ? '尘埃和 Λ' : (R.M > 0 ? '尘埃' : (R.L > 0 ? 'Λ' : '各向同性的曲率'))} 在均匀地${R.L > 0 && R.M === 0 ? '加速' : '减速'}三根轴，离奇点还远`)]);
    $('mix-hud').innerHTML = K.map(([cl, k, v, i]) => `<div class="k ${cl}"><small>${k}</small><b class="mono" style="font-size:15px">${v}</b><i>${i}</i></div>`).join('');
  }
  // ---- 渲染外观：深空背景（按尺寸缓存）、辉光线、颜色解析。只管怎么画，数值全部照旧 ----
  const BG = {};
  const FXS = { shape: { seed: 31, palette: 'violet', intensity: 0.7, dim: 0.3, stars: 1, vignette: 0.75 }, log: { seed: 32, palette: 'indigo', intensity: 0.5, dim: 0.4, stars: 0.7 }, kasner: { seed: 33, palette: 'teal', intensity: 0.8, dim: 0.2, stars: 0.9 } };
  function space(ctx, w, h, key) {
    if (G.FX && G.FX.deepSpace) { G.FX.deepSpace(ctx, w, h, FXS[key] || FXS.log); return; } // 共享的深空底（按尺寸缓存）
    const id = key + ':' + w + 'x' + h; let b = BG[id];
    if (!b) {
      const D = Math.min(2, window.devicePixelRatio || 1); b = document.createElement('canvas'); b.width = Math.max(1, Math.round(w * D)); b.height = Math.max(1, Math.round(h * D)); const g = b.getContext('2d'); g.scale(D, D);
      const r = g.createRadialGradient(w * 0.5, h * 0.45, 0, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.6); r.addColorStop(0, '#121b36'); r.addColorStop(0.55, '#070b18'); r.addColorStop(1, '#020309'); g.fillStyle = r; g.fillRect(0, 0, w, h);
      for (const [x, y, rr, col] of [[0.2, 0.28, 0.45, 'rgba(130,95,210,0.10)'], [0.82, 0.74, 0.42, 'rgba(60,170,180,0.08)']]) { const n = g.createRadialGradient(w * x, h * y, 0, w * x, h * y, rr * Math.max(w, h)); n.addColorStop(0, col); n.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = n; g.fillRect(0, 0, w, h); }
      let s = 12345 + key.length * 977; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
      const N = Math.round(w * h / 800);
      for (let i = 0; i < N; i++) { const x = rnd() * w, y = rnd() * h, m = rnd(), a = 0.12 + 0.6 * m * m * m, big = m > 0.95; g.fillStyle = `rgba(${(205 + 50 * rnd()) | 0},${(215 + 40 * rnd()) | 0},255,${a.toFixed(2)})`; g.fillRect(x, y, big ? 1.7 : 1, big ? 1.7 : 1); if (big) { g.fillStyle = 'rgba(200,215,255,0.08)'; g.beginPath(); g.arc(x + 0.8, y + 0.8, 3.5, 0, Math.PI * 2); g.fill(); } }
      const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.hypot(w, h) * 0.62); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.6)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
      BG[id] = b;
    }
    ctx.drawImage(b, 0, 0, w, h);
  }
  const rgbOf = (s) => { s = String(s || '').trim(); if (s[0] === '#') { if (s.length === 4) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]; const n = parseInt(s.slice(1, 7), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; } const m = s.match(/[\d.]+/g); return m && m.length >= 3 ? m.slice(0, 3).map(Number) : [210, 210, 230]; };
  function glowStroke(ctx, path, color, width, strength) { // 叠加几层越来越细的线：外层淡而宽是光晕，内层是线芯
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [k, a] of [[4.5, 0.07], [2.6, 0.14], [1.6, 0.3]]) { ctx.globalAlpha = a * (strength || 1); ctx.lineWidth = width * k; path(); ctx.stroke(); }
    ctx.restore(); ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; path(); ctx.stroke(); ctx.restore();
  }
  function glowDot(ctx, x, y, r, rgb, a) { const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.3, `rgba(${rgb},${a * 0.35})`); g.addColorStop(1, `rgba(${rgb},0)`); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 4, 0, Math.PI * 2); ctx.fill(); ctx.restore(); ctx.fillStyle = `rgb(${rgb})`; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.4, 0, Math.PI * 2); ctx.fill(); }
  function label(ctx, text, x, y, color) { ctx.save(); ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(4,4,14,0.85)'; ctx.strokeText(text, x, y); ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 4; ctx.fillStyle = color; ctx.fillText(text, x, y); ctx.restore(); }
  const LIGHT = (() => { const v = [-0.45, -0.62, -0.64], n = Math.hypot(...v); return v.map((x) => x / n); })(), HALF = (() => { const v = [LIGHT[0], LIGHT[1], LIGHT[2] - 1], n = Math.hypot(...v); return v.map((x) => x / n); })();
  function drawShape() {
    const cv = $('c-mix-shape'), { ctx, w, h } = fit(cv), c = cur(), y = c.y; space(ctx, w, h, 'shape');
    const sh = [0, 1, 2].map((k) => y[k] - c.lnV / 3), L = sh.map((s) => Math.exp(1.3 * Math.sign(s) * Math.log(1 + Math.abs(s)) / Math.log(301))); // 对数压缩的形状：轴长指数差 300 也只画成 1 : 13
    const R = Math.min(Math.min(w, h) * 0.25, Math.min(w, h) * 0.36 / Math.max(...L)), cy = Math.cos(st.yaw), sy = Math.sin(st.yaw), cp = Math.cos(st.pitch), sp = Math.sin(st.pitch);
    const rot = (x, y3, z) => { const x1 = x * cy - y3 * sy, y1 = x * sy + y3 * cy; return [x1, y1 * cp - z * sp, y1 * sp + z * cp]; }; // 屏幕 x 向右、y 向下，深度 z 向里
    const proj = (x, y3, z) => { const r = rot(x, y3, z); return [w / 2 + r[0] * R, h / 2 + r[1] * R, r[2]]; };
    const COL = [CSS('--coral'), CSS('--teal'), CSS('--violet')], RGB = COL.map(rgbOf), GOLD = rgbOf(CSS('--gold') || '#f2c14e'), names = ['a', 'b', 'c'];
    const flash = c.wall >= 0 ? 0.5 + 0.5 * Math.sin(performance.now() / 90) : 0, hc = c.wall >= 0 ? RGB[c.wall] : GOLD;
    // 背后的光晕：一团自己发光的宇宙——三根轴的颜色各自向外辐射，随形状拉伸
    { const Lm0 = Math.max(...L) * R; ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 3; k++) { const v = [0, 0, 0]; v[k] = L[k] * 1.1; const q = proj(...v), q2 = proj(...v.map((x) => -x)); for (const qq of [q, q2]) { const rg = ctx.createRadialGradient(qq[0], qq[1], 0, qq[0], qq[1], Lm0 * 1.1); rg.addColorStop(0, `rgba(${RGB[k]},${(0.22 + 0.15 * (c.wall === k ? flash : 0)).toFixed(3)})`); rg.addColorStop(1, `rgba(${RGB[k]},0)`); ctx.fillStyle = rg; ctx.fillRect(0, 0, w, h); } }
      const core = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Lm0 * 2.6); core.addColorStop(0, 'rgba(255,236,250,0.10)'); core.addColorStop(0.4, 'rgba(150,120,255,0.06)'); core.addColorStop(1, 'rgba(60,40,140,0)'); ctx.fillStyle = core; ctx.fillRect(0, 0, w, h); ctx.restore(); }
    const Lm = Math.max(...L) * R, halo = ctx.createRadialGradient(w / 2, h / 2, Lm * 0.2, w / 2, h / 2, Lm * 1.7); halo.addColorStop(0, `rgba(${hc},${(0.16 + 0.14 * flash).toFixed(3)})`); halo.addColorStop(1, `rgba(${hc},0)`); ctx.fillStyle = halo; ctx.fillRect(0, 0, w, h);
    // 三根轴：露在椭球外面的两段，后面的先画、前面的后画
    const tips = []; for (let k = 0; k < 3; k++) for (const s of [1, -1]) { const v0 = [0, 0, 0], v1 = [0, 0, 0]; v0[k] = s * L[k]; v1[k] = s * (L[k] * 1.15 + 0.22); const q0 = proj(...v0), q1 = proj(...v1); tips.push({ k, s, q0, q1, z: q1[2] }); }
    const drawTip = (t) => { const hit = c.wall === t.k; glowStroke(ctx, () => { ctx.beginPath(); ctx.moveTo(t.q0[0], t.q0[1]); ctx.lineTo(t.q1[0], t.q1[1]); }, COL[t.k], hit ? 2.6 : 1.7, hit ? 1.6 + flash : 1); glowDot(ctx, t.q1[0], t.q1[1], hit ? 3.4 : 2.4, RGB[t.k], 0.8); };
    for (const t of tips) if (t.z > 0) drawTip(t);
    // 椭球：四边形网格，按深度从远到近画，Lambert 漫反射 + Blinn 高光 + 边缘光
    const NT = 30, NP = 56, V = [];
    for (let i = 0; i <= NT; i++) { const th = i / NT * Math.PI, st_ = Math.sin(th), ct = Math.cos(th); for (let j = 0; j <= NP; j++) { const ph = j / NP * Math.PI * 2, bx = st_ * Math.cos(ph), by = st_ * Math.sin(ph); const nb = [bx / L[0], by / L[1], ct / L[2]], nl = Math.hypot(...nb) || 1; for (let q = 0; q < 3; q++) nb[q] /= nl; V.push({ p: proj(L[0] * bx, L[1] * by, L[2] * ct), n: rot(nb[0], nb[1], nb[2]), nb }); } }
    const Q = [];
    for (let i = 0; i < NT; i++) for (let j = 0; j < NP; j++) { const a = V[i * (NP + 1) + j], b = V[i * (NP + 1) + j + 1], d = V[(i + 1) * (NP + 1) + j], e = V[(i + 1) * (NP + 1) + j + 1]; const n = [0, 1, 2].map((q) => a.n[q] + b.n[q] + d.n[q] + e.n[q]), nl = Math.hypot(...n) || 1; for (let q = 0; q < 3; q++) n[q] /= nl; if (n[2] > 0.2) continue; Q.push({ a, b, d, e, n, i, j, z: a.p[2] + b.p[2] + d.p[2] + e.p[2] }); }
    Q.sort((u, v) => v.z - u.z);
    const RIM = c.wall >= 0 ? RGB[c.wall] : [150, 170, 255], PEARL = [236, 226, 250], AMB = [60, 40, 120];
    ctx.lineWidth = 0.8; ctx.lineJoin = 'round';
    for (const f of Q) {
      const n = f.n, nb = f.a.nb, wts = [nb[0] * nb[0], nb[1] * nb[1], nb[2] * nb[2]];
      const diff = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]), hd = Math.max(0, n[0] * HALF[0] + n[1] * HALF[1] + n[2] * HALF[2]), spec = Math.pow(hd, 60), spec2 = Math.pow(hd, 8), rim = Math.pow(Math.max(0, 1 - Math.abs(n[2])), 2.2) * (0.85 + 0.5 * flash);
      const sky = Math.max(0, -n[1]) * 0.5 + 0.5, col = [0, 1, 2].map((q) => { const base = 0.5 * PEARL[q] + 0.5 * (wts[0] * RGB[0][q] + wts[1] * RGB[1][q] + wts[2] * RGB[2][q]); return Math.min(255, Math.round(base * (0.05 + 0.7 * Math.pow(diff, 1.1)) + AMB[q] * sky * (1 - diff) + 255 * 0.08 * spec + 255 * 0.16 * spec2 + RIM[q] * rim)); }); // 珍珠色底 + 轴向色调；冷色环境光补暗面；宽窄两层高光
      const fs = `rgb(${col[0]},${col[1]},${col[2]})`; ctx.fillStyle = fs; ctx.strokeStyle = fs;
      ctx.beginPath(); ctx.moveTo(f.a.p[0], f.a.p[1]); ctx.lineTo(f.b.p[0], f.b.p[1]); ctx.lineTo(f.e.p[0], f.e.p[1]); ctx.lineTo(f.d.p[0], f.d.p[1]); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    { // 平滑的镜面高光：在最朝向半角方向的那块面上叠一团径向光，裁在椭球轮廓里，不再显出小方块
      let best = null, bh = -1; for (const f of Q) { const hd = f.n[0] * HALF[0] + f.n[1] * HALF[1] + f.n[2] * HALF[2]; if (hd > bh) { bh = hd; best = f; } }
      if (best) { const hx = (best.a.p[0] + best.e.p[0]) / 2, hy = (best.a.p[1] + best.e.p[1]) / 2, hr = Math.max(10, Math.min(...L) * R * 0.55);
        ctx.save(); ctx.beginPath(); for (const f of Q) { ctx.moveTo(f.a.p[0], f.a.p[1]); ctx.lineTo(f.b.p[0], f.b.p[1]); ctx.lineTo(f.e.p[0], f.e.p[1]); ctx.lineTo(f.d.p[0], f.d.p[1]); ctx.closePath(); } ctx.clip('nonzero');
        ctx.globalCompositeOperation = 'lighter'; const sg = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr); sg.addColorStop(0, 'rgba(255,255,255,0.55)'); sg.addColorStop(0.25, 'rgba(255,248,240,0.22)'); sg.addColorStop(1, 'rgba(255,240,230,0)'); ctx.fillStyle = sg; ctx.fillRect(hx - hr, hy - hr, 2 * hr, 2 * hr); ctx.restore(); } }
    // 淡淡的经纬线，帮眼睛读出形状
    ctx.strokeStyle = 'rgba(255,240,220,0.09)'; ctx.lineWidth = 0.6; ctx.beginPath();
    for (const f of Q) { if (f.i % 5 === 0) { ctx.moveTo(f.a.p[0], f.a.p[1]); ctx.lineTo(f.b.p[0], f.b.p[1]); } if (f.j % 7 === 0) { ctx.moveTo(f.a.p[0], f.a.p[1]); ctx.lineTo(f.d.p[0], f.d.p[1]); } }
    ctx.stroke();
    for (const t of tips) if (t.z <= 0) drawTip(t);
    ctx.font = '600 13px Space Grotesk, sans-serif'; ctx.textAlign = 'center';
    for (const t of tips) if (t.s > 0) { const q1 = t.q1, k = t.k; label(ctx, names[k] + (c.p ? ` (p=${c.p[k].toFixed(2)})` : ''), clamp(q1[0] + (q1[0] > w / 2 ? 28 : -28), 34, w - 34), clamp(q1[1] + 4, 14, h - 44), `rgb(${RGB[k].map((x) => Math.round(x + (255 - x) * 0.35)).join(',')})`); }
    // 体积条和读数
    const vmin = -200, vmax = 10, u = clamp((c.lnV - vmin) / (vmax - vmin), 0, 1), bx = 14, by = h - 22, bw = w - 28;
    const rr = (x, yy, ww, hh) => { const r = hh / 2; ctx.beginPath(); ctx.moveTo(x + r, yy); ctx.lineTo(x + ww - r, yy); ctx.arc(x + ww - r, yy + r, r, -Math.PI / 2, Math.PI / 2); ctx.lineTo(x + r, yy + hh); ctx.arc(x + r, yy + r, r, Math.PI / 2, Math.PI * 1.5); ctx.closePath(); };
    rr(bx, by, bw, 8); ctx.fillStyle = 'rgba(152,164,199,0.16)'; ctx.fill(); ctx.strokeStyle = 'rgba(200,210,240,0.18)'; ctx.lineWidth = 1; ctx.stroke();
    if (u > 0.002) { const gr = ctx.createLinearGradient(bx, 0, bx + bw, 0); gr.addColorStop(0, 'rgba(140,90,200,0.9)'); gr.addColorStop(1, `rgb(${GOLD})`); ctx.save(); ctx.shadowColor = `rgba(${GOLD},0.8)`; ctx.shadowBlur = 10; rr(bx, by, Math.max(8, bw * u), 8); ctx.fillStyle = gr; ctx.fill(); ctx.restore(); }
    ctx.font = '11px Space Grotesk, sans-serif'; ctx.textAlign = 'left'; const big = Math.max(...sh.map(Math.abs)) > 0.05; label(ctx, big ? `体积 ln V = ${c.lnV.toFixed(1)}；各轴偏离平均的对数 ${sh.map((s) => (s > 0 ? '+' : '') + s.toFixed(1)).join(' / ')}（画时压缩）` : `体积 ln V = ${c.lnV.toFixed(1)}；三根轴等长（各向同性）`, 14, h - 28, 'rgba(214,222,245,0.9)');
    if (c.wall >= 0) { ctx.font = '600 13px Space Grotesk, sans-serif'; ctx.textAlign = 'right'; ctx.save(); ctx.shadowColor = COL[c.wall]; ctx.shadowBlur = 8 + 8 * flash; ctx.fillStyle = `rgb(${RGB[c.wall].map((x) => Math.round(x + (255 - x) * 0.3)).join(',')})`; ctx.fillText(`${names[c.wall]} 轴撞墙：反弹！`, w - 14, 20); ctx.restore(); }
  }
  function series(end) { // 乐谱：x = ln T（离奇点的时间），三条 ln a_i
    const R = st.R, T = end === 'crunch' ? R.Tcrunch : R.Tbang; if (!T) return null; const xs = [], ya = [], yb = [], yc = [];
    for (let i = 0; i < R.y.length; i += 2) { const t = T[i]; if (!(t > 0)) continue; const x = Math.log(t); xs.push(x); ya.push(R.y[i][0]); yb.push(R.y[i][1]); yc.push(R.y[i][2]); }
    return { xs, ya, yb, yc, T };
  }
  function drawLog() {
    const cv = $('c-mix-log'), S = series(st.end); if (!S) { const { ctx, w, h } = fit(cv); space(ctx, w, h, 'log'); ctx.fillStyle = 'rgba(214,222,245,0.85)'; ctx.font = '13px Space Grotesk'; ctx.textAlign = 'center'; ctx.fillText(st.end === 'crunch' ? (st.R.L > 0 ? '这一端没有大坍缩（Λ 把它抹平了，永远膨胀）' : '这一端在算到的范围里没到奇点') : '这一端在算到的范围里没到奇点', w / 2, h / 2); return; }
    const c = cur(), xcur = Math.log(st.end === 'crunch' ? c.Tc : c.Tb);
    let xmin = Math.min(...S.xs), xmax = Math.max(...S.xs), ymin = Math.min(...S.ya, ...S.yb, ...S.yc), ymax = Math.max(...S.ya, ...S.yb, ...S.yc);
    xmin = Math.max(xmin, xmax - 320); ymin = Math.max(ymin, -260);
    const ep = st.end === 'crunch' ? st.R.epochsCrunch : st.R.epochs;
    const g = chart(cv, { xmin, xmax, ymin: ymin - 5, ymax: ymax + 5, xlabel: st.end === 'crunch' ? 'ln T（离大坍缩还有多久；往左是未来）' : 'ln T（从大爆炸算起）', ylabel: 'ln a, ln b, ln c', padL: 48,
      series: [{ xs: S.xs, ys: S.ya, color: CSS('--coral') }, { xs: S.xs, ys: S.yb, color: CSS('--teal') }, { xs: S.xs, ys: S.yc, color: CSS('--violet') }],
      vlines: ep.map((e, k) => ({ x: e.lnt0, color: 'rgba(152,164,199,0.35)', label: `u=${sig(e.u, 3)}` })),
      marks: isFinite(xcur) ? [{ x: xcur, y: c.y[0], color: CSS('--gold') }, { x: xcur, y: c.y[1], color: CSS('--gold') }, { x: xcur, y: c.y[2], color: CSS('--gold') }] : [] });
    if (!g) return; // 外观：同一批点再叠一层辉光、当前时刻发光，图后面垫深空背景
    const ctx = cv.getContext('2d'), D = ctx.getTransform().a || 1, w = cv.width / D, h = cv.height / D;
    ctx.save(); ctx.beginPath(); ctx.rect(g.padL, g.padT, g.pw, g.ph); ctx.clip(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const [ys, col] of [[S.ya, CSS('--coral')], [S.yb, CSS('--teal')], [S.yc, CSS('--violet')]]) { ctx.strokeStyle = col; ctx.beginPath(); let pen = false; for (let i = 0; i < S.xs.length; i++) { if (S.xs[i] < xmin) { pen = false; continue; } const px = g.X(S.xs[i]), py = g.Y(ys[i]); if (!pen) { ctx.moveTo(px, py); pen = true; } else ctx.lineTo(px, py); } for (const [lw, a] of [[8, 0.07], [4.5, 0.14], [2.6, 0.22]]) { ctx.lineWidth = lw; ctx.globalAlpha = a; ctx.stroke(); } }
    ctx.globalAlpha = 1;
    if (isFinite(xcur)) { const gc = rgbOf(CSS('--gold') || '#f2c14e'), xx = g.X(xcur); const band = ctx.createLinearGradient(xx - 10, 0, xx + 10, 0); band.addColorStop(0, `rgba(${gc},0)`); band.addColorStop(0.5, `rgba(${gc},0.16)`); band.addColorStop(1, `rgba(${gc},0)`); ctx.fillStyle = band; ctx.fillRect(xx - 10, g.padT, 20, g.ph); for (let k = 0; k < 3; k++) { const yy = g.Y(c.y[k]), rg = ctx.createRadialGradient(xx, yy, 0, xx, yy, 14); rg.addColorStop(0, `rgba(${gc},0.7)`); rg.addColorStop(1, `rgba(${gc},0)`); ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(xx, yy, 14, 0, Math.PI * 2); ctx.fill(); } }
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'destination-over'; space(ctx, w, h, 'log'); ctx.restore();
  }
  // Kasner 圆：p 在 Σp = 1 平面上的坐标
  const E1 = [2 / Math.sqrt(6), -1 / Math.sqrt(6), -1 / Math.sqrt(6)], E2 = [0, 1 / Math.sqrt(2), -1 / Math.sqrt(2)];
  function drawKasner() {
    const cv = $('c-mix-kasner'), { ctx, w, h } = fit(cv); space(ctx, w, h, 'kasner');
    const R0 = Math.min(w, h) * 0.36, cx = w / 2, cy = h / 2 + 6, sc = R0 / Math.sqrt(2 / 3), X = (p) => cx + sc * (p[0] * E1[0] + p[1] * E1[1] + p[2] * E1[2]), Y = (p) => cy - sc * (p[0] * E2[0] + p[1] * E2[1] + p[2] * E2[2]);
    const disk = ctx.createRadialGradient(cx - R0 * 0.3, cy - R0 * 0.3, 0, cx, cy, R0); disk.addColorStop(0, 'rgba(110,130,210,0.14)'); disk.addColorStop(1, 'rgba(60,80,150,0.03)'); ctx.fillStyle = disk; ctx.beginPath(); ctx.arc(cx, cy, R0, 0, Math.PI * 2); ctx.fill();
    glowStroke(ctx, () => { ctx.beginPath(); ctx.arc(cx, cy, R0, 0, Math.PI * 2); }, 'rgba(200,215,255,0.85)', 1.4, 1);
    ctx.font = '11px Space Grotesk, sans-serif'; ctx.textAlign = 'center';
    for (const [p, lab] of [[[1, 0, 0], w < 420 ? '(1,0,0)' : 'p = (1,0,0)：只有 a 在变'], [[0, 1, 0], '(0,1,0)'], [[0, 0, 1], '(0,0,1)']]) { glowDot(ctx, X(p), Y(p), 2.6, [235, 240, 255], 0.7); label(ctx, lab, X(p), Y(p) + (p[2] ? -8 : 14), 'rgba(214,222,245,0.9)'); }
    label(ctx, '圆上 = Kasner 时代；圆内 = 反弹中', cx, h - 6, 'rgba(214,222,245,0.85)');
    // 轨迹：按时代上色（靠奇点一端）
    const R = st.R, ep = st.end === 'crunch' ? R.epochsCrunch : R.epochs, end = st.end; const COLS = [CSS('--coral'), CSS('--teal'), CSS('--violet'), CSS('--gold'), '#ff9f6f', '#8fd65a', '#6fb5ff', '#ffd1dc'];
    for (let k = 0; k + 1 < ep.length; k++) { // 反弹：两个时代之间的轨迹穿过圆内（引擎算出的指数，按原样画）
      const a = ep[k], b = ep[k + 1], lo = Math.min(a.iEnd, b.iEnd), hi = Math.max(a.iStart, b.iStart); if (!(hi > lo)) continue; const stp = Math.max(1, Math.floor((hi - lo) / 160));
      glowStroke(ctx, () => { ctx.beginPath(); let pen = false; for (let i = lo; i <= hi; i += stp) { const p = MIXMASTER.exponents(R, i, end); if (!p || !p.every(isFinite)) { pen = false; continue; } if (!pen) { ctx.moveTo(X(p), Y(p)); pen = true; } else ctx.lineTo(X(p), Y(p)); } }, 'rgba(225,232,255,0.32)', 1, 0.6);
    }
    ep.forEach((e, k) => { const col = COLS[k % COLS.length]; glowStroke(ctx, () => { ctx.beginPath(); let pen = false; for (let i = e.iStart; i <= e.iEnd; i += 3) { const p = MIXMASTER.exponents(R, i, end); if (!p) continue; if (!pen) { ctx.moveTo(X(p), Y(p)); pen = true; } else ctx.lineTo(X(p), Y(p)); } }, col, 1.8, 0.9); });
    ep.forEach((e, k) => { const pm = e.p; glowDot(ctx, X(pm), Y(pm), 3.6, rgbOf(COLS[k % COLS.length]), 0.75); ctx.font = '10px JetBrains Mono, monospace'; label(ctx, String(k + 1), X(pm) + 8, Y(pm) - 6, '#f4f6ff'); });
    // 当前点（速度指数）
    const c = cur(); if (c.p) { const g = rgbOf(CSS('--gold') || '#f2c14e'); glowDot(ctx, X(c.p), Y(c.p), 5, g, 0.9); ctx.strokeStyle = 'rgba(26,18,0,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(X(c.p), Y(c.p), 5, 0, Math.PI * 2); ctx.stroke(); }
  }
  function epochTable() {
    const R = st.R, end = st.end, ep = (end === 'crunch' ? R.epochsCrunch : R.epochs).slice().reverse(); // 从起点往奇点方向
    if (!ep.length) { $('mix-epochs').innerHTML = '这一端没有找到 Kasner 时代。'; return; }
    const truncated = end === 'crunch' ? R.futStop === 'singularity' : R.pastStop === 'singularity'; let bad = 0, sens = false;
    let html = `<div style="color:var(--ink);font-weight:600;margin-bottom:4px">${end === 'crunch' ? '往大坍缩走' : '往大爆炸走'}，一个时代接一个（圆上的编号 ${ep.length} → 1）：</div><div class="mix-tbl"><table style="border-collapse:collapse;width:100%"><tr style="color:var(--dim)"><td>#</td><td>方程算出的 u</td><td>BKL 规则预言</td><td>p₁, p₂, p₃</td><td>跨 ln T</td></tr>`;
    let prev = null;
    ep.forEach((e, k) => { const last = k === ep.length - 1; let okk = '', pred = '—'; if (prev !== null) { const pr = MIXMASTER.bklMap(prev), tol = 0.05 + (prev < 2 ? 0.01 / (prev - 1) : 0); pred = sig(pr, 3); const ok = Math.abs(pr - e.u) / e.u < tol; okk = ok ? ' ✓' : ' ✗'; if (!ok) bad++; if (prev < 1.2) sens = true; } html += `<tr><td class="mono">${ep.length - k}</td><td class="mono" style="color:var(--ink)">${sig(e.u, 3)}</td><td class="mono">${pred}${okk}</td><td class="mono">${e.p.map((v) => v.toFixed(2)).join(', ')}</td><td class="mono">${last && truncated ? '≥ ' : ''}${(e.lnt1 - e.lnt0).toFixed(0)}</td></tr>`; prev = e.u; });
    html += '</table></div>';
    const notes = []; if (truncated) notes.push('最后一行的时代还没结束：算到体积 e⁻⁶⁵⁰ 就停了，所以写 ≥'); if (sens) notes.push('u 接近 1 时规则 1/(u−1) 对 u 的小误差极敏感，预言的容差相应放宽'); if (bad) notes.push(`✗ 是方程和规则差得超过容差的地方：${R.M > 0 || R.L > 0 ? '离奇点还不够近时尘埃或 Λ 还在起作用，' : ''}反弹之间的过渡段也可能混进来`);
    if (notes.length) html += `<div class="note" style="margin-top:4px">${notes.join('；')}。</div>`;
    if (st.chaos) html += st.chaos;
    $('mix-epochs').innerHTML = html;
  }
  function cards() {
    const R = st.R, K = [], life = R.tCrunch - R.tBang; let vmax = -Infinity; for (const y of R.y) vmax = Math.max(vmax, y[0] + y[1] + y[2]);
    K.push(['gold', '一生', isFinite(life) ? sig(life, 3) + '（G = c = 1 的单位）' : (R.Tbang ? '永远膨胀' : '—'), R.Tcrunch ? '从大爆炸到大坍缩' + (R.pastApprox || R.futApprox ? '（各向同性的尘埃在 τ 上走不到奇点：体积缩到 e⁻¹⁵ 以下就按剩余时间可忽略截断）' : '') : (R.L > 0 ? 'Λ 赢了：各向异性被抹平，走向 de Sitter' : '算到的范围里没到奇点')]);
    K.push(['teal', '最大体积 ln V', vmax.toFixed(2), R.M > 0 ? '尘埃越多，膨胀得越大' : '真空：曲率自己把它拉回来']);
    K.push(['violet', 'Kasner 时代数', `${R.epochs.length} / ${R.epochsCrunch.length}`, R.epochs.length + R.epochsCrunch.length ? '大爆炸一端 / 大坍缩一端（算到体积 e⁻⁶⁵⁰；只数跨 ln T > 5 的）' : (R.M > 0 && (R.pastApprox || R.futApprox) ? '各向同性：没有剪切就没有 Kasner 时代，直接压回奇点' : '算到的范围里没有找到')]);
    $('mix-cards').innerHTML = K.map(([c, k, v, i]) => `<div class="k ${c}"><small>${k}</small><b class="mono" style="font-size:15px">${v}</b><i>${i}</i></div>`).join('');
  }
  // ---- 交互 ----
  const chips = $('mix-presets'); for (const p of PRESETS) { const b = document.createElement('button'); b.className = 'chip'; b.dataset.id = p.id; b.innerHTML = `${p.name}<small>${p.sub}</small>`; b.addEventListener('click', () => { Object.assign(P, p.p); sync(); solveNow(); }); chips.appendChild(b); }
  for (const r of document.querySelectorAll('input[name=mix-mode]')) r.addEventListener('change', () => { if (r.checked) { P.mode = r.value; labels(); solveSoon(); } });
  const bind = (id, fn) => $(id).addEventListener('input', () => { fn(+$(id).value); labels(); solveSoon(); });
  bind('mix-u', (v) => { P.u = v; }); bind('mix-shear', (v) => { P.shear = v; }); bind('mix-chi', (v) => { P.chi = v; }); bind('mix-a0', (v) => { P.a0 = Math.pow(10, v); }); bind('mix-M', (v) => { P.M = v; }); bind('mix-L', (v) => { P.L = v; });
  $('mix-s').addEventListener('input', () => { st.i = +$('mix-s').value; st.playing = false; $('mix-play').textContent = '▶ 播放'; render(); });
  $('mix-end').addEventListener('change', () => { st.end = $('mix-end').value; render(); });
  $('mix-play').addEventListener('click', () => { st.playing = !st.playing; $('mix-play').textContent = st.playing ? '⏸ 暂停' : '▶ 播放'; if (st.playing) { if (st.i >= st.R.y.length - 1) st.i = 0; st.last = 0; st.raf = requestAnimationFrame(tick); } });
  function tick(now) { if (!st.playing || G.current !== 'mix') { st.playing = false; $('mix-play').textContent = '▶ 播放'; return; } const dt = st.last ? (now - st.last) / 1000 : 0; st.last = now; st.i += Math.round(dt * st.R.y.length / 12); if (st.i >= st.R.y.length - 1) { st.i = st.R.y.length - 1; st.playing = false; $('mix-play').textContent = '▶ 播放'; } $('mix-s').value = st.i; drawShape(); hud(); if (Math.floor(now / 250) !== Math.floor((now - dt * 1000) / 250)) { drawLog(); drawKasner(); } if (st.playing) st.raf = requestAnimationFrame(tick); }
  $('mix-next').addEventListener('click', () => { const nx = st.bounds.find((b) => b > st.i + 5); if (nx === undefined) { toast('往后没有反弹了：这一端已经算到头'); return; } st.i = nx; $('mix-s').value = st.i; st.playing = false; $('mix-play').textContent = '▶ 播放'; render(); });
  $('mix-chaos').addEventListener('click', () => {
    const q = params(); if (P.mode === 'kasner') q.u = P.u * (1 + 1e-6); else q.chi = P.chi + 1e-6; const R2 = MIXMASTER.solve(q); if (!R2) return;
    const a = st.R.epochs.slice().reverse().map((e) => e.u), b = R2.epochs.slice().reverse().map((e) => e.u); let k = 0; while (k < a.length && k < b.length && Math.abs(a[k] - b[k]) / a[k] < 0.03) k++;
    const fmt = (arr, k) => arr.map((u, i) => (i >= k ? `<b style="color:var(--coral)">${sig(u, 4)}</b>` : sig(u, 4))).join(' → ');
    // 方程只能算到体积 e⁻⁶⁵⁰；再往下按 BKL 规则外推，看两条序列什么时候分开
    const ext = (u0, n) => { const out = []; let u = u0; for (let i = 0; i < n; i++) { out.push(u); u = MIXMASTER.bklMap(u); if (!isFinite(u) || u > 1e6) break; } return out; };
    const ea = ext(a.length ? a[0] : P.u, 14), eb = ext(b.length ? b[0] : q.u, 14); let m = 0; while (m < ea.length && m < eb.length && Math.abs(ea[m] - eb[m]) / ea[m] < 0.03) m++;
    st.chaos = `<div style="margin-top:8px;color:var(--ink)">混沌检验（往大爆炸走的 u 序列）：</div><div class="mono">方程 · 原来：${fmt(a, k)}</div><div class="mono">方程 · u×(1+10⁻⁶)：${fmt(b, k)}</div><div>${k < Math.min(a.length, b.length) ? `第 ${k + 1} 个时代起分道扬镳。` : '方程算到的这几个时代还没分开（体积已缩到 e⁻⁶⁵⁰）；按 BKL 规则继续跳：'}</div><div class="mono">规则 · 原来：${fmt(ea, m)}</div><div class="mono">规则 · 微扰：${fmt(eb, m)}</div><div>${m < Math.min(ea.length, eb.length) ? `第 ${m + 1} 个时代起分道扬镳：10⁻⁶ 的差别，${m} 次反弹后就放大成完全不同的宇宙。` : '连分数的前十几位一样，再往后才分开。'}</div>`;
    $('mix-chaos-out').innerHTML = '结果写在下面 ③ 的时代表底下 ↓'; epochTable(); const tb = $('mix-epochs'); if (tb && tb.scrollIntoView) tb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  const cv = $('c-mix-shape');
  cv.addEventListener('pointerdown', (e) => { st.drag = { x: e.clientX, y: e.clientY, yaw: st.yaw, pitch: st.pitch }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => { if (!st.drag) return; st.yaw = st.drag.yaw + (e.clientX - st.drag.x) * 0.01; st.pitch = clamp(st.drag.pitch + (e.clientY - st.drag.y) * 0.01, -1.4, 1.4); drawShape(); });
  cv.addEventListener('pointerup', () => { st.drag = null; }); cv.addEventListener('pointercancel', () => { st.drag = null; }); cv.style.touchAction = 'none';
  window.addEventListener('resize', () => { if (G.current === 'mix') render(); });
  function enter() { if (!st.R) { sync(); solveNow(); } else render(); }
  function leave() { st.playing = false; $('mix-play').textContent = '▶ 播放'; }
  window.GENESIS_HALLS = window.GENESIS_HALLS || []; window.GENESIS_HALLS.push((hall) => { G.current = hall; if (hall === 'mix') enter(); else leave(); });
})();
