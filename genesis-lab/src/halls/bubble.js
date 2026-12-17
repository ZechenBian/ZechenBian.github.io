// Copyright (c) 2026 Zechen Bian. All rights reserved. 版权所有，保留所有权利。
// Not open source. See LICENSE at the repository root. 非开源，详见仓库根目录 LICENSE。
// 泡泡宇宙展区的页面逻辑：引擎在 bubble.js；这里管泡沫动画、假真空份额图、泡内宇宙、景观彩票。
(function () {
  const G = window.GENESIS, $ = G.$, chart = G.chart, fit = G.fit, sig = G.sig, CSS = G.CSS, toast = G.toast;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const st = { lam: 0.1, land: true, foam: null, playing: false, raf: 0, last: 0, N: 62, hist: [], lastFrac: null, seed: 1, lamCache: new Map(), tries: 0, flashes: [], moved: false };
  // 景观：每个泡的 Λ（相对我们的）从平坦先验 [−5, 300] 抽
  const lamSampler = (rnd) => -5 + 305 * rnd();
  // Λ 相对倍数 x → 创世台参数（物质密度和原初幅度取我们的，保持平坦）
  //   x ≥ 0："今天"取物质密度等于我们今天的那一刻：Ω_m' = 0.315/S，Ω_Λ' = 0.685x/S，H₀' = 67.4√S，S = 0.315 + 0.685x
  //   x < 0：这样的宇宙会回缩，可能根本到不了我们的物质密度，所以把参考时刻放在 ρ_m = 2|ρ_Λ|（回转之前）：Ω_m' = 2，Ω_Λ' = −1，H₀' = 67.4√(0.685|x|)；
  //         那一刻的尺度因子（以我们的为 1）a_ref = [0.315/(2·0.685|x|)]^{1/3}，辐射按 a_ref⁻⁴ 换算；判决看整个一生里扰动最高长到多少，和参考时刻无关
  function paramsFor(x, Ok) {
    const tot = 1 - Math.min(Ok || 0, 0.999);
    if (x >= 0) { const S = 0.315 + 0.685 * x; return { H0: 67.4 * Math.sqrt(S), Om: 0.315 / S * tot, OL: 0.685 * x / S * tot, Or: 9e-5 / S, w: -1, aRef: 1 }; }
    const ax = Math.cbrt(0.315 / (2 * 0.685 * Math.abs(x))), c = 0.685 * Math.abs(x);
    return { H0: 67.4 * Math.sqrt(c), Om: 2 * tot, OL: -1 * tot, Or: 9e-5 * Math.pow(ax, -4) / c, w: -1, aRef: ax };
  }
  function verdictFor(x) {
    const key = Math.round(Math.log(Math.abs(x) + 1e-3) * 10) * Math.sign(x || 1); if (st.lamCache.has(key)) return st.lamCache.get(key);
    let v;
    { try { const P = paramsFor(x, 0); const R = COSMO.solve({ H0: P.H0, Om: P.Om, OL: P.OL, Or: P.Or, w: -1 }, { lite: true }), g = R.growth;
      // 温伯格式的判决看星系尺度（10¹² M☉）：1σ 峰能坍缩 = 星系像我们这里一样常见；只有 3σ 峰能 = 星系稀有；都不能 = 没有星系
      if (R.verdict === 'dead' || !g) { const d = R.diag.find((q) => q.level === 'bad'); v = { verdict: 'dead', why: d ? d.title : '死寂' }; }
      else if (g.dGalMax >= COSMO.DELTA_C) v = { verdict: 'alive', why: '典型星系（1σ 峰）能形成，星系遍地' };
      else if (3 * g.dGalMax >= COSMO.DELTA_C) v = { verdict: 'marginal', why: '只有稀有的 3σ 峰来得及坍缩成星系，然后 Λ 把一切冻住' };
      else v = { verdict: 'dead', why: (x < 0 ? '|Λ| 太大：还没长出星系就回缩了' : 'Λ 太大：连 3σ 峰都没长到坍缩阈值') }; if (x < 0 && v.verdict !== 'dead') v.why += `（Λ < 0：这个宇宙会在 ${sig((R.tEnd + R.age) * COSMO.GYR / P.H0, 2)} Gyr 后大坍缩）`; } catch (e) { v = { verdict: 'dead', why: '解不出' }; } }
    st.lamCache.set(key, v); return v;
  }
  const VCOL = { alive: '#f2c14e', marginal: '#9a7b2e', dead: '#5a5f78' };
  function reset() { st.foam = new BUBBLE.Foam2D({ lam2: st.lam, W: 24, seed: st.seed, lamSampler: st.land ? lamSampler : null }); st.hist = []; st.lastFrac = null; st.flashes = []; st.moved = false; $('bub-move').hidden = true; $('bub-forge-note').textContent = ''; render(); }
  function labels() { $('bub-v-lam').textContent = sig(st.lam, 3) + (st.lam < 2 / Math.PI ? '（永恒）' : '（会终止）'); $('bub-v-N').textContent = st.N.toFixed(1); }
  function render() { drawFoam(); hud(); drawSurv(); inside(); landscape(); }
  // ---- 渲染外观（只管怎么画，不碰任何物理量） ----
  const TAU = Math.PI * 2, HAS_CONIC = typeof CanvasRenderingContext2D !== 'undefined' && 'createConicGradient' in CanvasRenderingContext2D.prototype;
  const starCache = new Map(); // 按画布尺寸缓存的星空底图（离屏画一次，之后每帧贴图）
  function starfield(w, h) {
    const key = w + 'x' + h; if (starCache.has(key)) return starCache.get(key);
    const c = document.createElement('canvas'), d = Math.min(2, window.devicePixelRatio || 1); c.width = Math.max(1, Math.round(w * d)); c.height = Math.max(1, Math.round(h * d));
    const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0);
    const bg = g.createRadialGradient(w * 0.5, h * 0.45, 0, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.6); bg.addColorStop(0, '#0d1026'); bg.addColorStop(0.55, '#070a18'); bg.addColorStop(1, '#02030a'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
    let sd = 977; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); // 固定种子：星空不闪
    const n = Math.round(w * h / 900); for (let i = 0; i < n; i++) { const x = r() * w, y = r() * h, m = r(), rad = m > 0.985 ? 1.3 : (m > 0.9 ? 0.9 : 0.5), al = 0.25 + 0.6 * r() * r(), hue = r() < 0.2 ? '200,215,255' : (r() < 0.15 ? '255,225,190' : '235,238,255');
      if (rad > 1) { const gg = g.createRadialGradient(x, y, 0, x, y, rad * 4); gg.addColorStop(0, `rgba(${hue},${al * 0.5})`); gg.addColorStop(1, `rgba(${hue},0)`); g.fillStyle = gg; g.fillRect(x - rad * 4, y - rad * 4, rad * 8, rad * 8); }
      g.fillStyle = `rgba(${hue},${al})`; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill(); }
    if (starCache.size > 12) starCache.clear(); starCache.set(key, c); return c;
  }
  function backdrop(ctx, w, h, t) { if (G.FX && G.FX.deepSpace) G.FX.deepSpace(ctx, w, h, { seed: 29, palette: 'violet', intensity: 1.15, t: t || 0, vignette: 0.35, stars: 1.1 }); else ctx.drawImage(starfield(w, h), 0, 0, w, h); }
  function vignette(ctx, w, h, k) { const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.hypot(w, h) * 0.58); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${k == null ? 0.6 : k})`); ctx.fillStyle = v; ctx.fillRect(0, 0, w, h); }
  function glowText(ctx, txt, x, y, col) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.95)'; ctx.shadowBlur = 4; ctx.fillStyle = col; ctx.fillText(txt, x, y); ctx.restore(); }
  const rgbOf = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim()); if (!m) return [95, 224, 207]; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  // 肥皂泡式的球：暗色内腔 + 亮边 + 彩虹薄膜 + 高光；颜色只表示判决，和原来一样
  function drawBubble(ctx, x, y, R, col, dead, ph) {
    const [r, g, b] = rgbOf(col), A = (a) => `rgba(${r},${g},${b},${a})`;
    // 外晕（层叠描边代替 shadowBlur，省 GPU）
    if (R > 3) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (const [lw, al] of [[9, 0.05], [5, 0.09], [2.6, 0.16]]) { ctx.strokeStyle = A(dead ? al * 0.6 : al); ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.stroke(); } ctx.restore(); }
    // 内腔：从中心的深色到边缘的染色，像透过薄膜看到的球体
    const inn = ctx.createRadialGradient(x - R * 0.25, y - R * 0.3, R * 0.05, x, y, R);
    if (dead) { inn.addColorStop(0, 'rgba(22,26,44,0.93)'); inn.addColorStop(0.7, 'rgba(10,12,26,0.95)'); inn.addColorStop(0.93, A(0.35)); inn.addColorStop(1, A(0.75)); }
    else { inn.addColorStop(0, A(0.30)); inn.addColorStop(0.35, `rgba(${r * 0.25 | 0},${g * 0.22 | 0},${b * 0.2 | 0},0.93)`); inn.addColorStop(0.78, 'rgba(8,10,20,0.94)'); inn.addColorStop(0.94, A(0.45)); inn.addColorStop(1, A(0.9)); }
    ctx.fillStyle = inn; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
    // 泡里是一个新宇宙：发光的内部（加色），活着的泡里散着星系般的光点
    if (R > 4) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const eg = ctx.createRadialGradient(x, y, 0, x, y, R); eg.addColorStop(0, A(dead ? 0.05 : 0.30)); eg.addColorStop(0.55, A(dead ? 0.03 : 0.10)); eg.addColorStop(0.9, A(dead ? 0.10 : 0.22)); eg.addColorStop(1, A(dead ? 0.2 : 0.5)); ctx.fillStyle = eg; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
      if (!dead && R > 12) { let sd = Math.abs(Math.round(x * 7 + y * 13) | 0) % 2147483646 + 1; const rn = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); const n = Math.min(70, Math.round(R * R / 90)); for (let i = 0; i < n; i++) { const rr = R * 0.92 * Math.sqrt(rn()), th = rn() * TAU, px = x + rr * Math.cos(th), py = y + rr * Math.sin(th), s = 0.5 + rn() * 1.3, gl = ctx.createRadialGradient(px, py, 0, px, py, s * 3); gl.addColorStop(0, `rgba(255,${235 - (rn() * 50 | 0)},${200 - (rn() * 80 | 0)},0.9)`); gl.addColorStop(1, 'rgba(255,200,140,0)'); ctx.fillStyle = gl; ctx.fillRect(px - s * 3, py - s * 3, s * 6, s * 6); } }
      ctx.restore(); }
    if (R < 2) return;
    // 彩虹薄膜（干涉色），慢慢转
    if (R > 6) { let st2; if (HAS_CONIC) { st2 = ctx.createConicGradient(ph + x * 0.01, x, y); const hs = [0, 60, 130, 200, 270, 330, 360]; hs.forEach((hh, i) => st2.addColorStop(i / (hs.length - 1), `hsla(${hh},90%,72%,${dead ? 0.12 : 0.28})`)); } else st2 = `hsla(${(ph * 40) % 360},90%,72%,0.2)`;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = st2; ctx.lineWidth = Math.min(5, 1 + R * 0.06); ctx.beginPath(); ctx.arc(x, y, R - ctx.lineWidth * 0.6, 0, TAU); ctx.stroke(); ctx.restore(); }
    // 亮边
    ctx.strokeStyle = dead ? A(0.75) : `rgba(${Math.min(255, r + 60)},${Math.min(255, g + 60)},${Math.min(255, b + 60)},0.95)`; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.stroke();
    // 左上的镜面高光 + 右下的反光，给一点立体感
    if (R > 8) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const hx = x - R * 0.42, hy = y - R * 0.45, hr = R * 0.38; const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, hr); hg.addColorStop(0, `rgba(255,255,255,${dead ? 0.16 : 0.32})`); hg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,255,255,${dead ? 0.08 : 0.16})`; ctx.lineWidth = Math.max(1, R * 0.04); ctx.beginPath(); ctx.arc(x, y, R * 0.86, Math.PI * 0.15, Math.PI * 0.55); ctx.stroke(); ctx.restore(); }
  }
  // 假真空：发热、微微闪动的 de Sitter 背景（几团慢慢漂的紫红辉光）
  function falseVacuum(ctx, w, h, ph) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const cx = w / 2, cy = h / 2, D = Math.hypot(w, h);
    // 发热的 de Sitter 海：中心最亮，向四周、向深处退去（几层不同尺度的辉光叠成"有深度"的雾）
    const base = ctx.createRadialGradient(cx, cy, 0, cx, cy, D / 2); base.addColorStop(0, 'rgba(190,110,255,0.26)'); base.addColorStop(0.35, 'rgba(140,70,220,0.15)'); base.addColorStop(0.75, 'rgba(70,40,150,0.06)'); base.addColorStop(1, 'rgba(20,10,60,0)'); ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) { const depth = i / 8, a = ph * (0.05 + 0.03 * i) + i * 2.3, rr = 0.15 + 0.32 * (1 - depth), bx = cx + w * rr * Math.cos(a), by = cy + h * rr * 0.9 * Math.sin(a * 1.21 + i), br = Math.min(w, h) * (0.10 + 0.32 * (1 - depth)) * (1 + 0.08 * Math.sin(ph * 0.6 + i)), al = (0.05 + 0.05 * (1 - depth)) * (1 + 0.3 * Math.sin(ph * 1.3 + i * 1.7));
      const gg = ctx.createRadialGradient(bx, by, 0, bx, by, br); const hue = [[255, 110, 200], [170, 120, 255], [110, 150, 255]][i % 3]; gg.addColorStop(0, `rgba(${hue},${al})`); gg.addColorStop(0.5, `rgba(${hue},${al * 0.35})`); gg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gg; ctx.fillRect(bx - br, by - br, 2 * br, 2 * br); }
    // 量子涨落的微光：细碎的亮点在海面上闪（固定种子，随时间呼吸）
    let sd = 4242; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 160; i++) { const x = r() * w, y = r() * h, k = 0.5 + 0.5 * Math.sin(ph * (0.8 + 2 * r()) + 6.28 * r()), d = Math.hypot(x - cx, y - cy) / (D / 2), al = 0.35 * k * k * (1 - d * 0.8); if (al < 0.02) continue; ctx.fillStyle = `rgba(230,200,255,${al})`; ctx.fillRect(x, y, 1.2, 1.2); }
    ctx.restore();
  }
  // 远处的泡沫（纯装饰，只画在最底层、很暗）：表示窗口外的假真空海里新泡永远在冒——永恒暴胀的"无穷无尽"
  function farFoam(ctx, w, h, ph) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; let sd = 7177; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * h, R0 = 2 + 16 * r() * r(), life = (ph * (0.05 + 0.06 * r()) + r()) % 1, R = R0 * (0.3 + 1.4 * life), al = 0.16 * Math.sin(Math.PI * life);
      ctx.strokeStyle = `rgba(200,170,255,${al})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.stroke(); const g = ctx.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, `rgba(160,130,255,${al * 0.35})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(x - R, y - R, 2 * R, 2 * R); }
    ctx.restore();
  }
  function drawFoam() {
    const cv = $('c-bub-foam'), { ctx, w, h } = fit(cv), F = st.foam, ph = performance.now() / 1000;
    backdrop(ctx, w, h, ph); falseVacuum(ctx, w, h, ph);
    const sc = Math.min(w, h) / F.W, cx = w / 2, cy = h / 2;
    const tags = [];
    const paint = (c) => {
    const bs = F.bubbles.slice().sort((a, b) => a.tn - b.tn); // 老泡先画
    
    for (const b of bs) { const p = F.phys(b); const x = cx + p.x * sc, y = cy + p.y * sc, R = p.R * sc; if (R < 0.3) continue;
      const v = st.land ? verdictFor(b.lam) : null; const col = v ? VCOL[v.verdict] : '#5fe0cf';
      drawBubble(c, x, y, R, v && v.verdict === 'dead' ? '#8a93b8' : col, !!(v && v.verdict === 'dead'), ph * 0.4 + b.id);
      if (st.land && R > 26 && (Math.abs(y - cy) > 18 || Math.abs(x - cx) > 60)) tags.push([`Λ = ${sig(b.lam, 2)}×`, x, y + R + 14, v.verdict === 'dead' ? '#c3c9e6' : col]); } // 挨着"你"的标签就不写，免得叠在一起
    // 碰撞线（最近的）：发光的接缝
    const now = F.t; st.flashes = st.flashes.filter((f) => now - f.t < 1.2);
    c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
    for (const f of st.flashes) { const A = F.bubbles.find((b) => b.id === f.a), B = F.bubbles.find((b) => b.id === f.b); if (!A || !B) continue; const pa = F.phys(A), pb = F.phys(B); const d = Math.hypot(pb.x - pa.x, pb.y - pa.y); if (d < 1e-9) continue; const aa = (pa.R * pa.R - pb.R * pb.R + d * d) / (2 * d), hh2 = pa.R * pa.R - aa * aa; if (hh2 <= 0) continue; const hh = Math.sqrt(hh2), ux = (pb.x - pa.x) / d, uy = (pb.y - pa.y) / d, mx = pa.x + ux * aa, my = pa.y + uy * aa;
      const k = 1 - (now - f.t) / 1.2, x1 = cx + (mx - uy * hh) * sc, y1 = cy + (my + ux * hh) * sc, x2 = cx + (mx + uy * hh) * sc, y2 = cy + (my - ux * hh) * sc;
      for (const [lw, c] of [[12, `rgba(120,200,255,${0.10 * k})`], [6, `rgba(170,225,255,${0.25 * k})`], [2, `rgba(255,255,255,${0.95 * k})`]]) { c.strokeStyle = c; c.lineWidth = lw; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
      const fx = cx + mx * sc, fy = cy + my * sc, fr = 10 + 8 * k, fg = c.createRadialGradient(fx, fy, 0, fx, fy, fr); fg.addColorStop(0, `rgba(255,255,255,${0.5 * k})`); fg.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = fg; c.fillRect(fx - fr, fy - fr, 2 * fr, 2 * fr); }
    c.restore();
    };
    if (G.FX && G.FX.bloom) G.FX.bloom(ctx, paint, { w, h, strength: 1.0 }); else paint(ctx);
    vignette(ctx, w, h, 0.55);
    ctx.font = '11px JetBrains Mono, monospace'; ctx.textAlign = 'center'; for (const [t, x, y, c] of tags) { const tw = ctx.measureText(t).width; ctx.fillStyle = 'rgba(4,3,12,0.62)'; ctx.fillRect(x - tw / 2 - 4, y - 11, tw + 8, 15); glowText(ctx, t, x, y, c); }
    // 你：发光的点
    { const yc = F.engulfed ? CSS('--coral') : '#ffffff', hg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 16); hg.addColorStop(0, 'rgba(255,255,255,0.55)'); hg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = hg; ctx.fillRect(cx - 16, cy - 16, 32, 32); ctx.fillStyle = yc; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, 7 + 1.5 * Math.sin(ph * 3), 0, TAU); ctx.stroke(); }
    ctx.font = '600 12px Space Grotesk, sans-serif'; ctx.textAlign = 'center'; glowText(ctx, F.engulfed ? '你（已在泡里）' : '你（假真空）', cx, cy - 11, '#f4f6ff');
    // 哈勃半径比例尺
    const gold = CSS('--gold'); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(242,193,78,0.25)'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(12, h - 14); ctx.lineTo(12 + sc, h - 14); ctx.stroke(); ctx.restore();
    ctx.strokeStyle = gold; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(12, h - 14); ctx.lineTo(12 + sc, h - 14); ctx.stroke(); ctx.font = '11px Space Grotesk, sans-serif'; ctx.textAlign = 'left'; glowText(ctx, '1/H（哈勃半径）', 12, h - 20, gold);
    ctx.textAlign = 'right'; glowText(ctx, st.land ? '亮金 = 星系遍地　暗金 = 只有稀有星系　灰 = 没有星系' : '青 = 真空泡（里面是开放宇宙）', w - 10, h - 8, '#c9cde3');
  }
  // 播放停下时也让假真空和泡膜慢慢闪（轻量：只重画泡沫这一张，约 20 帧每秒）
  let idleRaf = 0, idleLast = 0;
  function idle(now) { idleRaf = 0; if (st.playing || G.current !== 'bubble' || !st.foam || document.hidden) return; if (now - idleLast > 50) { idleLast = now; drawFoam(); } idleRaf = requestAnimationFrame(idle); }
  function kickIdle() { if (!idleRaf) idleRaf = requestAnimationFrame(idle); }
  function hud() {
    const F = st.foam, p = BUBBLE.survival2(st.lam, F.t), e = BUBBLE.eternal2(st.lam);
    $('bub-t').textContent = `Ht = ${F.t.toFixed(2)}`;
    const filled = st.lastFrac !== null && st.lastFrac < 0.05;
    const K = [['gold', '窗口里的泡', String(F.bubbles.length), `累计成核 ${F.nNuc}，碰撞 ${F.collisions.length} 次`], ['teal', '窗口里的假真空份额', st.lastFrac === null ? '—' : (st.lastFrac * 100).toFixed(0) + '%', st.moved ? `解析 p(t) = ${(p * 100).toFixed(0)}%；换过点之后窗口是围着一个还活着的点取的，份额必然偏高，不再和 p(t) 可比` : `解析 p(t) = ${(p * 100).toFixed(0)}%；单次模拟涨落大：早成核的一个大泡就能吃掉一大片`], [e.eternal ? 'violet' : 'coral', '全空间的假真空面积', `∝ e^{${e.exponent.toFixed(2)}·Ht}`, e.eternal ? ('指数为正：暴胀永恒，泡永远填不满全空间' + (filled ? '——窗口是固定物理大小的一小块，被填满只是你这一块到头了；窗口外空间翻了 e^{2Ht} 倍，新泡还在无穷无尽地冒' : '')) : '指数为负：泡会填满空间，暴胀终止']];
    $('bub-forge').disabled = !F.engulfed; $('bub-forge').textContent = F.engulfed ? `把这个泡（Λ = ${st.land ? sig(F.engulfed.bubble.lam, 2) + '× 我们的' : '我们的'}）里的宇宙装进创世台 →` : '被吞没后：把这个泡里的宇宙装进创世台 →';
    if (F.engulfed) { const b = F.engulfed.bubble, v = st.land ? verdictFor(b.lam) : null; K.push([v ? (v.verdict === 'alive' ? 'gold' : (v.verdict === 'marginal' ? 'violet' : 'coral')) : 'teal', '你被吞没了', `Ht = ${F.engulfed.t.toFixed(2)}${st.land ? `，这个泡的 Λ = ${sig(b.lam, 2)}× 我们的` : ''}`, v ? (v.verdict === 'alive' ? '运气好：' + v.why : (v.verdict === 'marginal' ? '勉强：' + v.why : `死寂：${v.why}`)) : '这里暴胀结束，一个开放宇宙开始']); $('bub-move').hidden = false; }
    $('bub-hud').innerHTML = K.map(([c, k, v, i]) => `<div class="k ${c}"><small>${k}</small><b class="mono" style="font-size:15px">${v}</b><i>${i}</i></div>`).join('');
  }
  function drawSurv() {
    const cv = $('c-bub-surv'), T = Math.max(6, st.foam.t + 0.5), xs = [], ys = []; for (let i = 0; i <= 100; i++) { const t = T * i / 100; xs.push(t); ys.push(BUBBLE.survival2(st.lam, t)); }
    chart(cv, { xmin: 0, xmax: T, ymin: 0, ymax: 1.05, xlabel: 'Ht', ylabel: '还在假真空的概率', padL: 44, series: [{ xs, ys, color: CSS('--gold') }], points: st.hist.length ? [{ xs: st.hist.map((h) => h[0]), ys: st.hist.map((h) => h[1]), color: CSS('--teal'), r: 2.5 }] : [], vlines: [{ x: st.foam.t, color: CSS('--dim') }] });
    { const { ctx, w, h } = fit(cv); survGlow(ctx, w, h, T, xs, ys); ctx.fillStyle = '#b9bfd8'; ctx.font = '11px Space Grotesk'; ctx.textAlign = 'center'; ctx.fillText('现在', 44 + (w - 44 - 14) * st.foam.t / T, h - 36); }
    const e2 = BUBBLE.eternal2(st.lam);
    $('bub-fate').innerHTML = [[e2.eternal ? 'violet' : 'coral', '二维切片', `2 − πλ/H³ = ${e2.exponent.toFixed(2)}`, `阈值 λ/H³ = 2/π = ${e2.critical.toFixed(3)}`], ['violet', '三维的同一条规则', '3 − (4π/3)λ/H⁴', `阈值 λ/H⁴ = 9/4π = ${(9 / (4 * Math.PI)).toFixed(3)}（Guth & Weinberg 1983）`]].map(([c, k, v, i]) => `<div class="k ${c}"><small>${k}</small><b class="mono" style="font-size:15px">${v}</b><i>${i}</i></div>`).join('');
  }
  // ②的外观：在通用图表上加深空底、曲线下的渐变和辉光（坐标映射与 chart 的 padL 44 / padR 14 / padT 12 / padB 34 一致）
  function survGlow(ctx, w, h, T, xs, ys) {
    const pL = 44, pR = 14, pT = 12, pB = 34, pw = w - pL - pR, ph = h - pT - pB, X = (t) => pL + t / T * pw, Y = (y) => pT + ph - y / 1.05 * ph;
    ctx.save(); ctx.globalCompositeOperation = 'destination-over'; const bg = ctx.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#0c1024'); bg.addColorStop(1, '#03040c'); ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.rect(pL, pT, pw, ph); ctx.clip();
    const ag = ctx.createLinearGradient(0, pT, 0, pT + ph); ag.addColorStop(0, 'rgba(242,193,78,0.30)'); ag.addColorStop(1, 'rgba(242,193,78,0.02)'); ctx.fillStyle = ag; ctx.beginPath(); ctx.moveTo(X(xs[0]), Y(0)); for (let i = 0; i < xs.length; i++) ctx.lineTo(X(xs[i]), Y(ys[i])); ctx.lineTo(X(xs[xs.length - 1]), Y(0)); ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
    for (const [lw, al] of [[10, 0.06], [5, 0.14]]) { ctx.strokeStyle = `rgba(242,193,78,${al})`; ctx.lineWidth = lw; ctx.beginPath(); for (let i = 0; i < xs.length; i++) { const px = X(xs[i]), py = Y(ys[i]); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke(); }
    for (const q of st.hist) { const px = X(q[0]), py = Y(q[1]), gg = ctx.createRadialGradient(px, py, 0, px, py, 7); gg.addColorStop(0, 'rgba(95,224,207,0.45)'); gg.addColorStop(1, 'rgba(95,224,207,0)'); ctx.fillStyle = gg; ctx.fillRect(px - 7, py - 7, 14, 14); }
    const nx = X(st.foam.t); if (nx >= pL && nx <= pL + pw) { const ng = ctx.createLinearGradient(nx - 10, 0, nx + 10, 0); ng.addColorStop(0, 'rgba(180,200,255,0)'); ng.addColorStop(0.5, 'rgba(180,200,255,0.12)'); ng.addColorStop(1, 'rgba(180,200,255,0)'); ctx.fillStyle = ng; ctx.fillRect(nx - 10, pT, 20, ph); }
    ctx.restore();
  }
  function inside() {
    const F = st.foam, Ok = BUBBLE.interiorCurvature(st.N), Rc = Ok > 0 ? 1 / Math.sqrt(Ok) * 299792.458 / 67.4 / 1000 : Infinity; const K = [];
    K.push(['teal', '今天的曲率 Ω_k', Ok >= 1 ? '≈ 1（曲率主导，没长出结构）' : sig(Ok, 2), Ok >= 1 ? '泡里暴胀太短' : `开放宇宙，曲率半径 ≈ ${sig(Rc, 2)} Gpc；Planck 的上限 |Ω_k| < 0.002 ${Ok < 0.002 ? '✓' : '✗（会被测到）'}`]);
    if (F.engulfed) { const b = F.engulfed.bubble; if (st.land) { const v = verdictFor(b.lam); K.push([v.verdict === 'alive' ? 'gold' : (v.verdict === 'marginal' ? 'violet' : 'coral'), '你的泡抽到的 Λ', `${sig(b.lam, 2)} × 我们的`, v.verdict === 'alive' ? '星系遍地——第 ' + st.tries + ' 个泡才抽到' : (v.verdict === 'marginal' ? `只有稀有星系（已经试了 ${st.tries} 个泡）` : `死寂：${v.why}（已经试了 ${st.tries} 个泡）`)]); } K.push(['violet', '这个泡撞过别的泡', `${b.hit.size} 次`, b.hit.size ? 'CMB 上会有圆盘状的温度斑（AJK 2007）' : '没有碰撞印记']); }
    else K.push(['gold', '你还在假真空里', '等着被吞', '或者按播放']);
    $('bub-inside').innerHTML = K.map(([c, k, v, i]) => `<div class="k ${c}"><small>${k}</small><b class="mono" style="font-size:15px">${v}</b><i>${i}</i></div>`).join('');
  }
  function landscape() {
    const cv = $('c-bub-land'), { ctx, w, h } = fit(cv); { const bg = ctx.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#0c1024'); bg.addColorStop(1, '#03040c'); ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h); }
    if (!st.land) { ctx.fillStyle = CSS('--dim'); ctx.font = '13px Space Grotesk'; ctx.textAlign = 'center'; ctx.fillText('勾上①里的"景观"再看', w / 2, h / 2); $('bub-landcards').innerHTML = ''; return; }
    // 先验 [−5, 300]：按 x 分 60 格，每格判一次（缓存）
    const n = 120, padL = 40, padB = 30, pw = w - padL - 12, ph = h - 16 - padB; let alive = 0, marg = 0, firstBad = null, firstMarg = null;
    for (let i = 0; i < n; i++) { const x = -5 + 305 * (i + 0.5) / n, v = verdictFor(x); if (v.verdict === 'alive') alive++; else if (v.verdict === 'marginal') marg++; if (x > 1 && v.verdict === 'dead' && firstBad === null) firstBad = x; if (x > 1 && v.verdict !== 'alive' && firstMarg === null) firstMarg = x; ctx.fillStyle = VCOL[v.verdict]; ctx.fillRect(padL + pw * i / n, 16, pw / n + 0.5, ph); }
    { ctx.save(); const sh = ctx.createLinearGradient(0, 16, 0, 16 + ph); sh.addColorStop(0, 'rgba(255,255,255,0.22)'); sh.addColorStop(0.12, 'rgba(255,255,255,0.05)'); sh.addColorStop(0.6, 'rgba(0,0,0,0.12)'); sh.addColorStop(1, 'rgba(0,0,0,0.45)'); ctx.fillStyle = sh; ctx.fillRect(padL, 16, pw, ph); // 柔和的圆柱光照：上亮下暗
      ctx.restore();
      ctx.strokeStyle = 'rgba(200,210,255,0.18)'; ctx.lineWidth = 1; ctx.strokeRect(padL + 0.5, 16.5, pw - 1, ph - 1); }
    ctx.fillStyle = '#b9bfd8'; ctx.font = '11px JetBrains Mono, monospace'; ctx.textAlign = 'center'; for (const x of [0, 50, 100, 150, 200, 250, 300]) ctx.fillText(String(x), padL + pw * (x + 5) / 305, h - padB + 14);
    ctx.font = '12px Space Grotesk, sans-serif'; ctx.fillText('Λ / Λ_我们（平坦先验 −5 … 300）', padL + pw / 2, h - 4);
    const xo = padL + pw * 6 / 305; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(xo, 10); ctx.lineTo(xo, 16 + ph); ctx.stroke(); ctx.restore(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(xo, 10); ctx.lineTo(xo, 16 + ph); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText('我们 (1×)', xo + 4, 12);
    // 边界标注（亮金段太窄，单靠颜色看不见）
    ctx.font = '10px JetBrains Mono, monospace'; if (firstMarg !== null) { const xm = padL + pw * (firstMarg + 5) / 305; ctx.fillStyle = VCOL.alive; ctx.textAlign = 'left'; ctx.fillText(`遍地 ≲ ${sig(firstMarg, 2)}×`, xm + 3, 44); } if (firstBad !== null) { const xb = padL + pw * (firstBad + 5) / 305; ctx.strokeStyle = '#fff'; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(xb, 16); ctx.lineTo(xb, 16 + ph); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = '#fff'; ctx.textAlign = 'right'; ctx.fillText(`有星系 ≲ ${sig(firstBad, 3)}×`, xb - 3, 28); }
    // 泡的样本直方（当前窗口里的泡）
    const F = st.foam; ctx.fillStyle = 'rgba(255,255,255,0.8)'; for (const b of F.bubbles) { const u = (b.lam + 5) / 305; ctx.fillRect(padL + pw * u, 16 + ph - 6, 2, 6); }
    $('bub-landcards').innerHTML = [['gold', '有星系的 Λ', firstBad !== null ? `Λ ≲ ${sig(firstBad, 3)} × 我们的` : '整条先验都行', `温伯格 1987 年的粗略上限是观测值的几百倍（要求 z ≈ 4 前能形成星系）；星系像我们这里一样遍地则要 Λ ≲ ${firstMarg !== null ? sig(firstMarg, 2) : '?'}×；负的 Λ 让宇宙回缩，|Λ| 不太大时星系照样形成`], ['coral', '彩票中奖率', `${(alive / n * 100).toFixed(0)}% / ${((alive + marg) / n * 100).toFixed(0)}%`, `星系遍地 / 至少有稀有星系；画面里的泡：${F.bubbles.filter((b) => verdictFor(b.lam).verdict === 'alive').length} 遍地、${F.bubbles.filter((b) => verdictFor(b.lam).verdict === 'marginal').length} 稀有、${F.bubbles.filter((b) => verdictFor(b.lam).verdict === 'dead').length} 死寂`]].map(([c, k, v, i]) => `<div class="k ${c}"><small>${k}</small><b class="mono" style="font-size:15px">${v}</b><i>${i}</i></div>`).join('');
  }
  function tick(now) {
    if (!st.playing || G.current !== 'bubble') { st.playing = false; $('bub-play').textContent = '▶ 播放'; kickIdle(); return; }
    const dt = st.last ? Math.min(0.05, (now - st.last) / 1000) : 0; st.last = now; const F = st.foam, before = F.collisions.length, wasEng = !!F.engulfed;
    F.step(dt * 0.6); for (let k = before; k < F.collisions.length; k++) st.flashes.push(F.collisions[k]);
    if (!wasEng && F.engulfed) { st.tries++; toast('你被一个真空泡吞没了——这里暴胀结束'); }
    if (Math.floor(F.t * 4) !== Math.floor((F.t - dt * 0.6) * 4)) { st.lastFrac = F.falseFraction(1500); st.hist.push([F.t, st.lastFrac]); drawSurv(); inside(); landscape(); }
    drawFoam(); hud(); st.raf = requestAnimationFrame(tick);
  }
  $('bub-play').addEventListener('click', () => { st.playing = !st.playing; $('bub-play').textContent = st.playing ? '⏸ 暂停' : '▶ 播放'; if (st.playing) { st.last = 0; st.raf = requestAnimationFrame(tick); } else kickIdle(); });
  $('bub-reset').addEventListener('click', () => { st.seed = (st.seed * 13 + 5) % 1009 + 1; st.tries = 0; reset(); });
  $('bub-move').addEventListener('click', () => { if (st.foam.relocate()) { $('bub-move').hidden = true; st.moved = true; $('bub-forge-note').textContent = ''; render(); toast('换到了一个还在假真空的点'); } else toast('窗口里已经没有假真空了：按重来'); });
  $('bub-lam').addEventListener('input', () => { st.lam = Math.pow(10, +$('bub-lam').value); labels(); st.foam.lam = st.lam; drawSurv(); hud(); });
  $('bub-land').addEventListener('change', () => { st.land = $('bub-land').checked; reset(); });
  $('bub-N').addEventListener('input', () => { st.N = +$('bub-N').value; labels(); inside(); });
  $('bub-forge').addEventListener('click', () => { // 装进创世台：和④的判决用同一套换算（paramsFor），物质密度和辐射取我们的，Ω_m + Ω_Λ = 1 − Ω_k
    const Ok = BUBBLE.interiorCurvature(st.N), F = st.foam; if (!F.engulfed) { toast('还在假真空里：等被吞没，或按播放'); return; } const x = st.land ? F.engulfed.bubble.lam : 1, P = paramsFor(x, Ok);
    G.forge.setParams({ H0: +P.H0.toFixed(2), Om: +P.Om.toFixed(4), OL: +P.OL.toFixed(4), Or: +P.Or.toPrecision(3), w: -1 }); $('bub-forge-note').textContent = `已装入：H₀′ = ${P.H0.toFixed(1)}，Ω_m = ${P.Om.toFixed(4)}，Ω_Λ = ${P.OL.toFixed(3)}，Ω_k ≈ ${Ok.toExponential(1)}` + (x < 0 ? `（Λ < 0：参考时刻取 ρ_m = 2|ρ_Λ|，a_ref = ${P.aRef.toFixed(2)}）` : '（物质密度取我们的，所以 H₀′ = 67.4√(0.315+0.685x)）'); G.show('forge'); window.scrollTo({ top: 0 }); });
  window.addEventListener('resize', () => { if (G.current === 'bubble') render(); });
  function enter() { if (!st.foam) { labels(); reset(); } else render(); kickIdle(); }
  function leave() { st.playing = false; $('bub-play').textContent = '▶ 播放'; }
  window.GENESIS_HALLS = window.GENESIS_HALLS || []; window.GENESIS_HALLS.push((hall) => { G.current = hall; if (hall === 'bubble') enter(); else leave(); });
})();
