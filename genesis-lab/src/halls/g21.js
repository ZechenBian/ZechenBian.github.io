// Copyright (c) 2026 Zechen Bian. All rights reserved. 版权所有，保留所有权利。
// Not open source. See LICENSE at the repository root. 非开源，详见仓库根目录 LICENSE。
// 2+1 维引力展区的页面逻辑：引擎在 gravity21.js；这里管锥的双像（剪开/粘上两张图）、BTZ 轨道与有效势、2+1 维宇宙学曲线。
(function () {
  const G = window.GENESIS, $ = G.$, chart = G.chart, fit = G.fit, sig = G.sig, CSS = G.CSS;
  const st = { delta: 0.6, src: [5.5, 0.9], O: [-3, 0], drag: false, M: 1, ell: 1, E: 5, L: 1.5, kind: 'massive', orbit: null, anim: 0, raf: 0, flrw: null };
  function labels() { $('g21-v-delta').textContent = st.delta.toFixed(2) + ' rad = ' + (st.delta * 180 / Math.PI).toFixed(0) + '°'; $('g21-v-M').textContent = st.M.toFixed(2); $('g21-v-E').textContent = st.E.toFixed(2); $('g21-v-L').textContent = st.L.toFixed(2); }
  // ---- ① 锥 ----
  function cone() {
    const d = st.delta, O = st.O; let S = st.src; // 光源必须在图上：不在就推到最近的边外一点
    if (!GRAVITY21.inChart(S[0], S[1], d)) { const r = Math.hypot(S[0], S[1]); let ph = Math.atan2(S[1], S[0]); if (ph < 0) ph += 2 * Math.PI; ph = ph < Math.PI ? d / 2 + 0.01 : 2 * Math.PI - d / 2 - 0.01; S = [r * Math.cos(ph), r * Math.sin(ph)]; st.src = S; }
    const im = GRAVITY21.images(O, S, d); drawCut(im); drawGlue(im);
    const sep = im.length === 2 ? Math.abs(im[0].dir - im[1].dir) : 0;
    $('g21-cone-cards').innerHTML = [[im.length === 2 ? 'gold' : 'teal', '你看到几个像', String(im.length), im.length === 2 ? `两像夹角 ${(sep * 180 / Math.PI).toFixed(1)}°（远处光源 → δ = ${(d * 180 / Math.PI).toFixed(0)}°）` : '光源不在质点背后：只有一个像'], ['violet', '质量', `m = δ/8πG = ${(d / (8 * Math.PI)).toFixed(3)} /G`, d > 1e-6 ? `这样的质点 ${(2 * Math.PI / d).toFixed(1)} 个（总亏角 2π）远处就合拢成圆柱，${(4 * Math.PI / d).toFixed(1)} 个（4π）闭合成球` : '没有质量：平面就是平面']].map(([c, k, v, i]) => `<div class="k ${c}"><small>${k}</small><b class="mono" style="font-size:15px">${v}</b><i>${i}</i></div>`).join('');
  }
  // ---- 画面风格：深空底、星点、暗角、发光线（只管怎么画，数值全来自引擎）----
  const DPR = Math.min(2, window.devicePixelRatio || 1), starCache = {};
  function starLayer(w, h) { const k = w + 'x' + h; if (starCache[k]) return starCache[k]; const c = document.createElement('canvas'); c.width = Math.round(w * DPR); c.height = Math.round(h * DPR); const x = c.getContext('2d'); x.scale(DPR, DPR); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const n = Math.round(w * h / 900); for (let i = 0; i < n; i++) { const px = rnd() * w, py = rnd() * h, m = rnd(), r = m > 0.97 ? 1.3 : (m > 0.8 ? 0.9 : 0.55); x.globalAlpha = 0.25 + 0.6 * rnd() * (m > 0.8 ? 1 : 0.6); x.fillStyle = m > 0.93 ? '#ffe3c2' : (m > 0.86 ? '#c8d6ff' : '#ffffff'); x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill(); } starCache[k] = c; return c; }
  function space(ctx, w, h, tint, o) { if (G.FX && G.FX.deepSpace) { G.FX.deepSpace(ctx, w, h, Object.assign({ seed: 21, palette: 'indigo', intensity: 0.9, vignette: 0.45 }, o || {})); return; } const g = ctx.createRadialGradient(w * 0.5, h * 0.45, 0, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.6); g.addColorStop(0, tint || '#121a36'); g.addColorStop(0.55, '#080c1c'); g.addColorStop(1, '#030409'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.drawImage(starLayer(w, h), 0, 0, w, h); }
  function vignette(ctx, w, h) { const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.62); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.6)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
  // 分层描边模拟辉光：宽而淡 → 窄而亮 → 白芯
  function glow(ctx, color, width, path, core) { ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = color; for (const [k, a] of [[6, 0.07], [3, 0.16], [1.6, 0.4]]) { ctx.globalAlpha = a; ctx.lineWidth = width * k; ctx.beginPath(); path(ctx); ctx.stroke(); } ctx.globalAlpha = 1; ctx.lineWidth = width; ctx.beginPath(); path(ctx); ctx.stroke(); if (core !== false) { ctx.globalAlpha = 0.7; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(0.6, width * 0.35); ctx.beginPath(); path(ctx); ctx.stroke(); } ctx.restore(); }
  function orb(ctx, x, y, r, color) { const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4); g.addColorStop(0, color); g.addColorStop(0.25, color); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.save(); ctx.globalAlpha = 0.45; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 4, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; const c = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, 0, x, y, r); c.addColorStop(0, '#fff'); c.addColorStop(0.45, color); c.addColorStop(1, color); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
  function label(ctx, text, x, y, color, align) { ctx.save(); ctx.font = '11px Space Grotesk, sans-serif'; ctx.textAlign = align || 'left'; ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 4; ctx.fillStyle = color || '#d9e0f5'; ctx.fillText(text, x, y); ctx.restore(); }
  function drawCut(im) {
    const cv = $('c-g21-cut'), { ctx, w, h } = fit(cv), d = st.delta, sc = Math.min(w, h) / 14, cx = w / 2, cy = h / 2, X = (p) => cx + p[0] * sc, Y = (p) => cy - p[1] * sc;
    space(ctx, w, h, null, { seed: 5, palette: 'teal', intensity: 0.7, dim: 0.15 });
    // 平面上的淡网格（只是坐标参照）
    ctx.save(); ctx.strokeStyle = 'rgba(140,160,230,0.10)'; ctx.lineWidth = 1; for (let r = 2; r <= 10; r += 2) { ctx.beginPath(); ctx.arc(cx, cy, r * sc, 0, Math.PI * 2); ctx.stroke(); } ctx.restore();
    // 楔（去掉的部分）：从顶点向外渐隐的红色
    const wg = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.75); wg.addColorStop(0, 'rgba(255,111,135,0.45)'); wg.addColorStop(0.4, 'rgba(255,111,135,0.16)'); wg.addColorStop(1, 'rgba(255,111,135,0.03)'); ctx.fillStyle = wg; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, w, -d / 2, d / 2); ctx.closePath(); ctx.fill();
    ctx.save(); ctx.setLineDash([4, 4]); for (const s of [1, -1]) glow(ctx, CSS('--coral'), 1, (c) => { c.moveTo(cx, cy); c.lineTo(cx + w * Math.cos(s * d / 2), cy - w * Math.sin(s * d / 2)); }, false); ctx.restore();
    // 光线：直线 O→像的目标
    for (const q of im) { glow(ctx, q.copy === 0 ? CSS('--gold') : CSS('--teal'), 2, (c) => { c.moveTo(X(st.O), Y(st.O)); c.lineTo(X(q.target), Y(q.target)); }); if (q.copy !== 0) { ctx.globalAlpha = 0.75; orb(ctx, X(q.target), Y(q.target), 4.5, CSS('--teal')); ctx.globalAlpha = 1; } }
    orb(ctx, cx, cy, 3.5, '#ffffff'); orb(ctx, X(st.src), Y(st.src), 5.5, CSS('--gold')); orb(ctx, X(st.O), Y(st.O), 5, CSS('--violet'));
    vignette(ctx, w, h);
    label(ctx, w < 330 ? '剪开的平面：去掉红楔，虚线粘合；光是直线' : '剪开的平面：红楔去掉，两条虚线粘在一起；光是直线', 6, 14); label(ctx, '紫 = 你　金 = 光源（拖）　青 = 光源的副本', 6, h - 8, '#b9c3e2');
  }
  // 粘起来的锥画成三维锥面：平面上 (r, φ) 粘合后角度 θ = glue 给的角，嵌入成半顶角 α 的锥，sin α = 1 − δ/2π（等距嵌入，长度不变）
  const coneCache = {};
  function coneView(w, h, d, R) {
    const sa = 1 - d / (2 * Math.PI), ca = Math.sqrt(Math.max(0, 1 - sa * sa)), e = 62 * Math.PI / 180, ce = Math.cos(e), se = Math.sin(e), D = 34, sc = Math.min(w, h) / (2.25 * R * sa + 1.2), cx = w / 2, cy0 = h / 2 - 0.03 * h;
    const pr = (r, th) => { const x = r * sa * Math.cos(th), y = r * sa * Math.sin(th), z = -r * ca, dep = y * ce - z * se, v = y * se + z * ce, f = D / (D + dep); return [cx + x * f * sc, cy0 - (v + R * ca * ce) * f * sc, dep]; };
    return { sa, ca, pr };
  }
  function coneSurface(w, h, d, R, V) {
    const k = [w, h, d, R].join(); if (coneCache.k === k) return coneCache.c; const c = document.createElement('canvas'); c.width = Math.round(w * DPR); c.height = Math.round(h * DPR); const x = c.getContext('2d'); x.scale(DPR, DPR);
    const { sa, ca, pr } = V, nr = 14, ns = 72, L = [-0.5, -0.55, 0.67], quads = [];
    // 地面上的柔光（锥底投下的光晕）
    const b0 = pr(R, -Math.PI / 2), b1 = pr(R, Math.PI / 2), bc = [(b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2], g = x.createRadialGradient(bc[0], bc[1], 0, bc[0], bc[1], Math.max(40, Math.abs(b0[1] - b1[1]) * 0.9)); g.addColorStop(0, 'rgba(110,130,255,0.18)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < nr; i++) for (let j = 0; j < ns; j++) { const r0 = R * i / nr, r1 = R * (i + 1) / nr, t0 = 2 * Math.PI * j / ns, t1 = 2 * Math.PI * (j + 1) / ns, p = [pr(r0, t0), pr(r1, t0), pr(r1, t1), pr(r0, t1)], tm = (t0 + t1) / 2, n = [ca * Math.cos(tm), ca * Math.sin(tm), sa], lam = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]), rim = (r0 + r1) / (2 * R); quads.push({ p, dep: (p[0][2] + p[2][2]) / 2, lam, rim }); }
    quads.sort((a, b) => b.dep - a.dep);
    let lmin = 1, lmax = 0; for (const q of quads) { lmin = Math.min(lmin, q.lam); lmax = Math.max(lmax, q.lam); } // 近乎平的锥也拉开明暗
    for (const q of quads) { const u = lmax - lmin > 1e-6 ? (q.lam - lmin) / (lmax - lmin) : 0.5, t = 0.2 + 0.7 * u, sp = Math.pow(u, 10) * 0.12, fade = 1 - 0.6 * q.rim * q.rim, rC = Math.min(255, Math.round((14 + 80 * t) * fade + 255 * sp)), gC = Math.min(255, Math.round((18 + 96 * t) * fade + 255 * sp)), bC = Math.min(255, Math.round((44 + 170 * t) * fade + 255 * sp)); x.fillStyle = `rgb(${rC},${gC},${bC})`; x.strokeStyle = x.fillStyle; x.lineWidth = 0.6; x.beginPath(); x.moveTo(q.p[0][0], q.p[0][1]); for (let m = 1; m < 4; m++) x.lineTo(q.p[m][0], q.p[m][1]); x.closePath(); x.fill(); x.stroke(); }
    // 锥面上的等距圆（r = 2, 4, 6, 8）与粘合缝
    x.strokeStyle = 'rgba(200,215,255,0.22)'; x.lineWidth = 1; for (let r = 2; r < R; r += 2) { x.beginPath(); for (let j = 0; j <= 96; j++) { const p = pr(r, 2 * Math.PI * j / 96); if (j) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); } x.stroke(); }
    if (d > 1e-6) { x.save(); x.setLineDash([4, 4]); x.strokeStyle = 'rgba(255,111,135,0.75)'; x.lineWidth = 1.2; x.beginPath(); const a = pr(0, 0), z = pr(R, 0); x.moveTo(a[0], a[1]); x.lineTo(z[0], z[1]); x.stroke(); x.restore(); }
    // 镜面光斑（裁在锥面内）+ 锥顶的微光
    { x.save(); x.beginPath(); for (let j = 0; j <= 120; j++) { const p = pr(R, 2 * Math.PI * j / 120); if (j) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); } x.closePath(); x.clip(); x.globalCompositeOperation = 'lighter'; const hp = pr(R * 0.45, Math.PI * 1.25), hg = x.createRadialGradient(hp[0], hp[1], 0, hp[0], hp[1], R * sa * Math.min(w, h) / (2.25 * R * sa + 1.2) * 0.7); hg.addColorStop(0, 'rgba(190,210,255,0.22)'); hg.addColorStop(1, 'rgba(190,210,255,0)'); x.fillStyle = hg; x.fillRect(0, 0, w, h);
      const ap = pr(0, 0), ag = x.createRadialGradient(ap[0], ap[1], 0, ap[0], ap[1], 60); ag.addColorStop(0, 'rgba(255,240,250,0.35)'); ag.addColorStop(1, 'rgba(255,240,250,0)'); x.fillStyle = ag; x.fillRect(ap[0] - 60, ap[1] - 60, 120, 120); x.restore(); }
    // 锥边缘的轮廓光
    x.strokeStyle = 'rgba(150,170,255,0.35)'; x.lineWidth = 1.2; x.beginPath(); for (let j = 0; j <= 120; j++) { const p = pr(R, 2 * Math.PI * j / 120); if (j) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); } x.stroke();
    coneCache.k = k; coneCache.c = c; return c;
  }
  function drawGlue(im) {
    const cv = $('c-g21-glue'), { ctx, w, h } = fit(cv), d = st.delta, R = Math.max(8, Math.hypot(st.src[0], st.src[1]) + 0.6, Math.hypot(st.O[0], st.O[1]) + 0.6), V = coneView(w, h, d, R);
    const P = (p) => { const g = GRAVITY21.glue(p[0], p[1], d), r = Math.hypot(g[0], g[1]); return V.pr(r, Math.atan2(g[1], g[0])); };
    space(ctx, w, h, '#151b3a', { seed: 33, palette: 'indigo', intensity: 1.1 }); ctx.drawImage(coneSurface(w, h, d, R, V), 0, 0, w, h);
    for (const q of im) { const pts = []; for (let i = 0; i <= 160; i++) { const u = i / 160; const x = st.O[0] + (q.target[0] - st.O[0]) * u, y = st.O[1] + (q.target[1] - st.O[1]) * u; // 副本的点折回图上：旋回 −kδ
        const r = GRAVITY21.rot([x, y], -q.copy * d * (GRAVITY21.inChart(x, y, d) ? 0 : 1)); pts.push(P(r)); }
      glow(ctx, q.copy === 0 ? CSS('--gold') : CSS('--teal'), 2, (c) => { pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); }); }
    const s = P(st.src), o = P(st.O), ap = V.pr(0, 0);
    orb(ctx, ap[0], ap[1], 3.5, '#ffffff'); orb(ctx, s[0], s[1], 5.5, CSS('--gold')); orb(ctx, o[0], o[1], 5, CSS('--violet'));
    // 观察者看到的方向
    for (const q of im) { const a = P([st.O[0] + 1.2 * Math.cos(q.dir), st.O[1] + 1.2 * Math.sin(q.dir)]); glow(ctx, '#ffffff', 1, (c) => { c.moveTo(o[0], o[1]); c.lineTo(a[0], a[1]); }, false); }
    vignette(ctx, w, h);
    label(ctx, '粘起来的锥（立体图）：同样的光线在锥面上看起来弯了', 6, 14); label(ctx, im.length === 2 ? '两条光线、两个像' : '一条光线、一个像', 6, h - 8, '#b9c3e2');
  }
  const cut = $('c-g21-cut');
  const toWorld = (ev) => { const r = cut.getBoundingClientRect(), sc = Math.min(r.width, r.height) / 14; return [(ev.clientX - r.left - r.width / 2) / sc, -(ev.clientY - r.top - r.height / 2) / sc]; };
  cut.addEventListener('pointerdown', (ev) => { st.drag = true; cut.setPointerCapture(ev.pointerId); st.src = toWorld(ev); cone(); });
  cut.addEventListener('pointermove', (ev) => { if (!st.drag) return; const p = toWorld(ev); if (Math.hypot(p[0], p[1]) < 0.4) return; st.src = p; cone(); });
  cut.addEventListener('pointerup', () => { st.drag = false; }); cut.addEventListener('pointercancel', () => { st.drag = false; });
  $('g21-delta').addEventListener('input', () => { st.delta = +$('g21-delta').value; labels(); cone(); });
  // ---- ② BTZ ----
  function shoot() {
    const B = GRAVITY21.btz(st.M, st.ell), kap = st.kind === 'massive'; let r0 = 2 * B.ell + B.rp, outward = true, fromTurn = false;
    const V = (r) => B.f(r) * ((kap ? 1 : 0) + st.L * st.L / (r * r)); if (st.E * st.E < V(r0)) { let lo = B.rp * 1.001, hi = r0; for (let i = 0; i < 60; i++) { const mid = 0.5 * (lo + hi); if (V(mid) > st.E * st.E) hi = mid; else lo = mid; } r0 = lo; outward = false; fromTurn = true; } // E 不够从 r₀ 往外飞：从折返点出发往里落
    st.orbit = GRAVITY21.geodesic(B, { E: st.E, L: st.L, massive: kap, r0, phi0: 0, outward, lambdaMax: kap ? 40 : 60, dl: 0.005 }); st.anim = 0; cancelAnimationFrame(st.raf); st.raf = requestAnimationFrame(orbitTick); drawPot();
    if (!st.orbit.ok) { $('g21-fate').textContent = '这组 E、L 处处不允许（E² < V）：把 E 调大'; drawOrbit(); return; }
    const o = st.orbit, pre = fromTurn ? `E² 在 r₀ 处小于 V：从折返点 r = ${r0.toFixed(2)} 出发往里落，` : ''; $('g21-fate').textContent = pre + (o.fate === 'horizon' ? (o.bounces ? `到 AdS 边界反射 ${o.bounces} 次后掉进视界` : '掉进视界') : (o.fate === 'bounce' ? `在 AdS 边界反射了 ${o.bounces} 次（AdS 是一口井）` : (st.kind === 'photon' && Math.abs(st.E - st.L / st.ell) < 0.03 ? '临界情形 E = L/ℓ：光渐近地贴向 AdS 边界，既不掉进去也到不了边界' : '算到的范围里既没掉进视界也没碰到边界（还在绕）')));
  }
  function orbitTick() { if (!st.orbit || !st.orbit.ok) return; st.anim = Math.min(st.orbit.r.length - 1, st.anim + Math.max(2, Math.round(st.orbit.r.length / 240))); drawOrbit(); if (st.anim < st.orbit.r.length - 1 && G.current === 'g21') st.raf = requestAnimationFrame(orbitTick); }
  function drawOrbit() {
    const cv = $('c-g21-orbit'), { ctx, w, h } = fit(cv), B = GRAVITY21.btz(st.M, st.ell); space(ctx, w, h, '#100f2a', { seed: 8, palette: 'ember', intensity: 1.0, dim: 0.1 });
    // 共形压缩：画面半径 ρ = (2/π) arctan(r/ℓ)，AdS 的无穷远（边界）就是外圈
    const R0 = Math.min(w, h) * 0.47, cx = w / 2, cy = h / 2, P = (r, ph) => { const rho = R0 * 2 / Math.PI * Math.atan(r / B.ell); return [cx + rho * Math.cos(ph), cy - rho * Math.sin(ph)]; };
    // AdS 盘：中心暗、边界处泛紫光（边界在无穷远）
    const dg = ctx.createRadialGradient(cx, cy, 0, cx, cy, R0); dg.addColorStop(0, 'rgba(40,30,80,0.35)'); dg.addColorStop(0.75, 'rgba(90,60,170,0.16)'); dg.addColorStop(0.97, 'rgba(176,140,255,0.32)'); dg.addColorStop(1, 'rgba(176,140,255,0.05)'); ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(cx, cy, R0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.setLineDash([4, 4]); glow(ctx, CSS('--violet'), 1.3, (c) => c.arc(cx, cy, R0, 0, Math.PI * 2), false); ctx.restore();
    ctx.strokeStyle = 'rgba(170,185,230,0.2)'; ctx.lineWidth = 1; for (const r of [1, 2, 4, 8]) { const rho = R0 * 2 / Math.PI * Math.atan(r * B.ell / B.ell); ctx.beginPath(); ctx.arc(cx, cy, rho, 0, Math.PI * 2); ctx.stroke(); }
    // 视界：外侧一圈暖色辉光，里面全黑，边缘带一点立体的暗影
    const rh = R0 * 2 / Math.PI * Math.atan(B.rp / B.ell), hg = ctx.createRadialGradient(cx, cy, rh * 0.9, cx, cy, rh * 1.9); hg.addColorStop(0, 'rgba(255,140,110,0.55)'); hg.addColorStop(0.3, 'rgba(255,111,135,0.18)'); hg.addColorStop(1, 'rgba(255,111,135,0)'); ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(cx, cy, rh * 1.9, 0, Math.PI * 2); ctx.fill();
    if (G.FX && G.FX.bloom) G.FX.bloom(ctx, (c) => { c.save(); c.globalCompositeOperation = 'lighter'; const t = performance.now() / 1000;
        // 发光的吸积流：绕视界的热气体环（只是外观；位置在视界外一点）
        for (let i = 0; i < 3; i++) { const r1 = rh * (1.08 + 0.22 * i), g = c.createRadialGradient(cx, cy, rh * 1.0, cx, cy, r1 + rh * 0.35); g.addColorStop(0, 'rgba(255,240,210,0)'); g.addColorStop(0.25, `rgba(255,${170 - 40 * i},${110 - 35 * i},${0.22 - 0.06 * i})`); g.addColorStop(1, 'rgba(255,90,60,0)'); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r1 + rh * 0.35, 0, Math.PI * 2); c.fill(); }
        for (let k = 0; k < 90; k++) { const a = k * 2.399 + t * (0.25 + (k % 7) * 0.03), rr = rh * (1.06 + 0.55 * ((k * 0.618) % 1)), x = cx + rr * Math.cos(a), y = cy + rr * Math.sin(a), s = 1 + (k % 3), al = 0.28 * (1 - (rr / rh - 1.06) / 0.6); const g = c.createRadialGradient(x, y, 0, x, y, s * 3); g.addColorStop(0, `rgba(255,220,170,${al})`); g.addColorStop(1, 'rgba(255,120,60,0)'); c.fillStyle = g; c.fillRect(x - s * 3, y - s * 3, s * 6, s * 6); }
        c.strokeStyle = 'rgba(255,236,200,0.9)'; c.lineWidth = 2.2; c.beginPath(); c.arc(cx, cy, rh * 1.03, 0, Math.PI * 2); c.stroke(); c.restore(); }, { w, h, strength: 0.6 });
    const ig = ctx.createRadialGradient(cx - rh * 0.25, cy - rh * 0.25, 0, cx, cy, rh); ig.addColorStop(0, '#000'); ig.addColorStop(0.8, '#020104'); ig.addColorStop(1, '#170812'); ctx.fillStyle = ig; ctx.beginPath(); ctx.arc(cx, cy, rh, 0, Math.PI * 2); ctx.fill(); glow(ctx, CSS('--coral'), 1.4, (c) => c.arc(cx, cy, rh, 0, Math.PI * 2), false);
    label(ctx, `视界 r₊ = ${B.rp.toFixed(2)}`, cx, cy + 4, '#ffc2cc', 'center'); label(ctx, 'AdS 边界（r = ∞）', cx, cy - R0 + 16, '#d9c8ff', 'center');
    if (st.orbit && st.orbit.ok) { const o = st.orbit, n = st.anim, col = st.kind === 'massive' ? CSS('--gold') : CSS('--teal'), step = Math.max(1, Math.floor(n / 600)), pts = []; for (let i = 0; i <= n; i += step) pts.push(P(o.r[i], o.phi[i])); pts.push(P(o.r[n], o.phi[n]));
      // 尾迹：旧的部分淡、新的部分亮
      const seg = 6; for (let k = 0; k < seg; k++) { const i0 = Math.floor(pts.length * k / seg), i1 = Math.min(pts.length - 1, Math.floor(pts.length * (k + 1) / seg)); if (i1 <= i0) continue; ctx.globalAlpha = 0.3 + 0.7 * (k + 1) / seg; glow(ctx, col, 1.7, (c) => { for (let i = i0; i <= i1; i++) i > i0 ? c.lineTo(pts[i][0], pts[i][1]) : c.moveTo(pts[i][0], pts[i][1]); }, k === seg - 1); }
      ctx.globalAlpha = 1; const p = pts[pts.length - 1]; orb(ctx, p[0], p[1], 4, col); }
    vignette(ctx, w, h);
    ctx.font = '11px Space Grotesk, sans-serif'; ctx.textAlign = 'left'; const cap = `AdS 半径 ℓ = ${st.ell}；画面按 (2/π)arctan(r/ℓ) 压缩，灰圈 r = 1, 2, 4, 8`; ctx.fillStyle = 'rgba(6,9,19,0.7)'; ctx.fillRect(4, h - 20, ctx.measureText(cap).width + 8, 16); label(ctx, cap, 8, h - 8, '#c3cbe6');
  }
  // 图表的辉光层：通用 chart 画完后，把曲线再叠几层淡宽线；画布本身的深色渐变底在 HTML 里
  function glowSeries(cv, res, series) { const { ctx } = fit(cv); ctx.save(); ctx.beginPath(); ctx.rect(res.padL, res.padT, res.pw, res.ph); ctx.clip(); ctx.globalCompositeOperation = 'lighter'; for (const s of series) { if (s.dash) continue; for (const [k, a] of [[5, 0.06], [2.6, 0.12]]) { ctx.globalAlpha = a; ctx.strokeStyle = s.color; ctx.lineWidth = (s.width || 2) * k; ctx.lineJoin = 'round'; ctx.beginPath(); let pen = false; for (let i = 0; i < s.xs.length; i++) { const x = s.xs[i], y = s.ys[i]; if (!isFinite(x) || !isFinite(y)) { pen = false; continue; } const px = res.X(x), py = res.Y(y); if (!pen) { ctx.moveTo(px, py); pen = true; } else ctx.lineTo(px, py); } ctx.stroke(); } } ctx.restore(); }
  // 势能图的外观：曲线下的渐变；V > E² 的禁区染成暗红，允许区染成淡金（只画，不改数）
  function potFill(cv, res, xs, ys, E2) { const { ctx } = fit(cv), y0 = res.Y(Math.max(res.ymin != null ? res.ymin : 0, 0)), yE = res.Y(E2); ctx.save(); ctx.beginPath(); ctx.rect(res.padL, res.padT, res.pw, res.ph); ctx.clip();
    const path = () => { ctx.beginPath(); ctx.moveTo(res.X(xs[0]), y0); for (let i = 0; i < xs.length; i++) ctx.lineTo(res.X(xs[i]), res.Y(ys[i])); ctx.lineTo(res.X(xs[xs.length - 1]), y0); ctx.closePath(); };
    const ag = ctx.createLinearGradient(0, res.padT, 0, y0); ag.addColorStop(0, 'rgba(180,140,255,0.32)'); ag.addColorStop(1, 'rgba(180,140,255,0.03)'); ctx.fillStyle = ag; path(); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.rect(res.padL, res.padT, res.pw, Math.max(0, yE - res.padT)); ctx.clip(); ctx.fillStyle = 'rgba(255,90,120,0.16)'; path(); ctx.fill(); ctx.restore();
    ctx.globalCompositeOperation = 'lighter'; const eg = ctx.createLinearGradient(0, yE - 12, 0, yE + 12); eg.addColorStop(0, 'rgba(242,193,78,0)'); eg.addColorStop(0.5, 'rgba(242,193,78,0.16)'); eg.addColorStop(1, 'rgba(242,193,78,0)'); ctx.fillStyle = eg; ctx.fillRect(res.padL, yE - 12, res.pw, 24); ctx.restore(); }
  function drawPot() {
    const cv = $('c-g21-pot'), B = GRAVITY21.btz(st.M, st.ell), kap = st.kind === 'massive' ? 1 : 0, xs = [], ys = []; const rmax = 8 * B.ell;
    for (let i = 0; i <= 200; i++) { const r = B.rp + (rmax - B.rp) * i / 200; xs.push(r); ys.push(B.f(r) * (kap + st.L * st.L / (r * r))); }
    const ser = [{ xs, ys, color: CSS('--violet'), width: 2.2 }]; const res = chart(cv, { xmin: 0, xmax: rmax, ymin: Math.min(0, ...ys) - 1, ymax: Math.max(st.E * st.E * 1.3, ...ys.slice(0, 150)), xlabel: 'r', ylabel: 'V(r) 与 E²', padL: 44, series: ser, hlines: [{ y: st.E * st.E, color: CSS('--gold'), label: 'E²' }], vlines: [{ x: B.rp, color: CSS('--coral') }] }); potFill(cv, res, xs, ys, st.E * st.E); glowSeries(cv, res, ser); { const { ctx, w } = fit(cv); label(ctx, '视界 r₊', 44 + (w - 44 - 14) * B.rp / rmax + 4, 22, '#ffb3c0'); }
    $('g21-btz-cards').innerHTML = [['coral', '霍金温度', `T = r₊/2πℓ² = ${sig(B.T, 3)}`, 'ℏ = k_B = 1'], ['gold', '熵', `S = 2πr₊/4G = ${sig(B.S, 3)}`, '"面积"在 2+1 维里是周长'], ['violet', '边界中心荷', `c = 3ℓ/2G = ${sig(B.centralCharge, 3)}`, 'Brown–Henneaux 1986；Cardy 公式给出同一个 S']].map(([c, k, v, i]) => `<div class="k ${c}"><small>${k}</small><b class="mono" style="font-size:15px">${v}</b><i>${i}</i></div>`).join('');
  }
  for (const r of document.querySelectorAll('input[name=g21-kind]')) r.addEventListener('change', () => { if (r.checked) { st.kind = r.value; shoot(); } });
  $('g21-shoot').addEventListener('click', shoot);
  for (const [id, k] of [['g21-M', 'M'], ['g21-E', 'E'], ['g21-L', 'L']]) $(id).addEventListener('input', () => { st[k] = +$(id).value; labels(); drawPot(); drawOrbit(); });
  // ---- ③ 2+1 维 FLRW ----
  function drawFlrw() {
    const cv = $('c-g21-flrw'); if (!st.flrw) { const d = GRAVITY21.flrw21({ dust: 1 }), r = GRAVITY21.flrw21({ rad: 1 }), L = GRAVITY21.flrw21({ lambda: 1 }); const R = COSMO.solve({ H0: 67.4, Om: 1, OL: 0, Or: 0, w: -1 }); const ts = [], as = []; for (let i = R.past.ts.length - 1; i >= 0; i--) { ts.push(R.past.ts[i]); as.push(R.past.as[i]); } for (let i = 1; i < R.fut.ts.length; i++) { ts.push(R.fut.ts[i]); as.push(R.fut.as[i]); } st.flrw = { d, r, L, eds: { ts, as } }; }
    const F = st.flrw, ser = [{ xs: F.d.ts, ys: F.d.as, color: CSS('--gold') }, { xs: F.r.ts, ys: F.r.as, color: CSS('--teal') }, { xs: F.L.ts, ys: F.L.as, color: CSS('--violet') }, { xs: F.eds.ts, ys: F.eds.as, color: CSS('--coral'), dash: [3, 9], width: 2.5 }]; glowSeries(cv, chart(cv, { xmin: -1.2, xmax: 3, ymin: 0, ymax: 5, xlabel: '时间（1/H₀，今天 = 0）', ylabel: '尺度因子 a', padL: 44, series: ser, vlines: [{ x: 0, color: CSS('--dim'), label: '今天' }] }), ser);
  }
  window.addEventListener('resize', () => { if (G.current === 'g21') { cone(); drawOrbit(); drawPot(); drawFlrw(); } });
  let entered = false;
  function enter() { if (!entered) { labels(); cone(); shoot(); drawFlrw(); entered = true; } else { cone(); drawOrbit(); drawPot(); drawFlrw(); } }
  window.GENESIS_HALLS = window.GENESIS_HALLS || []; window.GENESIS_HALLS.push((hall) => { G.current = hall; if (hall === 'g21') enter(); });
})();
