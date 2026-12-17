// Copyright (c) 2026 Zechen Bian. All rights reserved. 版权所有，保留所有权利。
// Not open source. See LICENSE at the repository root. 非开源，详见仓库根目录 LICENSE。
// LTB 空洞展区的页面逻辑：引擎在 ltb.js；这里管旋钮、剖面图、哈勃图与 FLRW 拟合、戳穿它的几张卡。
(function () {
  const G = window.GENESIS, $ = G.$, chart = G.chart, fit = G.fit, sig = G.sig, CSS = G.CSS, gyr = G.gyr;
  const P = { Oin: 0.13, Oout: 1, r0: 2500, dr: 600, Hout: 50 };
  const st = { m: null, ry: null, fitR: null, lcdm: null, timer: null, d: 10, seed: 3 };
  const PRESETS = [
    { id: 'gbh', name: 'GBH 2008', sub: 'Ω_in = 0.13，r₀ = 2.5 Gpc：骗过超新星', p: { Oin: 0.13, Oout: 1, r0: 2500, dr: 600, Hout: 50 } },
    { id: 'shallow', name: '浅空洞', sub: 'Ω_in = 0.5：只骗一半', p: { Oin: 0.5, Oout: 1, r0: 2500, dr: 600, Hout: 55 } },
    { id: 'local', name: '小空洞', sub: 'r₀ = 300 Mpc：哈勃张力的候选', p: { Oin: 0.8, Oout: 1, r0: 300, dr: 100, Hout: 67 } },
    { id: 'none', name: '没有空洞', sub: 'Ω_in = Ω_out = 1：就是 EdS', p: { Oin: 1, Oout: 1, r0: 2500, dr: 600, Hout: 67.4 } },
    { id: 'open', name: '均匀开放', sub: 'Ω = 0.3 处处一样：减速但不加速', p: { Oin: 0.3, Oout: 0.3, r0: 2500, dr: 600, Hout: 67.4 } },
  ];
  function labels() { $('ltb-v-Oin').textContent = P.Oin.toFixed(2); $('ltb-v-Oout').textContent = P.Oout.toFixed(2); $('ltb-v-r0').textContent = P.r0 + ' Mpc'; $('ltb-v-dr').textContent = P.dr + ' Mpc'; $('ltb-v-Hout').textContent = P.Hout.toFixed(1) + ' km/s/Mpc'; $('ltb-v-d').textContent = sig(st.d, 3) + ' Mpc';
    for (const b of document.querySelectorAll('#ltb-presets .chip')) { const pr = PRESETS.find((x) => x.id === b.dataset.id); b.classList.toggle('on', !!pr && Object.keys(pr.p).every((k) => Math.abs(pr.p[k] - P[k]) < 1e-9)); } }
  function sync() { $('ltb-Oin').value = P.Oin; $('ltb-Oout').value = P.Oout; $('ltb-r0').value = P.r0; $('ltb-dr').value = P.dr; $('ltb-Hout').value = P.Hout; $('ltb-d').value = Math.log10(st.d); labels(); }
  function lcdm() { // 对照：Planck ΛCDM 的 μ(z)
    if (st.lcdm) return st.lcdm; const m = COSMO.norm(COSMO.FIDUCIAL), T = COSMO.chiTable(m, 3.5, 3500); const zs = [], mu = []; for (let i = 1; i <= 120; i++) { const z = 0.01 * Math.pow(300, i / 120); zs.push(z); mu.push(COSMO.distances(m, T, z).mu); } return (st.lcdm = { zs, mu, H0: m.H0 });
  }
  function solveNow() {
    st.m = LTB.model(P); st.gal = null; st.ry = LTB.ray(st.m, { dr: 2, zMax: 3.2 }); st.fitR = LTB.fitFLRW(st.ry); render();
  }
  function solveSoon() { clearTimeout(st.timer); st.timer = setTimeout(solveNow, 200); }
  function render() { if (!st.m) return; drawMap(); animate(); drawProf(); drawHub(); fitCards(); tests(); cards(); }
  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // ---- 画面：深空背景、辉光、密度色（只改画法，数值全来自引擎） ----
  const TILT = 0.62, SLAB = 1, NGAL = 2600; const FX = G.FX; // 斜视角（弧度）、切片半厚（占 Rmax）、星系数
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function dens(rho) { // 密度色：空 → 深蓝，均匀 → 暖白，过密 → 金
    const t = Math.max(0, Math.min(1.3, rho)) / 1.3, stops = [[0, 18, 28, 80], [0.25, 40, 90, 190], [0.55, 110, 190, 235], [0.77, 240, 225, 200], [1, 255, 196, 110]];
    let i = 0; while (i < stops.length - 2 && t > stops[i + 1][0]) i++; const [t0, r0, g0, b0] = stops[i], [t1, r1, g1, b1] = stops[i + 1], u = (t - t0) / (t1 - t0);
    return [Math.round(r0 + (r1 - r0) * u), Math.round(g0 + (g1 - g0) * u), Math.round(b0 + (b1 - b0) * u)];
  }
  function backdrop(w, h, seed, o) { // 深空底：共享的 FX.deepSpace（星云 + 三层星 + 远处星系），画进离屏层缓存
    if (FX && FX.deepSpace) { const key = 'fx' + w + 'x' + h + ':' + seed; st.bdCache = st.bdCache || {}; if (st.bdCache[key]) return st.bdCache[key];
      const c = document.createElement('canvas'), D = window.devicePixelRatio || 1; c.width = Math.round(w * D); c.height = Math.round(h * D); const x = c.getContext('2d'); x.setTransform(D, 0, 0, D, 0, 0);
      FX.deepSpace(x, w, h, Object.assign({ seed, palette: 'indigo', intensity: 0.5, dim: 0.35, stars: 0.8 }, o || {})); return (st.bdCache[key] = c); }
    const key = w + 'x' + h + ':' + seed; st.bdCache = st.bdCache || {}; if (st.bdCache[key]) return st.bdCache[key];
    const c = document.createElement('canvas'), D = window.devicePixelRatio || 1; c.width = Math.round(w * D); c.height = Math.round(h * D); const x = c.getContext('2d'); x.setTransform(D, 0, 0, D, 0, 0);
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0b1129'); g.addColorStop(1, '#03050c'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    const neb = x.createRadialGradient(w * 0.7, h * 0.25, 0, w * 0.7, h * 0.25, Math.max(w, h) * 0.6); neb.addColorStop(0, 'rgba(90,70,160,0.10)'); neb.addColorStop(1, 'rgba(90,70,160,0)'); x.fillStyle = neb; x.fillRect(0, 0, w, h);
    const rnd = mulberry32(seed); for (let i = 0; i < w * h / 900; i++) { const a = 0.15 + 0.5 * rnd() * rnd(); x.fillStyle = `rgba(220,228,255,${a})`; x.fillRect(rnd() * w, rnd() * h, rnd() < 0.08 ? 1.6 : 0.9, rnd() < 0.08 ? 1.6 : 0.9); }
    const v = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.62); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)'); x.fillStyle = v; x.fillRect(0, 0, w, h);
    const keys = Object.keys(st.bdCache); if (keys.length > 8) delete st.bdCache[keys[0]]; return (st.bdCache[key] = c);
  }
  function sprite(rgb, R) { // 预渲染的辉光点，比 shadowBlur 快
    const key = rgb.join(',') + ':' + R; st.spr = st.spr || {}; if (st.spr[key]) return st.spr[key];
    const D = window.devicePixelRatio || 1, n = Math.ceil(R * 2 * D), c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, `rgba(${rgb},0.95)`); g.addColorStop(0.45, `rgba(${rgb},0.28)`); g.addColorStop(1, `rgba(${rgb},0)`); x.fillStyle = g; x.fillRect(0, 0, n, n); return (st.spr[key] = c);
  }
  function buildGal() { // 按 ρ(r) 在一块厚切片里撒星系（拒绝采样，固定种子），并缓存密度表
    const m = st.m, Rmax = Math.max(1.6 * P.r0 + 2 * P.dr, 1200), N = 240, tab = new Float64Array(N + 1);
    for (let i = 0; i <= N; i++) tab[i] = m.rhoRel(Math.max(1, Rmax * 1.05 * i / N));
    const rho = (r) => { const f = Math.min(N, r / (Rmax * 1.05) * N), i = Math.floor(f), u = f - i; return i >= N ? tab[N] : tab[i] * (1 - u) + tab[i + 1] * u; };
    const rnd = mulberry32(st.seed), gal = []; let tries = 0;
    while (gal.length < NGAL && tries++ < 60000) { const x = (rnd() * 2 - 1) * Rmax, y = (rnd() * 2 - 1) * Rmax, z = (rnd() * 2 - 1) * SLAB * Rmax; if (x * x + y * y + z * z > Rmax * Rmax) continue; const r = Math.hypot(x, y, z), rh = rho(r); if (rnd() * 1.3 > rh) continue; gal.push({ x, y, z, c: dens(Math.round((rh * 0.85 + 0.35) * 12) / 12), b: (0.3 + 0.5 * Math.min(1, rh)) * (0.6 + 0.4 * rnd()), sz: 0.6 + 0.9 * rnd(), sd: (rnd() * 1e6) | 0, ang: rnd() * Math.PI, tl: 0.25 + 0.7 * rnd(), ell: rh > 0.9 && rnd() < 0.5 }); }
    st.gal = gal; st.rhoT = rho; st.Rmax = Rmax; st.mapKey = null;
  }
  function proj(x, y, z, phi, g) { // 绕切片法线转 phi，再斜视、透视
    const c = Math.cos(phi), s = Math.sin(phi), xr = x * c - y * s, yr = x * s + y * c, y2 = yr * Math.cos(TILT) - z * Math.sin(TILT), d = yr * Math.sin(TILT) + z * Math.cos(TILT), k = g.Dc / (g.Dc + d);
    return [g.cx + xr * g.sc * k, g.cy - y2 * g.sc * k, k, d];
  }
  function mapGeom(w, h) {
    const Rmax = st.Rmax, sc = Math.min(w * 0.4 / (Rmax * 1.18), (h - 46) * 0.5 / (Rmax * 1.3));
    return { Rmax, sc, cx: w / 2, cy: (h - 30) / 2 + 4, Dc: 2.3 * Rmax };
  }
  function mapLayer(w, h, g) { // 静态层：深空底 + 切片上的密度盘 + 空洞球；绕法线转动时它不变，缓存起来
    const key = [w, h, P.Oin, P.Oout, P.r0, P.dr, P.Hout].join('|'); if (st.mapKey === key && st.mapImg) return st.mapImg;
    const D = window.devicePixelRatio || 1, c = st.mapImg || document.createElement('canvas'); c.width = Math.round(w * D); c.height = Math.round(h * D); const x = c.getContext('2d'); x.setTransform(D, 0, 0, D, 0, 0);
    x.drawImage(backdrop(w, h, 7, { intensity: 0.95, dim: 0.12, stars: 1 }), 0, 0, w, h);
    const ring = (r, z) => { x.beginPath(); for (let i = 0; i <= 96; i++) { const a = i / 96 * Math.PI * 2, [px, py] = proj(r * Math.cos(a), r * Math.sin(a), z || 0, 0, g); i ? x.lineTo(px, py) : x.moveTo(px, py); } x.closePath(); };
    const ox = g.cx, oy = g.cy, Rb = g.Rmax * g.sc, R = P.r0 * g.sc;
    // 整个球体的体积光：密的壳层（空洞的墙）发出暖光，越往外越淡；亮度来自 ρ(r)
    x.save(); x.globalCompositeOperation = 'lighter';
    const vg = x.createRadialGradient(ox, oy, 0, ox, oy, Rb * 1.08); for (let i = 0; i <= 12; i++) { const r = g.Rmax * i / 12, rho = st.rhoT(Math.max(1, r)), [cr, cg, cb] = dens(rho), a = 0.11 * Math.min(1, rho / 1.05) ** 2 * (1 - (i / 12) ** 3); vg.addColorStop(i / 12 / 1.08, `rgba(${cr},${cg},${cb},${a.toFixed(3)})`); } vg.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = vg; x.beginPath(); x.arc(ox, oy, Rb * 1.08, 0, Math.PI * 2); x.fill(); x.restore();
    // 空洞：一个你望进去的暗洞——把星云和背景星压暗，边上留一圈墙的余辉
    if (P.Oin < P.Oout - 1e-9) { const dep = Math.min(0.88, 0.25 + 0.75 * (1 - P.Oin / P.Oout)), cav = x.createRadialGradient(ox, oy, 0, ox, oy, R * 1.05);
      cav.addColorStop(0, `rgba(1,2,6,${dep})`); cav.addColorStop(0.65, `rgba(2,3,10,${dep * 0.8})`); cav.addColorStop(0.92, `rgba(3,5,14,${dep * 0.3})`); cav.addColorStop(1, 'rgba(3,5,14,0)');
      x.fillStyle = cav; x.beginPath(); x.arc(ox, oy, R * 1.05, 0, Math.PI * 2); x.fill();
      x.save(); x.globalCompositeOperation = 'lighter'; const wl = x.createRadialGradient(ox, oy, R * 0.82, ox, oy, R * 1.35); wl.addColorStop(0, 'rgba(255,190,120,0)'); wl.addColorStop(0.35, `rgba(255,196,130,${0.07 * dep})`); wl.addColorStop(1, 'rgba(255,190,120,0)'); x.fillStyle = wl; x.beginPath(); x.arc(ox, oy, R * 1.35, 0, Math.PI * 2); x.fill(); x.restore(); }
    x.save(); x.globalCompositeOperation = 'lighter'; x.setLineDash([2, 7]); x.lineWidth = 1; x.strokeStyle = 'rgba(150,175,255,0.13)'; ring(g.Rmax); x.stroke(); x.setLineDash([]); // 方框（球）的赤道
    for (const [lw, a] of [[6, 0.04], [2.6, 0.09], [1, 0.42]]) { x.lineWidth = lw; x.strokeStyle = `rgba(242,193,78,${a})`; x.setLineDash(lw < 2 ? [5, 6] : []); ring(P.r0); x.stroke(); } x.setLineDash([]); x.restore(); // 赤道上的 r₀ 圈
    st.mapImg = c; st.mapKey = key; return c;
  }
  function drawMap(phi) {
    const cv = $('c-ltb-map'), { ctx, w, h } = fit(cv), m = st.m; if (!st.gal) buildGal(); const g = mapGeom(w, h);
    if (phi == null) phi = st.phi || 0; st.phi = phi;
    ctx.drawImage(mapLayer(w, h, g), 0, 0, w, h);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    // 星系：按深度从远到近；越远越暗越小（透视 + 大气般的消退），最近的一批画成看得出旋臂的星系精灵
    const L = st.gal.map((p) => { const q = proj(p.x, p.y, p.z, phi, g); return { p, px: q[0], py: q[1], k: q[2], d: q[3] }; }).sort((u, v) => v.d - u.d);
    const nearCut = L.length > 140 ? L[L.length - 140].d : -Infinity;
    const Rv = P.r0 * g.sc, hasVoid = P.Oin < P.Oout - 1e-9, haze = [92, 110, 200];
    for (const o of L) { const p = o.p, u = Math.max(0, Math.min(1, 0.5 - o.d / (2 * g.Rmax))), R = (1.4 + 2.6 * p.sz) * o.k * o.k * o.k;
      let fade = 0.12 + 0.88 * u * u * u; // 远处的星系沉进深处
      if (hasVoid && o.d < 0 && Math.hypot(o.px - g.cx, o.py - g.cy) < Rv * 1.02) fade *= 0.3; // 挡在空洞前面的那半壳画得半透明，好看清洞里
      const c = [0, 1, 2].map((q) => Math.round(p.c[q] * (0.35 + 0.65 * u) + haze[q] * 0.65 * (1 - u))); p.cc = c; // 远处偏冷蓝紫，近处暖白
      if (o.d <= nearCut && FX && FX.galaxy && u > 0.55) { ctx.globalAlpha = 1; FX.galaxy(ctx, o.px, o.py, R * 2.2, { type: p.ell ? 'elliptical' : 'spiral', color: c, angle: p.ang + phi, tilt: p.tl, alpha: Math.min(1, p.b * fade * 1.3), seed: p.sd, additive: true }); }
      else { ctx.globalAlpha = p.b * fade; ctx.drawImage(sprite(c.map((v) => v & 0xf8), 6), o.px - R, o.py - R, 2 * R, 2 * R); } }
    ctx.restore(); ctx.globalAlpha = 1;
    // 你：球心的辉光标记
    const cx = g.cx, cy = g.cy, gl = ctx.createRadialGradient(cx, cy, 0, cx, cy, 16); gl.addColorStop(0, 'rgba(255,240,245,1)'); gl.addColorStop(0.25, 'rgba(255,111,135,0.85)'); gl.addColorStop(1, 'rgba(255,111,135,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.fill();
    const lab = (t, x, y, col, font, al) => { ctx.font = font; ctx.textAlign = al; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(3,5,12,0.85)'; ctx.strokeText(t, x, y); ctx.fillStyle = col; ctx.fillText(t, x, y); };
    lab('你', cx, cy - 15, '#fff4f6', '600 12px Space Grotesk, sans-serif', 'center');
    const [rx, ry] = proj(P.r0 * Math.cos(-0.6), P.r0 * Math.sin(-0.6), 0, 0, g);
    lab(`r₀ = ${(P.r0 / 1000).toFixed(2)} Gpc`, Math.min(rx + 6, w - 90), ry - 6, '#ffd98a', '11px Space Grotesk, sans-serif', 'left');
    const l1 = `中心密度是远处的 ${(m.rhoRel(1) * 100).toFixed(0)}%　·　H₀：中心 ${m.Hkms(0).toFixed(1)}，远处 ${P.Hout.toFixed(1)} km/s/Mpc`, l2 = `方框半宽 ${(st.Rmax / 1000).toFixed(1)} Gpc`, col = '#c9d3ee', f = '11px Space Grotesk, sans-serif';
    ctx.font = f; if (ctx.measureText(l1).width + ctx.measureText(l2).width + 30 > w) { lab(l1, 10, h - 24, col, f, 'left'); lab(l2, 10, h - 10, col, f, 'left'); } else { lab(l1, 10, h - 10, col, f, 'left'); lab(l2, w - 10, h - 10, col, f, 'right'); } // 窄屏分两行
    // 色标：空 → 密
    const bw = 84, bx = w - bw - 12, by = 12, cg = ctx.createLinearGradient(bx, 0, bx + bw, 0); for (let i = 0; i <= 6; i++) { const [r, gg, b] = dens(i / 6 * 1.3); cg.addColorStop(i / 6, `rgb(${r},${gg},${b})`); }
    ctx.fillStyle = cg; ctx.fillRect(bx, by, bw, 5); lab('ρ', bx - 8, by + 6, col, f, 'center');
  }
  function loop(ts) { // 缓慢旋转；离开展区或页面隐藏就停
    st.raf = null; if (G.current !== 'ltb' || document.hidden || !st.m) return;
    if (!st.last || ts - st.last > 33) { const dt = st.last ? Math.min(100, ts - st.last) : 0; st.last = ts; drawMap((st.phi || 0) + dt * 0.00009); }
    st.raf = requestAnimationFrame(loop);
  }
  function animate() { if (reduceMotion || st.raf) return; st.last = 0; st.raf = requestAnimationFrame(loop); }
  // 给图表加深空底和辉光：chart() 画完后，在下面垫背景、在上面叠一层发光描边（只改样子）
  function glow(cv, o) {
    const r = chart(cv, o), { ctx, w, h } = fit(cv);
    ctx.save(); ctx.beginPath(); ctx.rect(r.padL, r.padT, r.pw, r.ph); ctx.clip(); ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const s of (o.series || [])) for (const [lw, a] of [[(s.width || 2) + 7, 0.07], [(s.width || 2) + 3, 0.16]]) {
      ctx.strokeStyle = s.color; ctx.globalAlpha = a; ctx.lineWidth = lw; ctx.setLineDash(s.dash || []); ctx.beginPath(); let pen = false;
      for (let i = 0; i < s.xs.length; i++) { const x = s.xs[i], y = s.ys[i]; if (!isFinite(x) || !isFinite(y) || (o.xlog && x <= 0)) { pen = false; continue; } const px = r.X(x), py = r.Y(y); pen ? ctx.lineTo(px, py) : ctx.moveTo(px, py); pen = true; }
      ctx.stroke();
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'destination-over';
    const pg = ctx.createLinearGradient(0, r.padT, 0, r.padT + r.ph); pg.addColorStop(0, 'rgba(40,60,130,0.22)'); pg.addColorStop(1, 'rgba(10,14,30,0.0)'); ctx.fillStyle = pg; ctx.fillRect(r.padL, r.padT, r.pw, r.ph); // 绘图区的淡光
    ctx.drawImage(backdrop(w, h, 11), 0, 0, w, h); ctx.restore();
    return r;
  }
  function drawProf() {
    const cv = $('c-ltb-prof'), m = st.m, Rmax = Math.max(1.6 * P.r0 + 2 * P.dr, 1200), xs = [], om = [], hp = [], hr = [];
    for (let i = 0; i <= 120; i++) { const r = Math.max(2, Rmax * i / 120); xs.push(r / 1000); om.push(m.OmegaM(r)); hp.push(m.Hperp(r)); hr.push(m.Hpar(r)); }
    const hmax = Math.max(...hp, ...hr) * 1.1, hmin = Math.min(...hp, ...hr) * 0.9;
    glow(cv, { xmin: 0, xmax: Rmax / 1000, ymin: 0, ymax: 1.1, xlabel: 'r（Gpc，今天的共动半径）', ylabel: 'Ω_M（左）', padL: 44,
      series: [{ xs, ys: om, color: CSS('--gold') }, { xs, ys: hp.map((v) => (v - hmin) / (hmax - hmin)), color: CSS('--teal') }, { xs, ys: hr.map((v) => (v - hmin) / (hmax - hmin)), color: CSS('--coral') }],
      vlines: [{ x: P.r0 / 1000, color: CSS('--faint'), label: 'r₀' }] });
    const { ctx, w } = fit(cv); ctx.fillStyle = '#c9d3ee'; ctx.font = '11px JetBrains Mono, monospace'; ctx.textAlign = 'right'; ctx.fillText(`H 刻度：${hmin.toFixed(0)}–${hmax.toFixed(0)} km/s/Mpc`, w - 16, 14);
  }
  function drawHub() {
    const cv = $('c-ltb-hub'), ry = st.ry, Hc = st.m.Hkms(0), L = lcdm(), fr = st.fitR;
    const muEdS = (z, H0) => 5 * Math.log10(2 * LTB.CKMS / H0 * (1 + z) * (1 - 1 / Math.sqrt(1 + z))) + 25;
    const zs = [], dv = [], dl = [], df = []; for (let i = 1; i <= 120; i++) { const z = 0.01 * Math.pow(300, i / 120); if (z > ry.z[ry.z.length - 1]) break; zs.push(z); dv.push(5 * Math.log10(LTB.interp(ry.z, ry.DL, z)) + 25 - muEdS(z, Hc)); dl.push(LTB.interp(L.zs, L.mu, z) - muEdS(z, L.H0)); df.push(5 * Math.log10(LTB.dlFlat(fr.H0, fr.OL, z)) + 25 - muEdS(z, Hc)); }
    glow(cv, { xmin: 0.01, xmax: 3, xlog: true, ymin: -0.3, ymax: 1.2, xlabel: '红移 z', ylabel: 'Δμ = μ − μ_EdS（星等）', padL: 48,
      series: [{ xs: zs, ys: dv, color: CSS('--gold'), width: 2.5 }, { xs: zs, ys: dl, color: CSS('--teal') }, { xs: zs, ys: df, color: CSS('--violet'), dash: [5, 4] }],
      hlines: [{ y: 0, color: CSS('--dim'), label: 'EdS（无空洞、无 Λ，取中心的 H₀）' }], vlines: [{ x: 0.02, color: CSS('--faint') }, { x: 1.2, color: CSS('--faint'), label: '拟合区间' }] });
  }
  function fitCards() {
    const fr = st.fitR, m = st.m, trap = fr.OL > 0.3, uniform = Math.abs(P.Oin - P.Oout) < 1e-9;
    $('ltb-fit').innerHTML = [
      [trap ? 'coral' : 'teal', '按平坦 FLRW 拟合这条哈勃图', `Ω_Λ = ${fr.OL.toFixed(2)}，H₀ = ${fr.H0.toFixed(1)}`, `z ∈ [0.02, 1.2]，残差 rms ${fr.rms.toFixed(3)} 星等（超新星本身的散布约 0.15）${trap ? (uniform ? '——处处一样的开放宇宙也减速得比 EdS 慢（曲率顶了一部分 Λ 的位置）：硬按平坦模型拟合就会"测"出一些 Ω_Λ，但 Ω_Λ ≈ 0.7 的加速它给不出' : '——没有一点暗能量，却"测"出了 Ω_Λ') : (uniform ? '——处处一样，没有空洞可言' : '——这个空洞骗不了人')}`],
      ['gold', '真相', `Ω_Λ = 0，Ω_M：中心 ${P.Oin.toFixed(2)} → 远处 ${P.Oout.toFixed(2)}`, `中心 H₀ = ${m.Hkms(0).toFixed(1)}，远处 ${P.Hout.toFixed(1)} km/s/Mpc；年龄 ${m.t0Gyr.toFixed(2)} Gyr（处处一样）`],
    ].map(([c, k, v, i]) => `<div class="k ${c}"><small>${k}</small><b class="mono" style="font-size:15px">${v}</b><i>${i}</i></div>`).join('');
  }
  function tests() {
    const m = st.m, K = [];
    const Hfar = P.Hout, cmbH0 = 67.4, badH = Math.abs(Hfar - cmbH0) > 5;
    K.push([badH ? 'teal' : 'coral', '远处的 H₀ 对 CMB', `${Hfar.toFixed(1)} vs 67.4 km/s/Mpc`, badH ? 'CMB 和 BAO 看到的是远处的宇宙：这个空洞要求远处的 H₀ 离 Planck 值太远 ✗' : '远处的 H₀ 和 CMB 的值差不多：这一关它过了']);
    const dH = m.Hpar(P.r0) - m.Hperp(P.r0), aniso = Math.abs(dH) > 1;
    K.push([aniso ? 'teal' : 'coral', '空洞边缘的各向异性膨胀', `H_∥ − H_⊥ = ${dH.toFixed(1)} km/s/Mpc`, aniso ? '径向和横向膨胀率不同：BAO 的 Alcock–Paczyński 检验能量出来 ✗' : '几乎各向同性：BAO 看不出']);
    K.push(['teal', '年龄', `${m.t0Gyr.toFixed(2)} Gyr，处处一样`, '同时大爆炸是假设进去的（只留增长模）；放开它就多一个自由函数，但早期宇宙会不均匀得离谱']);
    K.push(['teal', '动力学 SZ 效应', '文献：预言比观测大约 10 倍', '空洞里的星系团相对 CMB 有径向速度，散射出 kSZ 信号（Zhang & Stebbins 2011；Zibin & Moss 2011）✗——本页未算']);
    $('ltb-tests').innerHTML = K.map(([c, k, v, i]) => `<div class="k ${c}"><small>${k}</small><b class="mono" style="font-size:14px">${v}</b><i>${i}</i></div>`).join('');
    dipole();
  }
  function dipole() {
    const m = st.m, d = st.d, dt = LTB.dipole(m, d), obs = 1.23e-3, vkms = dt * LTB.CKMS;
    const noVoid = Math.abs(P.Oin - P.Oout) < 1e-9, frac = Math.pow(d / P.r0, 3), size = P.r0 >= 1000 ? `${(P.r0 / 1000).toFixed(1)} Gpc（${(P.r0 * 3.26 / 1000).toFixed(0)} 亿光年）` : `${P.r0} Mpc（${(P.r0 * 3.26 / 100).toFixed(1)} 亿光年）`;
    $('ltb-dipole').innerHTML = noVoid ? `这组参数处处一样（没有空洞），偏离"中心"没有意义：速度 = 0，偶极 = 0。` : `偏离中心 ${sig(d, 3)} Mpc：相对远处 CMB 的速度 ≈ (H(d) − H_out)·d = <b class="mono">${sig(vkms, 3)} km/s</b>，偶极 ΔT/T ≈ <b class="mono">${dt.toExponential(2)}</b>（观测到的整个偶极 1.23×10⁻³，通常全归给太阳系的运动）。${dt > 0.3 * obs ? '<b style="color:var(--coral)">这么大的额外偶极藏不住：你必须离中心更近。</b>' : `藏在太阳系运动的偶极里还不会露馅——但这要求我们离这个半径 ${size} 的空洞的中心不到 ${sig(d, 2)} Mpc：按体积算是 (d/r₀)³ ≈ ${frac.toExponential(0)} 的巧合（哥白尼原理）。`}`;
  }
  function cards() {
    const m = st.m, ry = st.ry;
    $('ltb-cards').innerHTML = [
      ['gold', '中心的 H₀', `${m.Hkms(0).toFixed(1)} km/s/Mpc`, '由同时大爆炸定出：Ω 越小的壳层，同样的年龄要求越大的 H'],
      Math.abs(P.Oin - P.Oout) < 1e-9 ? ['teal', '空洞边缘', '—', '处处一样：没有边缘'] : ['teal', '空洞边缘的红移', `z(r₀) = ${LTB.interp(ry.r, ry.z, P.r0).toFixed(3)}`, '超新星样本里最远的 z ≈ 1–2：空洞必须大到这个尺度才骗得过'],
      ['violet', '中心密度', `远处的 ${(m.rhoRel(1) * 100).toFixed(0)}%`, '8πGρ = 2M′/(R²R′)'],
    ].map(([c, k, v, i]) => `<div class="k ${c}"><small>${k}</small><b class="mono" style="font-size:15px">${v}</b><i>${i}</i></div>`).join('');
  }
  // ---- 交互 ----
  const chips = $('ltb-presets'); for (const p of PRESETS) { const b = document.createElement('button'); b.className = 'chip'; b.dataset.id = p.id; b.innerHTML = `${p.name}<small>${p.sub}</small>`; b.addEventListener('click', () => { Object.assign(P, p.p); sync(); solveNow(); }); chips.appendChild(b); }
  const bind = (id, fn) => $(id).addEventListener('input', () => { fn(+$(id).value); labels(); solveSoon(); });
  bind('ltb-Oin', (v) => { P.Oin = v; }); bind('ltb-Oout', (v) => { P.Oout = v; }); bind('ltb-r0', (v) => { P.r0 = v; }); bind('ltb-dr', (v) => { P.dr = v; }); bind('ltb-Hout', (v) => { P.Hout = v; });
  $('ltb-d').addEventListener('input', () => { st.d = Math.pow(10, +$('ltb-d').value); labels(); if (st.m) dipole(); });
  window.addEventListener('resize', () => { if (G.current === 'ltb') render(); });
  function enter() { if (!st.m) { sync(); solveNow(); } else render(); }
  window.GENESIS_HALLS = window.GENESIS_HALLS || []; window.GENESIS_HALLS.push((hall) => { G.current = hall; if (hall === 'ltb') enter(); });
})();
