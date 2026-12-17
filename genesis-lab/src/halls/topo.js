// Copyright (c) 2026 Zechen Bian. All rights reserved. 版权所有，保留所有权利。
// Not open source. See LICENSE at the repository root. 非开源，详见仓库根目录 LICENSE。
// 多连通宇宙展区的页面逻辑：引擎在 topo.js；这里管胞腔与鬼像、CMB 天图与匹配圆、低阶多极扫描。
(function () {
  const G = window.GENESIS, $ = G.$, chart = G.chart, fit = G.fit, sig = G.sig, CSS = G.CSS, gyr = G.gyr, toast = G.toast;
  const W = 360, H = 180, BIG = 60; // 天图分辨率；非周期方向的"无限"胞腔边长
  const st = { L: 1.2, shape: 't3', seed: 7, F: null, sky: null, mean: 0, circles: [], hoverC: -1, hoverG: null, pinC: false, pinG: false, showC: 'some', gal: null, img: null, timer: null, scan: null, scanning: false, zchi: null };
  const SHOW_N = 24; // 默认只画最大的这么多对圆
  const PAL = ['#f2c14e', '#5fe0cf', '#ff6f87', '#b08cff', '#8fd65a', '#ff9f6f', '#6fb5ff', '#ffd1dc', '#d9a066', '#7fffd4'];
  const PRESETS = [{ id: 'small', name: '小环面', sub: 'L = 0.7χ：鬼像满天、大圆对', L: 0.7, shape: 't3' }, { id: 'mid', name: '中等', sub: 'L = 1.2χ：九对圆', L: 1.2, shape: 't3' }, { id: 'planck', name: 'Planck 的边界', sub: 'L = 1.9χ：圆只剩 18°', L: 1.9, shape: 't3' }, { id: 'big', name: '比视界大', sub: 'L = 2.4χ：什么都看不出', L: 2.4, shape: 't3' }, { id: 'slab', name: '板', sub: '只有一个方向周期', L: 0.9, shape: 'slab' }];
  function Lvec() { return st.shape === 't3' ? [st.L, st.L, st.L] : (st.shape === 'chimney' ? [st.L, st.L, BIG] : [st.L, BIG, BIG]); }
  // χ(z) 表：把以 χ_LSS 为单位的共动距离换成红移和回看时间（Planck 宇宙）
  function zchi() {
    if (st.zchi) return st.zchi; const m = COSMO.norm(COSMO.FIDUCIAL), T = COSMO.chiTable(m, 1100, 6000), R = COSMO.solve(COSMO.FIDUCIAL), chiLSS = COSMO.chiAt(T, 1090); const zs = [], cs = [], tl = [];
    for (let i = 0; i <= 400; i++) { const z = Math.pow(1090, i / 400) - 1; const c = COSMO.chiAt(T, z) / chiLSS; zs.push(z); cs.push(c); tl.push(-COSMO.tOfA(R, 1 / (1 + z)) * COSMO.GYR / m.H0); }
    return (st.zchi = { zs, cs, tl, chiGpc: chiLSS * COSMO.CKMS / m.H0 / 1000, age: R.age * COSMO.GYR / m.H0 });
  }
  function lookback(d) { const Z = zchi(); if (d >= 1) return { z: 1090, t: Z.age }; let i = 0; while (i < Z.cs.length - 1 && Z.cs[i + 1] < d) i++; const u = (d - Z.cs[i]) / (Z.cs[i + 1] - Z.cs[i] || 1); return { z: Z.zs[i] + (Z.zs[i + 1] - Z.zs[i]) * u, t: Z.tl[i] + (Z.tl[i + 1] - Z.tl[i]) * u }; }
  function galaxies() { if (st.gal) return st.gal; const r = TOPO.mulberry32(11); st.gal = []; for (let i = 0; i < 9; i++) st.gal.push({ x: (r() - 0.5) * 0.9, y: (r() - 0.5) * 0.9, c: PAL[i % PAL.length], name: '星系 ' + String.fromCharCode(65 + i) }); return st.gal; }
  function build() { st.F = TOPO.field(Lvec(), 64, st.seed); st.sky = TOPO.sky(st.F, W, H); st.mean = TOPO.removeDipole(st.sky, W, H).mean; st.circles = TOPO.circles(Lvec()); st.hoverC = -1; st.pinC = false; st.img = null; render(); }
  function labels() { $('topo-v-L').textContent = st.L.toFixed(2) + ' χ'; for (const b of document.querySelectorAll('#topo-presets .chip')) { const p = PRESETS.find((q) => q.id === b.dataset.id); b.classList.toggle('on', !!p && Math.abs(p.L - st.L) < 1e-9 && p.shape === st.shape); } }
  function render() { drawCell(); drawSky(); drawMatch(); drawCl(); cards(); }
  // ---- 画面风格：深空背景、发光精灵（只改画法，数值不变） ----
  const DPR = Math.min(2, window.devicePixelRatio || 1), FX = { bg: {}, spr: {}, t0: performance.now(), raf: 0 };
  function hexRGB(c) { const m = /^#?([0-9a-f]{6})$/i.exec(String(c).trim()); if (!m) return [242, 193, 78]; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function spaceBG(w, h) { // 缓存：星空 + 星云 + 暗角
    const key = w + 'x' + h; if (FX.bg[key]) return FX.bg[key]; const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * DPR)); c.height = Math.max(1, Math.round(h * DPR)); const g = c.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, 0, 0);
    const bg = g.createRadialGradient(w * 0.5, h * 0.45, 0, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.6); bg.addColorStop(0, '#0d1430'); bg.addColorStop(0.55, '#070b1c'); bg.addColorStop(1, '#02030a'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const r = TOPO.mulberry32(97); for (const [x, y, rr, col] of [[0.22, 0.3, 0.5, '90,70,170'], [0.78, 0.72, 0.45, '40,110,150'], [0.65, 0.2, 0.3, '150,60,110']]) { const ng = g.createRadialGradient(x * w, y * h, 0, x * w, y * h, rr * Math.max(w, h)); ng.addColorStop(0, `rgba(${col},0.13)`); ng.addColorStop(1, `rgba(${col},0)`); g.fillStyle = ng; g.fillRect(0, 0, w, h); }
    const n = Math.round(w * h / 900); for (let i = 0; i < n; i++) { const x = r() * w, y = r() * h, m = r(), a = 0.15 + 0.55 * m * m; g.fillStyle = `rgba(${r() < 0.3 ? '255,226,200' : (r() < 0.5 ? '200,220,255' : '235,238,250')},${a})`; g.fillRect(x, y, m > 0.92 ? 1.6 : 1, m > 0.92 ? 1.6 : 1); }
    const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.58); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.65)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
    if (Object.keys(FX.bg).length > 6) FX.bg = {}; FX.bg[key] = c; return c;
  }
  function sprite(col) { // 预渲染的发光星系：核心 + 旋臂状椭圆光晕
    if (FX.spr[col]) return FX.spr[col]; const S = 64, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), [R, Gc, B] = hexRGB(col);
    const halo = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); halo.addColorStop(0, `rgba(${R},${Gc},${B},0.85)`); halo.addColorStop(0.18, `rgba(${R},${Gc},${B},0.45)`); halo.addColorStop(0.5, `rgba(${R},${Gc},${B},0.1)`); halo.addColorStop(1, `rgba(${R},${Gc},${B},0)`); g.fillStyle = halo; g.fillRect(0, 0, S, S);
    g.save(); g.translate(S / 2, S / 2); g.rotate(-0.5); g.scale(1, 0.38); const disk = g.createRadialGradient(0, 0, 0, 0, 0, S * 0.36); disk.addColorStop(0, 'rgba(255,255,255,0.9)'); disk.addColorStop(0.25, `rgba(${R},${Gc},${B},0.55)`); disk.addColorStop(1, `rgba(${R},${Gc},${B},0)`); g.fillStyle = disk; g.beginPath(); g.arc(0, 0, S * 0.36, 0, Math.PI * 2); g.fill(); g.restore();
    const core = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, 5); core.addColorStop(0, 'rgba(255,255,255,1)'); core.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = core; g.fillRect(0, 0, S, S);
    return (FX.spr[col] = c);
  }
  function glowLine(ctx, col, width, blur, fn) { ctx.save(); ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = blur; ctx.lineWidth = width * 2.4; ctx.globalAlpha *= 0.28; fn(); ctx.restore(); ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = width; ctx.shadowColor = col; ctx.shadowBlur = blur * 0.5; fn(); ctx.restore(); }
  function label(ctx, txt, x, y, align, col) { ctx.save(); ctx.textAlign = align; ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 4; ctx.fillStyle = col || 'rgba(233,237,249,0.92)'; ctx.fillText(txt, x, y); ctx.restore(); }
  function loop() { // 只在本展区可见时跑：轻微的呼吸光
    FX.raf = 0; if (G.current !== 'topo' || document.hidden) return; const cv = $('c-topo-cell'); if (!cv || !cv.offsetParent) return; drawCell(); FX.raf = requestAnimationFrame(() => setTimeout(loop, 50));
  }
  function kick() { if (!FX.raf && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) FX.raf = requestAnimationFrame(loop); }
  // ① 胞腔与鬼像（二维：用 x、y 的周期）
  function drawCell() {
    const cv = $('c-topo-cell'), { ctx, w, h } = fit(cv); ctx.drawImage(spaceBG(w, h), 0, 0, w, h);
    const Lx = st.L, Ly = st.shape === 'slab' ? BIG : st.L, sc = Math.min(w, h) * 0.46, cx = w / 2, cy = h / 2, X = (x) => cx + x * sc, Y = (y) => cy - y * sc;
    const gal = galaxies(), gh = TOPO.ghosts(gal, [Lx, Ly], 1); st.ghosts = gh;
    const t = (performance.now() - FX.t0) / 1000, pulse = 0.5 + 0.5 * Math.sin(t * 1.6);
    // 镜厅：越远的胞腔越暗（深度感）
    const imax = Math.ceil(1.2 / Lx) + 1;
    if (st.shape !== 'slab') { for (let i = -imax; i <= imax; i++) for (let j = -imax; j <= imax; j++) { if (!i && !j) continue; const x0 = (i - 0.5) * Lx, y0 = (j + 0.5) * Ly; if (Math.abs(i * Lx) > 1.8 || Math.abs(j * Ly) > 1.8) continue; const dd = Math.hypot(i, j) * Lx; ctx.fillStyle = `rgba(120,140,255,${(0.06 / (1 + dd * 2)).toFixed(3)})`; ctx.fillRect(X(x0) + 2, Y(y0) + 2, Lx * sc - 4, Ly * sc - 4); } }
    else for (let i = -imax; i <= imax; i++) { if (!i || Math.abs(i * Lx) > 1.8) continue; ctx.fillStyle = `rgba(120,140,255,${(0.06 / (1 + Math.abs(i) * Lx * 2)).toFixed(3)})`; ctx.fillRect(X((i - 0.5) * Lx) + 2, 0, Lx * sc - 4, h); }
    // 胞腔网格：发光的镜面边
    const grid = () => { ctx.beginPath(); for (let i = -imax; i <= imax; i++) { const x = (i + 0.5) * Lx; if (Math.abs(x) > 1.25) continue; ctx.moveTo(X(x), 0); ctx.lineTo(X(x), h); } if (st.shape !== 'slab') for (let j = -imax; j <= imax; j++) { const y = (j + 0.5) * Ly; if (Math.abs(y) > 1.25) continue; ctx.moveTo(0, Y(y)); ctx.lineTo(w, Y(y)); } ctx.stroke(); };
    glowLine(ctx, 'rgba(130,160,255,0.55)', 1, 8, grid);
    // 视界：最后散射面
    const hz = ctx.createRadialGradient(cx, cy, sc * 0.92, cx, cy, sc * 1.08); hz.addColorStop(0, 'rgba(255,190,140,0)'); hz.addColorStop(0.5, 'rgba(255,170,120,0.10)'); hz.addColorStop(1, 'rgba(255,170,120,0)'); ctx.fillStyle = hz; ctx.beginPath(); ctx.arc(cx, cy, sc * 1.08, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.setLineDash([5, 5]); glowLine(ctx, 'rgba(255,214,180,0.75)', 1.2, 10, () => { ctx.beginPath(); ctx.arc(cx, cy, sc, 0, Math.PI * 2); ctx.stroke(); }); ctx.restore();
    // 基本胞腔：金色发光边
    const gold = CSS('--gold') || '#f2c14e', cw = Lx * sc, chh = Math.min(Ly, 3) * sc; const inner = ctx.createLinearGradient(X(-Lx / 2), Y(Ly / 2), X(Lx / 2), Y(Ly / 2) + chh); inner.addColorStop(0, 'rgba(242,193,78,0.10)'); inner.addColorStop(1, 'rgba(242,193,78,0.02)'); ctx.fillStyle = inner; ctx.fillRect(X(-Lx / 2), Y(Ly / 2), cw, chh);
    glowLine(ctx, gold, 2, 14 + 8 * pulse, () => ctx.strokeRect(X(-Lx / 2), Y(Ly / 2), cw, chh));
    // 像：发光精灵，越远越小越暗（像越远越老）
    const hovName = st.hoverG; ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const q of gh) { const on = hovName === q.g.name; const fade = q.direct ? 1 : Math.max(0.28, 1 - 0.6 * (q.d || 0)); const s = (q.direct ? 30 : 22 * (0.65 + 0.35 * fade)) * (on ? 1.25 + 0.1 * pulse : 1); ctx.globalAlpha = (hovName && !on ? 0.22 : 1) * fade; ctx.drawImage(sprite(q.g.c), X(q.x) - s / 2, Y(q.y) - s / 2, s, s); }
    ctx.restore();
    for (const q of gh) { const on = hovName === q.g.name; ctx.globalAlpha = hovName && !on ? 0.25 : 1; if (q.direct) { ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(X(q.x), Y(q.y), 7.5, 0, Math.PI * 2); ctx.stroke(); } if (on) { ctx.save(); ctx.setLineDash([2, 3]); glowLine(ctx, q.g.c, 1, 6, () => { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(X(q.x), Y(q.y)); ctx.stroke(); }); ctx.restore(); } }
    ctx.globalAlpha = 1;
    const me = ctx.createRadialGradient(cx, cy, 0, cx, cy, 12); me.addColorStop(0, 'rgba(255,255,255,1)'); me.addColorStop(0.35, 'rgba(200,230,255,0.7)'); me.addColorStop(1, 'rgba(200,230,255,0)'); ctx.fillStyle = me; ctx.beginPath(); ctx.arc(cx, cy, 12, 0, Math.PI * 2); ctx.fill();
    ctx.font = '600 12px Space Grotesk, sans-serif'; label(ctx, '你', cx, cy - 12, 'center', '#fff');
    ctx.font = '11px Space Grotesk, sans-serif'; ctx.textAlign = 'left'; const cap = w < 420 ? `金框 = 胞腔 L = ${st.L.toFixed(2)}χ　大点本尊，小点鬼像` : `金框 = 基本胞腔 L = ${st.L.toFixed(2)}χ　虚线圆 = 最后散射面（χ）　大点 = 本尊，小点 = 鬼像`; ctx.fillStyle = 'rgba(4,6,16,0.72)'; ctx.fillRect(6, h - 22, ctx.measureText(cap).width + 8, 16); label(ctx, cap, 10, h - 10, 'left', 'rgba(214,222,245,0.92)');
    label(ctx, `圆内共 ${gh.length} 个像 / ${gal.length} 个星系`, w - 10, 14, 'right', 'rgba(214,222,245,0.92)');
    kick();
  }
  // ② 天图
  function cmap(v) { // v ∈ [-1,1]：深蓝 → 青 → 近白 → 橙 → 深红（类 Planck 配色）
    const S = [[-1, 8, 20, 90], [-0.6, 20, 80, 200], [-0.25, 70, 190, 235], [0, 236, 234, 222], [0.25, 252, 190, 90], [0.6, 228, 90, 40], [1, 120, 10, 20]];
    for (let i = 1; i < S.length; i++) if (v <= S[i][0]) { const a = S[i - 1], b = S[i], u = (v - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u]; } return [120, 10, 20];
  }
  function drawSky() {
    const cv = $('c-topo-sky'), { ctx, w, h } = fit(cv); ctx.drawImage(spaceBG(w, h), 0, 0, w, h);
    if (!st.img) { st.img = document.createElement('canvas'); st.img.width = W; st.img.height = H; const ic = st.img.getContext('2d'), im = ic.createImageData(W, H), d = im.data; for (let p = 0; p < W * H; p++) { const v = Math.max(-1, Math.min(1, st.sky[p] / 2.2)); const o = p * 4, c = cmap(v); d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; } ic.putImageData(im, 0, 0); }
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(st.img, 0, 0, w, h);
    // 球面感：两极轻微压暗（limb），赤道一道柔光（不改像素位置）
    const lg = ctx.createLinearGradient(0, 0, 0, h); lg.addColorStop(0, 'rgba(2,3,12,0.42)'); lg.addColorStop(0.14, 'rgba(2,3,12,0.08)'); lg.addColorStop(0.5, 'rgba(255,255,255,0.05)'); lg.addColorStop(0.86, 'rgba(2,3,12,0.08)'); lg.addColorStop(1, 'rgba(2,3,12,0.42)'); ctx.fillStyle = lg; ctx.fillRect(0, 0, w, h);
    const sg = ctx.createLinearGradient(0, 0, w, 0); sg.addColorStop(0, 'rgba(2,3,12,0.30)'); sg.addColorStop(0.08, 'rgba(2,3,12,0)'); sg.addColorStop(0.92, 'rgba(2,3,12,0)'); sg.addColorStop(1, 'rgba(2,3,12,0.30)'); ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h);
    // 匹配圆：发光
    const X = (ps) => (ps + Math.PI) / (2 * Math.PI) * w, Y = (th) => th / Math.PI * h;
    const drawn = st.showC === 'all' ? st.circles.length : (st.showC === 'hover' ? 0 : Math.min(SHOW_N, st.circles.length));
    const lite = st.showC === 'all' && st.circles.length > 120; // 圆太多时省掉光晕，保持流畅
    st.circles.forEach((c, k) => { const on = st.hoverC === k; if (k >= drawn && !on) return; const col = PAL[k % PAL.length]; ctx.globalAlpha = st.hoverC >= 0 && !on ? 0.35 : 0.95; const cp = TOPO.circlePoints(c, 120);
      const path = () => { for (const arr of [cp.A, cp.B]) { ctx.beginPath(); let prev = null; for (const p of arr) { const th = Math.acos(Math.max(-1, Math.min(1, p[2]))), ps = Math.atan2(p[1], p[0]); const x = X(ps), y = Y(th); if (prev && Math.abs(x - prev) > w / 2) ctx.moveTo(x, y); else if (prev === null) ctx.moveTo(x, y); else ctx.lineTo(x, y); prev = x; } ctx.stroke(); } };
      if (lite && !on) { ctx.strokeStyle = col; ctx.lineWidth = 1.2; path(); } else { ctx.save(); ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = on ? 5 : 3; path(); ctx.restore(); glowLine(ctx, col, on ? 2.6 : 1.4, on ? 16 : 8, path); if (on) { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 0.8; path(); ctx.restore(); } } });
    ctx.globalAlpha = 1; ctx.font = '11px Space Grotesk, sans-serif'; label(ctx, 'ψ = −180°', 4, h - 6, 'left'); label(ctx, '+180°', w - 4, h - 6, 'right'); ctx.textAlign = 'left'; const lab = st.circles.length ? `${st.circles.length} 对匹配圆${drawn < st.circles.length ? `（只画了最大的 ${drawn} 对${st.showC === 'hover' ? '：指到哪对画哪对' : ''}；指到任何一对都能找到）` : '（同色一对）'}` : '没有匹配圆：胞腔比最后散射面的直径还大'; ctx.fillStyle = 'rgba(4,6,16,0.66)'; ctx.fillRect(2, 2, ctx.measureText(lab).width + 6, 14); label(ctx, lab, 4, 12, 'left');
  }
  function drawMatch() {
    const cv = $('c-topo-match'), k = st.hoverC; if (k < 0 || !st.circles[k]) { const { ctx, w, h } = fit(cv); ctx.clearRect(0, 0, w, h); ctx.fillStyle = CSS('--dim'); ctx.font = '12px Space Grotesk'; ctx.textAlign = 'center'; ctx.fillText(st.circles.length ? '指到（或点一下）一对圆：画出沿两个圆的温度' : '', w / 2, h / 2); return; }
    const c = st.circles[k], cp = TOPO.circlePoints(c, 180), xs = [], a = [], b = []; for (let i = 0; i < 180; i++) { xs.push(i * 2); a.push(TOPO.sample(st.F, cp.A[i][0], cp.A[i][1], cp.A[i][2]) - st.mean); b.push(TOPO.sample(st.F, cp.B[i][0], cp.B[i][1], cp.B[i][2]) - st.mean); }
    const ymax = Math.max(1, ...a.map(Math.abs));
    chart(cv, { xmin: 0, xmax: 360, ymin: -ymax, ymax, xlabel: `沿圆的角度 φ（圆对 ${k + 1}：平移 ${c.n.join(',')}，角半径 ${(c.alpha * 180 / Math.PI).toFixed(1)}°）`, ylabel: 'ΔT', padL: 40, series: [{ xs, ys: a, color: PAL[k % PAL.length], width: 3 }, { xs, ys: b, color: '#fff', width: 1, dash: [4, 3] }] });
  }
  function drawCl() {
    const cv = $('c-topo-cl'); if (!st.scan) { const { ctx, w, h } = fit(cv); ctx.clearRect(0, 0, w, h); ctx.fillStyle = CSS('--dim'); ctx.font = '13px Space Grotesk'; ctx.textAlign = 'center'; ctx.fillText('按"扫一遍"', w / 2, h / 2); return; }
    const S = st.scan; chart(cv, { xmin: 0.3, xmax: 4.2, ymin: 1e-3, ymax: 2, ylog: true, xlabel: 'L / χ', ylabel: 'C_ℓ（相对 L = 4）', padL: 48, series: [{ xs: S.Ls, ys: S.C2, color: CSS('--gold') }, { xs: S.Ls, ys: S.C3, color: CSS('--teal') }], vlines: [{ x: st.L, color: CSS('--coral') }] }); { const { ctx, w, h } = fit(cv); ctx.fillStyle = CSS('--coral'); ctx.font = '11px Space Grotesk'; ctx.textAlign = 'center'; ctx.fillText('当前的 L', 48 + (w - 48 - 14) * (st.L - 0.3) / (4.2 - 0.3), h - 36); }
  }
  function cards() {
    const cs = st.circles, amax = cs.length ? cs[0].alpha * 180 / Math.PI : 0, amin = cs.length ? cs[cs.length - 1].alpha * 180 / Math.PI : 0, Z = zchi();
    const excluded = cs.length && amax > 15;
    $('topo-sky-cards').innerHTML = [[excluded ? 'coral' : 'teal', 'Planck 的匹配圆搜索', cs.length ? `最大的圆对半径 ${amax.toFixed(1)}°` : '没有圆', excluded ? '半径 > 15° 的圆对 Planck 2015 都没找到：这个胞腔被排除 ✗' : (cs.length ? '圆太小，搜索看不到：还活着' : '胞腔比最后散射面直径大：拓扑看不出来')]].map(([c, k, v, i]) => `<div class="k ${c}"><small>${k}</small><b class="mono" style="font-size:15px">${v}</b><i>${i}</i></div>`).join('');
    $('topo-cards').innerHTML = [['gold', '胞腔的实际大小', `${(st.L * Z.chiGpc).toFixed(1)} Gpc`, `χ_LSS ≈ ${Z.chiGpc.toFixed(1)} Gpc（Planck 宇宙的共动距离）`], ['teal', '匹配圆对', String(cs.length), cs.length ? `角半径 ${amin.toFixed(0)}°–${amax.toFixed(0)}°` : 'L ≥ 2χ 时为零'], ['violet', '切片里的鬼像', `${st.ghosts ? st.ghosts.length : 0} 个像 / ${galaxies().length} 个星系`, st.shape === 'slab' ? `只有一个方向周期：每个星系在切片里的期望像数 ≈ 2χ/L = ${(2 / st.L).toFixed(1)}` : `每个星系在切片里的期望像数 ≈ πχ²/L² = ${(Math.PI / (st.L * st.L)).toFixed(1)}（三维里 ≈ 4πχ³/3L³ = ${(4 * Math.PI / 3 / Math.pow(st.L, 3)).toFixed(1)}）`]].map(([c, k, v, i]) => `<div class="k ${c}"><small>${k}</small><b class="mono" style="font-size:15px">${v}</b><i>${i}</i></div>`).join('');
  }
  // ---- 交互 ----
  const cell = $('c-topo-cell');
  const onCell = (ev) => { const r = cell.getBoundingClientRect(), w = r.width, h = r.height, sc = Math.min(w, h) * 0.46; const x = (ev.clientX - r.left - w / 2) / sc, y = -(ev.clientY - r.top - h / 2) / sc; let best = null; for (const q of (st.ghosts || [])) { const d = Math.hypot(q.x - x, q.y - y); if (d < 0.05 && (!best || d < best.d)) best = { q, d }; }
    const name = best ? best.q.g.name : null; if (name !== st.hoverG) { st.hoverG = name; drawCell(); if (best) { const q = best.q, all = st.ghosts.filter((z) => z.g.name === name).sort((p, s) => p.d - s.d); $('topo-ghost').innerHTML = `<b style="color:${q.g.c}">${name}</b>：圆内 ${all.length} 个像。` + all.slice(0, 6).map((z) => { const lb = lookback(z.d); return `距离 ${z.d.toFixed(2)}χ = ${(z.d * zchi().chiGpc).toFixed(1)} Gpc（z ≈ ${sig(lb.z, 2)}，${gyr(lb.t)} 前的样子${lb.z > 20 ? '——那时星系还没形成，这个像其实看不到' : ''}）${z.direct ? '【本尊】' : ''}`; }).join('；') + (all.length > 6 ? '…' : ''); } else $('topo-ghost').textContent = ''; } };
  cell.addEventListener('pointermove', (ev) => { if (ev.pointerType !== 'touch' && !st.pinG) onCell(ev); });
  cell.addEventListener('pointerdown', (ev) => { st.pinG = false; onCell(ev); st.pinG = !!st.hoverG; }); // 点一下钉住（再点空白处松开）；触屏也是这样
  cell.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'touch' || st.pinG) return; st.hoverG = null; drawCell(); $('topo-ghost').textContent = ''; });
  const skyc = $('c-topo-sky');
  const onSky = (ev) => { const r = skyc.getBoundingClientRect(); const ps = -Math.PI + (ev.clientX - r.left) / r.width * 2 * Math.PI, th = (ev.clientY - r.top) / r.height * Math.PI; const n = [Math.sin(th) * Math.cos(ps), Math.sin(th) * Math.sin(ps), Math.cos(th)]; let best = -1, bd = 0.06;
    st.circles.forEach((c, k) => { for (const s of [1, -1]) { const cosang = s * (n[0] * c.dir[0] + n[1] * c.dir[1] + n[2] * c.dir[2]); const d = Math.abs(Math.acos(Math.max(-1, Math.min(1, cosang))) - c.alpha); if (d < bd) { bd = d; best = k; } } });
    if (best !== st.hoverC) { st.hoverC = best; drawSky(); drawMatch(); } };
  skyc.addEventListener('pointermove', (ev) => { if (ev.pointerType !== 'touch' && !st.pinC) onSky(ev); });
  skyc.addEventListener('pointerdown', (ev) => { st.pinC = false; onSky(ev); st.pinC = st.hoverC >= 0; });
  skyc.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'touch' || st.pinC) return; st.hoverC = -1; drawSky(); drawMatch(); });
  $('topo-showc').addEventListener('change', () => { st.showC = $('topo-showc').value; drawSky(); });
  const chips = $('topo-presets'); for (const p of PRESETS) { const b = document.createElement('button'); b.className = 'chip'; b.dataset.id = p.id; b.innerHTML = `${p.name}<small>${p.sub}</small>`; b.addEventListener('click', () => { st.L = p.L; st.shape = p.shape; $('topo-L').value = p.L; $('topo-shape').value = p.shape; labels(); build(); }); chips.appendChild(b); }
  $('topo-L').addEventListener('input', () => { st.L = +$('topo-L').value; labels(); clearTimeout(st.timer); st.timer = setTimeout(build, 200); drawCell(); });
  $('topo-shape').addEventListener('change', () => { st.shape = $('topo-shape').value; labels(); build(); });
  $('topo-reseed').addEventListener('click', () => { st.seed = (st.seed * 7 + 3) % 1000 + 1; build(); });
  $('topo-scan').addEventListener('click', () => { // 分帧算，页面不卡：每个 L 五个随机场平均
    if (st.scanning) return; st.scanning = true; const btn = $('topo-scan'); btn.disabled = true; const Ls = [0.4, 0.6, 0.8, 1, 1.3, 1.6, 2, 2.5, 3, 4], SEEDS = [1, 2, 3, 4, 5], C2 = [], C3 = []; let i = 0, j = 0, c2 = 0, c3 = 0;
    const step = () => { const S = TOPO.sky(TOPO.field([Ls[i], Ls[i], Ls[i]], 64, SEEDS[j]), 180, 90), m = TOPO.lowMultipoles(S, 180, 90); c2 += m.C2 / SEEDS.length; c3 += m.C3 / SEEDS.length; if (++j === SEEDS.length) { C2.push(c2); C3.push(c3); c2 = c3 = 0; j = 0; i++; }
      $('topo-scan-note').textContent = `计算中 ${Math.round((i * SEEDS.length + j) / (Ls.length * SEEDS.length) * 100)}%（L = ${Ls[Math.min(i, Ls.length - 1)]}χ）`;
      if (i < Ls.length) { setTimeout(step, 0); return; } const n2 = C2[C2.length - 1], n3 = C3[C3.length - 1]; st.scan = { Ls, C2: C2.map((v) => v / n2), C3: C3.map((v) => v / n3) }; $('topo-scan-note').textContent = `每个 L 五个随机场平均（仍有抖动：一个天空的 C₂ 只有 5 个独立的数）；L = 0.6χ 时 C₂ 只剩 ${(st.scan.C2[1] * 100).toFixed(0)}%`; st.scanning = false; btn.disabled = false; drawCl(); };
    setTimeout(step, 0); });
  window.addEventListener('resize', () => { if (G.current === 'topo') render(); });
  function enter() { if (!st.F) { labels(); build(); } else render(); }
  window.GENESIS_HALLS = window.GENESIS_HALLS || []; window.GENESIS_HALLS.push((hall) => { G.current = hall; if (hall === 'topo') enter(); });
})();
