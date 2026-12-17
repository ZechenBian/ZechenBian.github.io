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
  // ---- 画面风格：深空、镜厅纵深、发光星系（只改画法，数值不变） ----
  const DPR = Math.min(2, window.devicePixelRatio || 1), FX = { t0: performance.now(), raf: 0, tile: null, tileKey: '', mw: null, off: null }, GFX = G.FX;
  function hexRGB(c) { const m = /^#?([0-9a-f]{6})$/i.exec(String(c).trim()); if (!m) return [242, 193, 78]; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function glowLine(ctx, col, width, blur, fn) { ctx.save(); ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = blur; ctx.lineWidth = width * 2.4; ctx.globalAlpha *= 0.28; fn(); ctx.restore(); ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = width; ctx.shadowColor = col; ctx.shadowBlur = blur * 0.5; fn(); ctx.restore(); }
  function label(ctx, txt, x, y, align, col) { ctx.save(); ctx.textAlign = align; ctx.shadowColor = 'rgba(0,0,0,0.95)'; ctx.shadowBlur = 5; ctx.fillStyle = col || 'rgba(233,237,249,0.92)'; ctx.fillText(txt, x, y); ctx.fillText(txt, x, y); ctx.restore(); }
  function galAngle(i) { return 0.4 + i * 1.37; } // 同一个星系的每个像朝向相同：平移不转动
  function space(ctx, w, h, o) { GFX.deepSpace(ctx, w, h, o); }
  function loop() { // 只在本展区可见时跑：镜厅缓缓向深处流动
    FX.raf = 0; if (G.current !== 'topo' || document.hidden) return; const cv = $('c-topo-cell'); if (!cv || !cv.offsetParent) return; drawCell(); FX.raf = requestAnimationFrame(() => setTimeout(loop, 40));
  }
  function kick() { if (!FX.raf && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) FX.raf = requestAnimationFrame(loop); }
  // 一个胞腔的"镜面瓦片"（含其中的星系），按 (L, 形状, 比例尺) 缓存；深处的各层都只是把它贴上去
  function cellTile(Lx, Ly, sc) {
    const key = [Lx.toFixed(3), Ly.toFixed(3), sc.toFixed(1)].join(':'); if (FX.tileKey === key) return FX.tile;
    const tw = Math.max(8, Lx * sc), th = Math.max(8, Ly * sc), c = document.createElement('canvas'); c.width = Math.round(tw * DPR); c.height = Math.round(th * DPR); const g = c.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, 0, 0);
    const fg = g.createRadialGradient(tw / 2, th / 2, 0, tw / 2, th / 2, Math.hypot(tw, th) / 2); fg.addColorStop(0, 'rgba(70,90,210,0.10)'); fg.addColorStop(1, 'rgba(40,50,140,0.02)'); g.fillStyle = fg; g.fillRect(0, 0, tw, th);
    g.strokeStyle = 'rgba(150,175,255,0.95)'; g.lineWidth = 1.8; g.strokeRect(0.8, 0.8, tw - 1.6, th - 1.6); g.strokeStyle = 'rgba(200,215,255,0.35)'; g.lineWidth = 0.6; g.strokeRect(3, 3, tw - 6, th - 6);
    const gal = galaxies(), r = Math.max(2.5, Math.min(0.07, Lx * 0.14) * sc);
    gal.forEach((q, i) => { const gx = (((q.x + Lx / 2) % Lx) + Lx) % Lx, gy = (((-q.y + Ly / 2) % Ly) + Ly) % Ly; for (const ox of [-tw, 0, tw]) for (const oy of [-th, 0, th]) { const px = gx * sc + ox, py = gy * sc + oy; if (px < -r * 2 || px > tw + r * 2 || py < -r * 2 || py > th + r * 2) continue; GFX.blob(g, px, py, r * 1.9, q.c, 0.35); GFX.galaxy(g, px, py, r, { seed: i * 37 + 5, color: q.c, angle: galAngle(i), tilt: 0.5, additive: true }); } });
    FX.tile = c; FX.tileKey = key; return c;
  }
  // ① 胞腔与鬼像（二维：用 x、y 的周期）
  function drawCell() {
    const cv = $('c-topo-cell'), { ctx, w, h } = fit(cv);
    const t = (performance.now() - FX.t0) / 1000, pulse = 0.5 + 0.5 * Math.sin(t * 1.6);
    space(ctx, w, h, { seed: 31, palette: 'indigo', intensity: 0.75, t: t * 0.5, vignette: 0.8, stars: 0.8 });
    const Lx = st.L, Ly = st.shape === 'slab' ? BIG : st.L, sc = Math.min(w, h) * 0.46, cx = w / 2, cy = h / 2, X = (x) => cx + x * sc, Y = (y) => cy - y * sc;
    const gal = galaxies(), gh = TOPO.ghosts(gal, [Lx, Ly], 1); st.ghosts = gh;
    // 镜厅：三维环面在第三个方向也周期，切片的拷贝一层层退向深处（透视缩小、变暗、偏蓝），缓缓流向你
    if (st.shape === 't3') {
      const tile = cellTile(Lx, Ly, sc), NL = 7, flow = (t * 0.045) % 1, EXT = Math.max(1.3, 1.5 * Lx);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let k = NL; k >= 1; k--) { const z = k - flow, s = Math.pow(0.64, z), fin = Math.min(1, (z - 0.3) / 0.7), a = Math.max(0, fin) * Math.pow(0.74, z); if (a < 0.01) continue;
        const ext = EXT, n = Math.ceil(ext / Lx) + 1, tw = Lx * sc * s, th = Ly * sc * s;
        for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const x0 = (i - 0.5) * Lx, y0 = (j + 0.5) * Ly, rr = Math.hypot(i * Lx, j * Ly) / ext; if (rr > 1.05) continue; const px = cx + x0 * sc * s, py = cy - y0 * sc * s; if (px > w || py > h || px + tw < 0 || py + th < 0) continue; ctx.globalAlpha = Math.min(1, a * Math.max(0, 1 - Math.pow(rr, 3)) * 1.35); ctx.drawImage(tile, px, py, tw, th); }
      }
      ctx.restore();
      // 深处的雾：越远越蓝越暗，中心一口幽深的"井"
      const fog = ctx.createRadialGradient(cx, cy, 0, cx, cy, sc * 0.5); fog.addColorStop(0, 'rgba(150,170,255,0.22)'); fog.addColorStop(0.3, 'rgba(90,110,255,0.10)'); fog.addColorStop(1, 'rgba(60,70,220,0)'); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = fog; ctx.fillRect(0, 0, w, h); ctx.restore();
    }
    // 最后散射面以外：看不到的地方压暗，可观测的球像一个发光的泡
    { const vg = ctx.createRadialGradient(cx, cy, sc * 0.98, cx, cy, Math.hypot(w, h) * 0.6); vg.addColorStop(0, 'rgba(1,2,8,0)'); vg.addColorStop(0.08, 'rgba(1,2,8,0.45)'); vg.addColorStop(1, 'rgba(1,2,8,0.7)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h); }
    const imax = Math.ceil(1.9 / Lx) + 1;
    // 本层的胞腔：淡淡的玻璃面，越远越暗
    if (st.shape !== 'slab') { for (let i = -imax; i <= imax; i++) for (let j = -imax; j <= imax; j++) { if (!i && !j) continue; const x0 = (i - 0.5) * Lx, y0 = (j + 0.5) * Ly; const dd = Math.hypot(i, j) * Lx; if (dd > 2.2) continue; const fa = 1 / (1 + dd * 1.8); const tg = ctx.createLinearGradient(X(x0), Y(y0), X(x0 + Lx), Y(y0 - Ly)); tg.addColorStop(0, `rgba(140,160,255,${(0.08 * fa).toFixed(3)})`); tg.addColorStop(1, `rgba(60,70,160,${(0.015 * fa).toFixed(3)})`); ctx.fillStyle = tg; ctx.fillRect(X(x0) + 1, Y(y0) + 1, Lx * sc - 2, Ly * sc - 2); } }
    else for (let i = -imax; i <= imax; i++) { if (!i || Math.abs(i * Lx) > 1.8) continue; ctx.fillStyle = `rgba(120,140,255,${(0.06 / (1 + Math.abs(i) * Lx * 2)).toFixed(3)})`; ctx.fillRect(X((i - 0.5) * Lx) + 2, 0, Lx * sc - 4, h); }
    // 胞腔网格：发光的镜面边，离你越远越淡
    { ctx.save(); const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, sc * 1.6); gr.addColorStop(0, 'rgba(150,175,255,0.75)'); gr.addColorStop(0.62, 'rgba(120,150,255,0.4)'); gr.addColorStop(1, 'rgba(100,130,255,0.06)'); ctx.beginPath(); for (let i = -imax; i <= imax; i++) { const x = (i + 0.5) * Lx; if (Math.abs(x) * sc > w) continue; ctx.moveTo(X(x), 0); ctx.lineTo(X(x), h); } if (st.shape !== 'slab') for (let j = -imax; j <= imax; j++) { const y = (j + 0.5) * Ly; if (Math.abs(y) * sc > h) continue; ctx.moveTo(0, Y(y)); ctx.lineTo(w, Y(y)); } GFX.glowStroke(ctx, 'rgba(120,150,255,0.45)', 0.8, 5); ctx.restore();
      ctx.save(); ctx.strokeStyle = gr; ctx.lineWidth = 0.6; ctx.globalCompositeOperation = 'lighter'; ctx.beginPath(); for (let i = -imax; i <= imax; i++) { const x = (i + 0.5) * Lx; ctx.moveTo(X(x), 0); ctx.lineTo(X(x), h); } if (st.shape !== 'slab') for (let j = -imax; j <= imax; j++) { const y = (j + 0.5) * Ly; ctx.moveTo(0, Y(y)); ctx.lineTo(w, Y(y)); } ctx.stroke(); ctx.restore(); }
    // 视界：最后散射面——一圈炽热的余辉
    { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const hz = ctx.createRadialGradient(cx, cy, sc * 0.86, cx, cy, sc * 1.12); hz.addColorStop(0, 'rgba(255,150,90,0)'); hz.addColorStop(0.55, 'rgba(255,150,100,0.16)'); hz.addColorStop(0.62, 'rgba(255,190,140,0.10)'); hz.addColorStop(1, 'rgba(255,120,80,0)'); ctx.fillStyle = hz; ctx.beginPath(); ctx.arc(cx, cy, sc * 1.12, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      ctx.save(); ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.arc(cx, cy, sc, 0, Math.PI * 2); GFX.glowStroke(ctx, 'rgba(255,205,165,0.9)', 1.1, 10); ctx.restore(); }
    // 基本胞腔：金色发光边
    const gold = CSS('--gold') || '#f2c14e', cw = Lx * sc, chh = Math.min(Ly, 3) * sc; const inner = ctx.createLinearGradient(X(-Lx / 2), Y(Ly / 2), X(Lx / 2), Y(Ly / 2) + chh); inner.addColorStop(0, 'rgba(242,193,78,0.09)'); inner.addColorStop(1, 'rgba(242,193,78,0.015)'); ctx.fillStyle = inner; ctx.fillRect(X(-Lx / 2), Y(Ly / 2), cw, chh);
    ctx.save(); ctx.beginPath(); ctx.rect(X(-Lx / 2), Y(Ly / 2), cw, chh); GFX.glowStroke(ctx, gold, 1.8, 12 + 8 * pulse); ctx.restore();
    const hovName = st.hoverG, gi = (g) => gal.indexOf(g);
    // 最后散射面以外的像（看不到，只作镜厅的纵深感）：小而暗的星系
    { const im = Math.ceil(1.9 / Lx) + 1, jm = st.shape === 'slab' ? 0 : Math.ceil(1.9 / Ly) + 1; gal.forEach((g, n) => { for (let i = -im; i <= im; i++) for (let j = -jm; j <= jm; j++) { const x = g.x + i * Lx, y = g.y + j * Ly, d = Math.hypot(x, y); if (d < 1 || X(x) < -20 || X(x) > w + 20 || Y(y) < -20 || Y(y) > h + 20) continue; const s = Math.max(3, 9 / (1 + (d - 1) * 1.5)); GFX.galaxy(ctx, X(x), Y(y), s, { seed: n * 37 + 5, color: g.c, angle: galAngle(n), tilt: 0.5, alpha: (hovName && hovName !== g.name ? 0.08 : 0.5) / (1 + (d - 1) * 1.6), additive: true }); } }); }
    for (const q of gh) { if (q.direct) continue; const on = hovName === q.g.name; const o = gh.find((z) => z.direct && z.g === q.g); if (!o) continue; const [R, Gc, B] = hexRGB(q.g.c); const lg = ctx.createLinearGradient(X(o.x), Y(o.y), X(q.x), Y(q.y)); const al = hovName ? (on ? 0.8 : 0.04) : 0.32; lg.addColorStop(0, `rgba(${R},${Gc},${B},${al * 0.4})`); lg.addColorStop(1, `rgba(${R},${Gc},${B},${al})`); ctx.save(); ctx.setLineDash([1.5, 4]); ctx.strokeStyle = lg; ctx.lineWidth = on ? 1.4 : 1; ctx.beginPath(); ctx.moveTo(X(o.x), Y(o.y)); ctx.lineTo(X(q.x), Y(q.y)); ctx.stroke(); ctx.restore(); }
    // 圆内的像：真正的星系精灵——本尊最大最亮，鬼像越远越小、越暗、越红（更早的样子）
    for (const q of gh) { const on = hovName === q.g.name, n = gi(q.g), d = q.d || 0; const fade = q.direct ? 1 : 1 / (1 + 1.1 * d); const r = (q.direct ? 17 : 9 + 9 * fade) * (on ? 1.25 + 0.08 * pulse : 1), A = (hovName && !on ? 0.22 : 1);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; GFX.blob(ctx, X(q.x), Y(q.y), r * 2.4, q.g.c, A * (q.direct ? 0.55 : 0.35 * fade + 0.1)); ctx.restore();
      GFX.galaxy(ctx, X(q.x), Y(q.y), r, { seed: n * 37 + 5, color: q.g.c, angle: galAngle(n), tilt: 0.5, alpha: A * (q.direct ? 1 : 0.45 + 0.55 * fade), additive: true }); }
    for (const q of gh) { const on = hovName === q.g.name; ctx.globalAlpha = hovName && !on ? 0.25 : 1; if (q.direct) { ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(X(q.x), Y(q.y), 13, 0, Math.PI * 2); ctx.stroke(); } else { ctx.save(); ctx.globalAlpha *= 0.6; ctx.setLineDash([2, 3]); ctx.strokeStyle = q.g.c; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(X(q.x), Y(q.y), 12, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); } if (on) { ctx.save(); ctx.setLineDash([2, 3]); glowLine(ctx, q.g.c, 1, 6, () => { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(X(q.x), Y(q.y)); ctx.stroke(); }); ctx.restore(); } }
    ctx.globalAlpha = 1;
    GFX.star(ctx, cx, cy, 1.6, '#cfe4ff', { alpha: 0.95, spikes: 1 });
    ctx.font = '600 12px Space Grotesk, sans-serif'; label(ctx, '你', cx, cy - 14, 'center', '#fff');
    ctx.font = '11px Space Grotesk, sans-serif'; ctx.textAlign = 'left'; const cap = w < 420 ? `金框 = 胞腔 L = ${st.L.toFixed(2)}χ　大点本尊，小点鬼像` : `金框 = 基本胞腔 L = ${st.L.toFixed(2)}χ　虚线圆 = 最后散射面（χ）　大点 = 本尊，小点 = 鬼像`; ctx.fillStyle = 'rgba(4,6,16,0.72)'; ctx.fillRect(6, h - 22, ctx.measureText(cap).width + 8, 16); label(ctx, cap, 10, h - 10, 'left', 'rgba(214,222,245,0.92)');
    label(ctx, `圆内共 ${gh.length} 个像 / ${gal.length} 个星系`, w - 10, 14, 'right', 'rgba(214,222,245,0.92)');
    kick();
  }
  // ② 天图：Mollweide 等面积投影的椭圆，像一颗发光的球悬在深空里
  function cmap(v) { // v ∈ [-1,1]：深蓝 → 青 → 近白 → 橙 → 深红（类 Planck 配色）
    const S = [[-1, 8, 20, 90], [-0.6, 20, 80, 200], [-0.25, 70, 190, 235], [0, 236, 234, 222], [0.25, 252, 190, 90], [0.6, 228, 90, 40], [1, 120, 10, 20]];
    for (let i = 1; i < S.length; i++) if (v <= S[i][0]) { const a = S[i - 1], b = S[i], u = (v - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, a[3] + (b[3] - a[3]) * u]; } return [120, 10, 20];
  }
  const SQ2 = Math.SQRT2;
  function mollFwd(lam, phi) { let th = phi; const k = Math.PI * Math.sin(phi); if (Math.abs(phi) < Math.PI / 2 - 1e-6) for (let i = 0; i < 20; i++) { const d = (2 * th + Math.sin(2 * th) - k) / (2 + 2 * Math.cos(2 * th)); th -= d; if (Math.abs(d) < 1e-8) break; } return [2 * SQ2 / Math.PI * lam * Math.cos(th), SQ2 * Math.sin(th)]; }
  function mollInv(x, y) { const s = y / SQ2; if (Math.abs(s) > 1) return null; const th = Math.asin(s), c = Math.cos(th); const lam = c < 1e-9 ? 0 : Math.PI * x / (2 * SQ2 * c); if (Math.abs(lam) > Math.PI) return null; return [lam, Math.asin(Math.max(-1, Math.min(1, (2 * th + Math.sin(2 * th)) / Math.PI)))]; }
  function skyGeom(w, h) { const a = Math.min(w * 0.465, h * 0.88), k = a / (2 * SQ2); return { cx: w / 2, cy: h / 2 + 4, a, b: a / 2, k }; }
  function skyImage() { // 天图像素按 Mollweide 重排：每个像素反投影回 (ψ, θ)，在原始网格上双线性取值
    if (st.img) return st.img; const MW = 640, MH = 320, c = document.createElement('canvas'); c.width = MW; c.height = MH; const ic = c.getContext('2d'), im = ic.createImageData(MW, MH), d = im.data;
    for (let py = 0; py < MH; py++) for (let px = 0; px < MW; px++) { const x = ((px + 0.5) / MW * 2 - 1) * 2 * SQ2, y = (1 - (py + 0.5) / MH * 2) * SQ2, ll = mollInv(x, y), o = (py * MW + px) * 4; if (!ll) { d[o + 3] = 0; continue; }
      const fi = (ll[0] + Math.PI) / (2 * Math.PI) * W - 0.5, fj = (Math.PI / 2 - ll[1]) / Math.PI * H - 0.5, i0 = Math.floor(fi), j0 = Math.max(0, Math.min(H - 2, Math.floor(fj))), u = fi - i0, v = Math.max(0, Math.min(1, fj - j0)), ia = ((i0 % W) + W) % W, ib = (ia + 1) % W;
      const val = (st.sky[j0 * W + ia] * (1 - u) + st.sky[j0 * W + ib] * u) * (1 - v) + (st.sky[(j0 + 1) * W + ia] * (1 - u) + st.sky[(j0 + 1) * W + ib] * u) * v, cc = cmap(Math.max(-1, Math.min(1, val / 2.2)));
      d[o] = cc[0]; d[o + 1] = cc[1]; d[o + 2] = cc[2]; d[o + 3] = 255; }
    ic.putImageData(im, 0, 0); return (st.img = c);
  }
  function drawSky() {
    const cv = $('c-topo-sky'), { ctx, w, h } = fit(cv); space(ctx, w, h, { seed: 12, palette: 'violet', intensity: 0.8, vignette: 0.75 });
    const S = skyGeom(w, h), ell = (sx) => { ctx.beginPath(); ctx.ellipse(S.cx, S.cy, S.a * (sx || 1), S.b * (sx || 1), 0, 0, Math.PI * 2); };
    // 外晕：天球向深空散出的光
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(S.cx, S.cy); ctx.scale(1, 0.5); const og = ctx.createRadialGradient(0, 0, S.a * 0.9, 0, 0, S.a * 1.22); og.addColorStop(0, 'rgba(120,170,255,0.30)'); og.addColorStop(0.25, 'rgba(110,130,255,0.12)'); og.addColorStop(1, 'rgba(90,80,200,0)'); ctx.fillStyle = og; ctx.beginPath(); ctx.arc(0, 0, S.a * 1.22, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    ctx.save(); ell(); ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 24; ctx.fillStyle = '#02030a'; ctx.fill(); ctx.restore();
    ctx.save(); ell(); ctx.clip(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(skyImage(), S.cx - S.a, S.cy - S.b, 2 * S.a, 2 * S.b);
    // 球面感：临边昏暗 + 左上的柔光 + 经纬网
    ctx.save(); ctx.translate(S.cx, S.cy); ctx.scale(1, 0.5); const ld = ctx.createRadialGradient(0, 0, S.a * 0.55, 0, 0, S.a); ld.addColorStop(0, 'rgba(2,3,14,0)'); ld.addColorStop(0.8, 'rgba(2,3,14,0.22)'); ld.addColorStop(1, 'rgba(2,3,14,0.62)'); ctx.fillStyle = ld; ctx.fillRect(-S.a, -S.a, 2 * S.a, 2 * S.a);
    ctx.globalCompositeOperation = 'lighter'; const sp = ctx.createRadialGradient(-S.a * 0.35, -S.a * 0.55, 0, -S.a * 0.35, -S.a * 0.55, S.a * 0.9); sp.addColorStop(0, 'rgba(255,255,255,0.13)'); sp.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = sp; ctx.fillRect(-S.a, -S.a, 2 * S.a, 2 * S.a); ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 0.7; ctx.beginPath(); for (const L of [-120, -60, 0, 60, 120]) { for (let i = 0; i <= 60; i++) { const p = mollFwd(L * Math.PI / 180, -Math.PI / 2 + i * Math.PI / 60); const x = S.cx + p[0] * S.k, y = S.cy - p[1] * S.k; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } } for (const B of [-60, -30, 0, 30, 60]) { const p = mollFwd(Math.PI, B * Math.PI / 180), y = S.cy - p[1] * S.k; ctx.moveTo(S.cx - p[0] * S.k, y); ctx.lineTo(S.cx + p[0] * S.k, y); } ctx.stroke();
    // 匹配圆：发光
    const drawn = st.showC === 'all' ? st.circles.length : (st.showC === 'hover' ? 0 : Math.min(SHOW_N, st.circles.length));
    const lite = st.showC === 'all' && st.circles.length > 120; // 圆太多时省掉光晕，保持流畅
    st.circles.forEach((c, k) => { const on = st.hoverC === k; if (k >= drawn && !on) return; const col = PAL[k % PAL.length]; ctx.globalAlpha = st.hoverC >= 0 && !on ? 0.3 : 0.95; const cp = TOPO.circlePoints(c, 160);
      const path = () => { ctx.beginPath(); for (const arr of [cp.A, cp.B]) { let prev = null; for (const p of arr) { const th = Math.acos(Math.max(-1, Math.min(1, p[2]))), ps = Math.atan2(p[1], p[0]); const q = mollFwd(ps, Math.PI / 2 - th), x = S.cx + q[0] * S.k, y = S.cy - q[1] * S.k; if (prev === null || Math.abs(ps - prev) > Math.PI) ctx.moveTo(x, y); else ctx.lineTo(x, y); prev = ps; } } };
      if (lite && !on) { ctx.strokeStyle = col; ctx.lineWidth = 1.1; path(); ctx.stroke(); } else { ctx.save(); ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = on ? 5 : 3; path(); ctx.stroke(); ctx.restore(); path(); GFX.glowStroke(ctx, col, on ? 2.4 : 1.3, on ? 14 : 7); if (on) { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 0.8; path(); ctx.stroke(); ctx.restore(); } } });
    ctx.globalAlpha = 1; ctx.restore();
    // 边缘的光环
    ctx.save(); ell(); GFX.glowStroke(ctx, 'rgba(170,200,255,0.55)', 1.2, 14); ctx.restore();
    ctx.font = '11px Space Grotesk, sans-serif'; label(ctx, 'ψ = −180°', S.cx - S.a * 0.86, S.cy + S.b * 0.92, 'center', 'rgba(200,210,240,0.85)'); label(ctx, '+180°', S.cx + S.a * 0.86, S.cy + S.b * 0.92, 'center', 'rgba(200,210,240,0.85)'); ctx.textAlign = 'left'; const lab = st.circles.length ? `${st.circles.length} 对匹配圆${drawn < st.circles.length ? `（只画了最大的 ${drawn} 对${st.showC === 'hover' ? '：指到哪对画哪对' : ''}；指到任何一对都能找到）` : '（同色一对）'}` : '没有匹配圆：胞腔比最后散射面的直径还大'; label(ctx, lab, 6, 13, 'left', 'rgba(220,228,250,0.95)');
  }
  function drawMatch() {
    const cv = $('c-topo-match'); let k = st.hoverC; const idle = k < 0 || !st.circles[k]; if (idle) k = 0;
    if (!st.circles[k]) { const { ctx, w, h } = fit(cv); space(ctx, w, h, { seed: 5, palette: 'teal', intensity: 0.5, dim: 0.2 }); ctx.font = '12px Space Grotesk'; label(ctx, '没有匹配圆：胞腔比最后散射面的直径还大', w / 2, h / 2, 'center', 'rgba(214,222,245,0.85)'); return; }
    const c = st.circles[k], N = 180, cp = TOPO.circlePoints(c, N), a = [], b = []; for (let i = 0; i < N; i++) { a.push(TOPO.sample(st.F, cp.A[i][0], cp.A[i][1], cp.A[i][2]) - st.mean); b.push(TOPO.sample(st.F, cp.B[i][0], cp.B[i][1], cp.B[i][2]) - st.mean); }
    const ymax = Math.max(1, ...a.map(Math.abs)), { ctx, w, h } = fit(cv); space(ctx, w, h, { seed: 5, palette: 'teal', intensity: 0.5, dim: 0.2 });
    const col = PAL[k % PAL.length], pl = 44, pr = 12, top = 22, band = 13, gap = 5, py0 = top + 2 * band + 2 * gap + 6, py1 = h - 30, X = (i) => pl + (w - pl - pr) * i / (N - 1), Y = (v) => (py0 + py1) / 2 - v / ymax * (py1 - py0) / 2;
    // 两条温度色带（沿圆 A、圆 B）：类 Planck 配色、平滑插值、上光
    const ribbon = (arr, y0, name) => { const g = ctx.createLinearGradient(pl, 0, w - pr, 0); for (let i = 0; i < N; i += 2) { const cc = cmap(Math.max(-1, Math.min(1, arr[i] / (ymax * 1.05)))); g.addColorStop(i / (N - 1), `rgb(${cc[0] | 0},${cc[1] | 0},${cc[2] | 0})`); } ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 6; ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(pl, y0, w - pl - pr, band, band / 2) : ctx.rect(pl, y0, w - pl - pr, band); ctx.fill(); ctx.restore(); const gl = ctx.createLinearGradient(0, y0, 0, y0 + band); gl.addColorStop(0, 'rgba(255,255,255,0.35)'); gl.addColorStop(0.45, 'rgba(255,255,255,0.04)'); gl.addColorStop(1, 'rgba(0,0,0,0.25)'); ctx.fillStyle = gl; ctx.fillRect(pl, y0, w - pl - pr, band); ctx.font = '10px Space Grotesk, sans-serif'; label(ctx, name, pl - 6, y0 + band - 3, 'right', 'rgba(214,222,245,0.9)'); };
    ribbon(a, top, 'A'); ribbon(b, top + band + gap, 'B');
    // 坐标面板
    const pg = ctx.createLinearGradient(0, py0, 0, py1); pg.addColorStop(0, 'rgba(20,28,60,0.55)'); pg.addColorStop(1, 'rgba(6,9,22,0.55)'); ctx.fillStyle = pg; ctx.fillRect(pl, py0, w - pl - pr, py1 - py0); ctx.strokeStyle = 'rgba(130,160,255,0.25)'; ctx.lineWidth = 1; ctx.strokeRect(pl + 0.5, py0 + 0.5, w - pl - pr - 1, py1 - py0 - 1);
    ctx.strokeStyle = 'rgba(130,160,255,0.12)'; ctx.beginPath(); for (let d = 0; d <= 360; d += 90) { const x = pl + (w - pl - pr) * d / 360; ctx.moveTo(x, py0); ctx.lineTo(x, py1); } ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.moveTo(pl, Y(0)); ctx.lineTo(w - pr, Y(0)); ctx.stroke();
    // 两条曲线之间的差：重合时几乎看不到
    ctx.fillStyle = 'rgba(255,120,90,0.18)'; ctx.beginPath(); for (let i = 0; i < N; i++) ctx.lineTo(X(i), Y(a[i])); for (let i = N - 1; i >= 0; i--) ctx.lineTo(X(i), Y(b[i])); ctx.closePath(); ctx.fill();
    const curve = (arr) => () => { ctx.beginPath(); for (let i = 0; i < N; i++) ctx.lineTo(X(i), Y(arr[i])); ctx.stroke(); };
    const [R, Gc, B] = hexRGB(col); const fg = ctx.createLinearGradient(0, py0, 0, Y(0)); fg.addColorStop(0, `rgba(${R},${Gc},${B},0.22)`); fg.addColorStop(1, `rgba(${R},${Gc},${B},0)`); ctx.fillStyle = fg; ctx.beginPath(); ctx.moveTo(X(0), Y(0)); for (let i = 0; i < N; i++) ctx.lineTo(X(i), Y(a[i])); ctx.lineTo(X(N - 1), Y(0)); ctx.closePath(); ctx.fill();
    glowLine(ctx, col, 2.4, 12, curve(a)); ctx.save(); ctx.setLineDash([4, 3]); glowLine(ctx, 'rgba(255,255,255,0.9)', 1.1, 6, curve(b)); ctx.restore();
    ctx.font = '10px Space Grotesk, sans-serif'; for (let d = 0; d <= 360; d += 90) label(ctx, d + '°', pl + (w - pl - pr) * d / 360, py1 + 12, 'center', 'rgba(170,182,215,0.85)'); label(ctx, '+' + ymax.toFixed(1), pl - 4, py0 + 9, 'right', 'rgba(170,182,215,0.85)'); label(ctx, '−' + ymax.toFixed(1), pl - 4, py1, 'right', 'rgba(170,182,215,0.85)'); label(ctx, 'ΔT', pl - 4, Y(0) + 3, 'right', 'rgba(214,222,245,0.9)');
    ctx.font = '11px Space Grotesk, sans-serif'; label(ctx, `沿圆的角度 φ（圆对 ${k + 1}：平移 ${c.n.join(',')}，角半径 ${(c.alpha * 180 / Math.PI).toFixed(1)}°）`, w / 2, h - 5, 'center', 'rgba(214,222,245,0.9)');
    label(ctx, idle ? '指到（或点一下）一对圆：画出沿两个圆的温度' : '', w - pr, 13, 'right', 'rgba(170,182,215,0.85)');
  }
  function behind(cv) { // 图表画完后把深空垫到下面（destination-over），曲线和字保持原样
    const w = cv.width / DPR, h = cv.height / DPR; if (!FX.off || FX.off.width !== cv.width || FX.off.height !== cv.height) { FX.off = document.createElement('canvas'); FX.off.width = cv.width; FX.off.height = cv.height; const g = FX.off.getContext('2d'); g.setTransform(DPR, 0, 0, DPR, 0, 0); space(g, w, h, { seed: 44, palette: 'indigo', intensity: 0.45, dim: 0.25, vignette: 0.6, stars: 0.7 }); }
    const ctx = cv.getContext('2d'); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'destination-over'; ctx.drawImage(FX.off, 0, 0); ctx.restore();
  }
  function drawCl() {
    const cv = $('c-topo-cl'); if (!st.scan) { const { ctx, w, h } = fit(cv); ctx.clearRect(0, 0, w, h); ctx.fillStyle = CSS('--dim'); ctx.font = '13px Space Grotesk'; ctx.textAlign = 'center'; ctx.fillText('按"扫一遍"', w / 2, h / 2); behind(cv); return; }
    const S = st.scan; chart(cv, { xmin: 0.3, xmax: 4.2, ymin: 1e-3, ymax: 2, ylog: true, xlabel: 'L / χ', ylabel: 'C_ℓ（相对 L = 4）', padL: 48, series: [{ xs: S.Ls, ys: S.C2, color: CSS('--gold') }, { xs: S.Ls, ys: S.C3, color: CSS('--teal') }], vlines: [{ x: st.L, color: CSS('--coral') }] }); { const { ctx, w, h } = fit(cv); ctx.fillStyle = CSS('--coral'); ctx.font = '11px Space Grotesk'; ctx.textAlign = 'center'; ctx.fillText('当前的 L', 48 + (w - 48 - 14) * (st.L - 0.3) / (4.2 - 0.3), h - 36); behind(cv); }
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
  const onSky = (ev) => { const r = skyc.getBoundingClientRect(), S = skyGeom(r.width, r.height), ll = mollInv((ev.clientX - r.left - S.cx) / S.k, (S.cy - (ev.clientY - r.top)) / S.k); let best = -1, bd = 0.06; if (!ll) { if (st.hoverC !== -1) { st.hoverC = -1; drawSky(); drawMatch(); } return; } const ps = ll[0], th = Math.PI / 2 - ll[1]; const n = [Math.sin(th) * Math.cos(ps), Math.sin(th) * Math.sin(ps), Math.cos(th)];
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
