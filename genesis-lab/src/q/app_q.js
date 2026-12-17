// Copyright (c) 2026 Zechen Bian. All rights reserved. 版权所有，保留所有权利。
// Not open source. See LICENSE at the repository root. 非开源，详见仓库根目录 LICENSE。
// 量子版的页面逻辑：创世台的量子旋钮和派生卡片，以及"最初三分钟"慢放展区。只在量子版构建里包含。
(function () {
  'use strict';
  const G = window.GENESIS, $ = G.$, sig = G.sig, gyr = G.gyr, CSS = G.CSS, chart = G.chart, fit = G.fit, toast = G.toast, store = G.store, forge = G.forge;
  const KB = THERMAL.KB, MSUN = 1.989e30, YR = 3.15576e7;
  const tn = (v, n) => sig(v, n).replace(/e([+-]?\d+)/, '\\times10^{$1}').replace('−', '-'); // TeX 里的数：2.48e13 → 2.48\times10^{13}
  const DEF = { T0: 2.7255, Neff: 3.044, Ob: 0.0493, As: 2.1e-9, ns: 0.965, r: 0.01, alpha: 1, me: 1, Q: 1.29333, GF: 1, lqc: false, rhoC: 122.4 };
  const QS = Object.assign({}, DEF, store.get('q', {}));
  // 滑杆映射：log 的存 log10
  const LOG = { T0: 1, Ob: 1, As: 1, r: 1, alpha: 1, me: 1, GF: 1 };
  const KEYS = ['T0', 'Neff', 'Ob', 'As', 'ns', 'r', 'alpha', 'me', 'Q', 'GF', 'rhoC'];
  function syncQ() {
    for (const k of KEYS) { const el = $('qs-' + k); if (!el) continue; const v = QS[k]; el.value = LOG[k] ? (v > 0 ? Math.log10(v) : +el.min) : v; }
    $('qs-lqc').checked = !!QS.lqc; labelsQ();
  }
  function labelsQ() {
    $('qv-T0').textContent = QS.T0 > 0 ? sig(QS.T0, 4) + ' K' : '0（没有辐射）';
    $('qv-Neff').textContent = QS.Neff.toFixed(2); { const Om = forge.S.Om; $('qv-Ob').textContent = QS.Ob > Om ? sig(Om, 3) + '（夹到 Ω_m）' : sig(QS.Ob, 3); } $('qv-As').textContent = QS.As.toExponential(2); $('qv-ns').textContent = QS.ns.toFixed(3); $('qv-r').textContent = sig(QS.r, 2);
    $('qv-alpha').textContent = QS.alpha.toFixed(3) + '（1/' + sig(137.036 / QS.alpha, 5) + '）'; $('qv-me').textContent = QS.me.toFixed(3); $('qv-Q').textContent = QS.Q.toFixed(3) + ' MeV'; $('qv-GF').textContent = QS.GF.toFixed(3);
    $('qv-rhoC').textContent = 'ρ_c = 10^' + QS.rhoC.toFixed(1) + ' ρ_crit' + (QS.rhoC > 121 ? '（普朗克密度量级）' : '') + (QS.lqc ? '' : ' · 未启用'); $('qs-rhoC').disabled = !QS.lqc; $('qs-rhoC').style.opacity = QS.lqc ? '' : '0.4';
  }
  for (const k of KEYS) { const el = $('qs-' + k); if (!el) continue; el.addEventListener('input', () => { const v = +el.value; QS[k] = LOG[k] ? Math.pow(10, v) : v; if (k === 'T0' && v <= +el.min + 1e-9) QS.T0 = 0; labelsQ(); forge.solve(); }); }
  $('qs-lqc').addEventListener('change', () => { QS.lqc = $('qs-lqc').checked; labelsQ(); forge.solve(); });
  $('qb-reset').addEventListener('click', () => { Object.assign(QS, DEF); syncQ(); forge.solve(); toast('量子旋钮已复位'); });
  window.addEventListener('beforeunload', () => store.set('q', QS));
  // 经典版的 Ω_r 滑杆在量子版里由 T₀ 取代
  { const or = $('s-Or'); if (or) or.closest('.ctl').hidden = true; }
  forge.hooks.preset.push((p, S) => { QS.T0 = p.p.Or > 0 ? COSMO.temperatureOf(p.p.Or, p.p.H0, QS.Neff) : 0; syncQ(); });
  forge.hooks.dice.push((S) => { QS.T0 = COSMO.temperatureOf(S.Or, S.H0, QS.Neff); syncQ(); });

  // ---------- 缓存的引擎结果 ----------
  const cache = { thermalBBN: new Map(), thermalFull: new Map(), bbn: new Map() };
  function thermalBBN(Neff) { const k = Neff.toFixed(2); if (!cache.thermalBBN.has(k)) cache.thermalBBN.set(k, THERMAL.build({ Neff })); return cache.thermalBBN.get(k); }
  function thermalFull(m) { const k = [m.Neff.toFixed(2), m.T0.toPrecision(4), m.H0, m.Om.toPrecision(4), m.OL.toPrecision(4)].join('|'); if (!cache.thermalFull.has(k)) { if (cache.thermalFull.size > 12) cache.thermalFull.clear(); cache.thermalFull.set(k, THERMAL.build({ Neff: m.Neff, T0: m.T0, H0: m.H0, Om: m.Om, OL: m.OL })); } return cache.thermalFull.get(k); }
  function bbnFor(m, eta) { const k = [m.Neff.toFixed(2), QS.Q.toFixed(3), QS.GF.toFixed(3), eta.toPrecision(3)].join('|'); if (!cache.bbn.has(k)) { if (cache.bbn.size > 40) cache.bbn.clear(); cache.bbn.set(k, BBN.run(thermalBBN(m.Neff), { Q: QS.Q * 1e-3, GF: QS.GF, eta })); } return cache.bbn.get(k); }
  let CUR = null; // 本次求解的量子结果

  // ---------- 输入钩子：把量子旋钮翻译成弗里德曼方程的输入 ----------
  forge.hooks.input.push((input, S) => {
    input.T0 = QS.T0; input.Neff = QS.Neff; delete input.Or;
    if (QS.lqc) input.rhoC = Math.pow(10, QS.rhoC);
    input.sigScale = INFLATION.sigScale(QS.As, QS.ns);
    const m = COSMO.norm(input), Ob = Math.min(QS.Ob, Math.max(1e-6, S.Om));
    S.Or = m.Or; // 让经典滑杆的状态和派生的 Ω_r 一致（保存、骰子都用它）
    CUR = { m, Ob, eta: Infinity, bb: null, rc: null, inf: INFLATION.derive(QS.As, QS.ns, QS.r) };
    CUR.Tbounce = null;
    if (m.T0 > 0) {
      CUR.eta = RECOMB.eta(m, Ob); CUR.bb = bbnFor(m, CUR.eta);
      CUR.rc = RECOMB.run(m, { Ob, Yp: CUR.bb.Yp, alpha: QS.alpha, me: QS.me });
      if (CUR.rc.neverDecoupled) input.aRec = Infinity; else if (isFinite(CUR.rc.zDec)) input.aRec = 1 / (1 + CUR.rc.zDec); else input.aRec = 1e-9; // 1e-9：从一开始就透明
    }
    return input;
  });
  // ---------- 求解后：派生卡片与诊断 ----------
  forge.hooks.solved.push((R, S) => {
    if (R.quantumBounce) { CUR.Tbounce = R.T0 / R.aMin * KB; if (CUR.Tbounce < 10e-3) CUR.bb = null; if (R.T0 / R.aMin < COSMO.T_REC) { R.aRec = R.aMin * 1.0001; R.coldBounce = true; } } // 反弹温度不到 10 MeV：没有核合成；不到复合温度：从没有过等离子体
    forge.labels();
    $('qv-Or').textContent = R.m.Or > 0 ? R.m.Or.toExponential(2) : '0'; $('qv-eta').textContent = isFinite(CUR.eta) ? CUR.eta.toExponential(2) : '—';
    $('qv-tau').textContent = CUR.bb ? sig(CUR.bb.tauN, 3) + ' s' : sig(BBN.TAU0 / (QS.GF * QS.GF), 3) + ' s';
    const cards = [], bb = CUR.bb, rc = CUR.rc, inf = CUR.inf;
    if (bb) {
      cards.push(['gold', '原初氦丰度 Y_p', (bb.Yp * 100).toFixed(1) + ' %' + (bb.etaLow ? '（上限）' : ''), `核合成在大爆炸后 ${sig(bb.tNuc, 3)} s（$T = ${tn(bb.Tnuc * 1e3, 3)}$ MeV）；n/p 在 $T\\approx${tn(bb.Tfreeze * 1e3, 2)}$ MeV 开始冻结，中子寿命 $\\tau_n = ${isFinite(bb.tauN) ? tn(bb.tauN, 3) + '$ s' : '\\infty$（中子稳定）'}。半解析，阈值按标准模型校准` + (bb.etaLow ? '；$\\eta$ 太小，真实的核反应会跟不上膨胀' : '')]);
      cards.push(['teal', '氘 D/H', bb.DHvalid ? `$${tn(bb.DH, 2)}$` : '—', bb.DHvalid ? `经验标度律 $\\propto\\eta^{-1.6}$（拟合）；$\\eta = ${tn(CUR.eta, 2)}$` : `$\\eta = ${tn(CUR.eta, 2)}$，超出拟合的可信范围（$\\eta_{10}\\approx0.5$–$30$）`]);
    } else cards.push(['coral', '核合成', '没有', CUR.Tbounce ? `量子反弹时温度只有 ${sig(CUR.Tbounce / KB, 2)} K，从没热到 10 MeV` : '没有辐射就没有热的早期']);
    if (R.coldBounce) cards.push(['violet', '复合', '从没有过等离子体', `反弹时温度 ${sig(R.T0 / R.aMin, 2)} K，低于氢的复合温度：氢（如果有）从一开始就是中性的`]);
    else if (rc && rc.transparentEarly) cards.push(['violet', '光子退耦', isFinite(rc.zDec) ? 'z = ' + sig(rc.zDec, 3) + '，在复合之前' : '一直透明', `重子太稀（η = ${rc.eta.toExponential(1)}）：电子还全在时散射率就已低于膨胀率，光子早早自由${rc.pairPlasma ? '——退耦定在正负电子湮灭时（T ≈ 0.17 MeV），再早的散射来自 e± 对等离子体' : ''}；复合（Saha 50%）在 z ≈ ${isFinite(rc.zHalf) ? sig(rc.zHalf, 3) : '?'}`]);
    else if (rc && isFinite(rc.zDec)) cards.push(['violet', '光子退耦 z_dec', sig(rc.zDec, 4), `Saha 平衡近似（比完整计算早约 4%）；那时电离度 x_e = ${rc.xeDec.toExponential(1)}，温度 ${sig(R.T0 * (1 + rc.zDec), 3)} K，电离能 ${rc.B_eV.toFixed(2)} eV`]);
    else if (rc) cards.push(['coral', '光子退耦', '至今没有', '汤姆孙散射率到今天仍高于膨胀率：宇宙一直不透明']);
    if (rc && isFinite(rc.rs)) cards.push(['teal', '声学视界 r_s', sig(rc.rs, 4) + ' Mpc', '反推台用的那把"标准尺"，这里是算出来的（我们的宇宙 147 Mpc；Saha 近似略小）']);
    cards.push(['gold', '暴胀能标 V^{1/4}', `$${tn(inf.V4, 3)}$ GeV`, `由 $A_s = ${tn(QS.As, 2)}$、$r = ${sig(QS.r, 2)}$：$H_{\\mathrm{inf}} = ${tn(inf.H, 3)}$ GeV，$\\epsilon = ${tn(inf.eps, 2)}$，慢滚 $\\eta = ${tn(inf.eta, 2)}$（大统一能标量级 $10^{16}$ GeV）`]);
    cards.push(['violet', '暴胀的量子涨落', `$\\delta\\phi = ${tn(inf.dphi, 3)}$ GeV`, `每个哈勃时间 $H/2\\pi$；德西特温度 $T_{GH} = ${tn(inf.TGH, 3)}$ K；${inf.N} 个 e-fold 用时 $${tn(inf.tInf, 2)}$ s`]);
    if (R.fate === 'eternal' && R.accelerating && R.m.w === -1 && R.m.OL > 0) { const Hinf = R.m.H0 * 1e5 / 3.0857e24 * Math.sqrt(R.m.OL); cards.push(['teal', '终态的德西特温度', `$${tn(INFLATION.deSitterT(Hinf), 3)}$ K`, '永远加速的宇宙最终只剩这个温度的热辐射（Gibbons–Hawking）：$T = \\hbar H_\\infty/2\\pi k_B$']); }
    if (R.quantumBounce) cards.push(['coral', '量子反弹', `$a_{\\min} = ${tn(R.aMin, 2)}$`, `反弹在 ${gyr(-R.tBounce * COSMO.GYR / R.m.H0)}前；那时密度 $\\rho_c = 10^{${QS.rhoC.toFixed(1)}}\\rho_{\\mathrm{crit}}$，温度 $${tn(R.T0 / R.aMin, 3)}$ K`]);
    const QG = { '原初氦丰度 Y_p': 'Yp', '核合成': 'Yp', '氘 D/H': 'DH', '光子退耦 z_dec': 'zdec', '光子退耦': 'zdec', '复合': 'zdec', '声学视界 r_s': 'rs', '暴胀能标 V^{1/4}': 'Vinf', '暴胀的量子涨落': 'dphi', '终态的德西特温度': 'TdS', '量子反弹': 'lqc' };
    $('q-cards').innerHTML = cards.map(([c, k, v, i]) => `<div class="k ${c}"><small${QG[k] ? ` data-g="${QG[k]}"` : ''}>${k.replace('Y_p', '$Y_p$').replace('z_dec', '$z_{dec}$').replace('r_s', '$r_s$').replace('V^{1/4}', '$V^{1/4}$')}</small><b class="mono" style="font-size:16px">${v}</b><i>${i}</i></div>`).join('');
    if (G.decorate) { G.decorate($('q-cards')); G.tex($('q-cards')); }
    // 诊断加两关
    const items = R.diag;
    if (bb) {
      if (bb.Yp > 0.6) items.push({ level: 'dead', key: 'helium', title: `原初氦 ${(bb.Yp * 100).toFixed(0)}%：几乎没有氢`, detail: '没有氢就没有水、没有有机化学；恒星从氦直接烧起，寿命短得多。' });
      else if (bb.Yp > 0.4) items.push({ level: 'warn', key: 'helium', title: `原初氦 ${(bb.Yp * 100).toFixed(0)}%：偏多`, detail: '氢还够用，但类太阳恒星更亮、寿命更短。' });
      else items.push({ level: 'ok', key: 'helium', title: `原初氦 ${(bb.Yp * 100).toFixed(1)}%`, detail: bb.Yp < 0.05 ? '几乎没有原初氦——恒星照常，氦由恒星自己造。' : '和我们的宇宙一样，四分之一的重子进了氦。' });
    }
    if (QS.Q < 0.511) items.push({ level: 'dead', key: 'hydrogen', title: '氢原子不稳定', detail: `$Q = ${QS.Q.toFixed(2)}$ MeV 小于电子质量 $m_e = 0.511$ MeV：中子不再衰变，反而是质子俘获电子变成中子（$p + e^- \\to n + \\nu_e$）。没有稳定的氢，也就没有化学。` });
    if (rc && !R.coldBounce) {
      if (rc.neverDecoupled) items.push({ level: 'dead', key: 'recomb', title: '光子从未退耦', detail: '电子一直自由，光子一直被散射：没有 CMB，重子也被辐射压拖着无法坍缩。' });
      else if (rc.transparentEarly) items.push({ level: 'ok', key: 'recomb', title: '宇宙早早就透明了', detail: '重子太稀，光子在复合之前就已经自由飞行；复合本身照常发生。' });
      else if (R.growth && isFinite(R.growth.aFirst) && 1 / (1 + rc.zDec) > R.growth.aFirst) items.push({ level: 'warn', key: 'recomb', title: '复合晚于第一批星系的坍缩时刻', detail: '重子在那之前还和光子绑在一起，星系形成要等到复合之后才真正开始。' });
      else items.push({ level: 'ok', key: 'recomb', title: `复合在 z ≈ ${sig(rc.zDec, 3)}`, detail: `之后光子自由飞行，重子可以落进暗物质的势阱。` });
    }
    const dead = items.some((i) => i.level === 'dead'), warn = items.some((i) => i.level === 'warn'); R.verdict = dead ? 'dead' : (warn ? 'marginal' : 'alive');
    early.invalidate();
  });

  // ======================================================================
  // 最初三分钟 · 慢放
  // ======================================================================
  const early = (function () {
    const ET = { logt: 0, playing: false, raf: 0, last: 0, data: null, dirty: true, dots: new Map(), nuc: null, lastT: null, fx: [], fxLast: {}, flipLast: 0, bbnAnim: null, bound: 0, chiCache: null };
    const TPL = 5.39e-44;
    function unitT(TGeV) { const T = TGeV; if (T >= 1) return sig(T, 3) + ' GeV'; if (T >= 1e-3) return sig(T * 1e3, 3) + ' MeV'; if (T >= 1e-6) return sig(T * 1e6, 3) + ' keV'; return sig(T * 1e9, 3) + ' eV'; }
    function unitTime(t) { if (t < 1e-3) return t.toExponential(1) + ' s'; if (t < 60) return sig(t, 3) + ' s'; if (t < 3600) return sig(t / 60, 3) + ' 分钟'; if (t < 86400 * 365 * 2) return sig(t / 3600, 3) + ' 小时'; if (t < YR * 1e6) return sig(t / YR, 3) + ' 年'; return sig(t / YR / 1e6, 3) + ' 百万年'; }
    function unitLen(cm) { if (cm === 0) return '0'; if (cm < 1e-10) return sig(cm * 1e13, 3) + ' fm'; if (cm < 1) return sig(cm * 1e4, 3) + ' μm'; if (cm < 1e5) return sig(cm / 100, 3) + ' m'; if (cm < 3.0857e18) return sig(cm / 1e5, 3) + ' km'; if (cm < 3.0857e24) return sig(cm / 3.0857e18, 3) + ' pc'; return sig(cm / 3.0857e24, 3) + ' Mpc'; }
    function unitMass(kg) { if (kg < 1e-3) return sig(kg * 1e3, 3) + ' g'; if (kg < 1e24) return sig(kg, 3) + ' kg'; if (kg < 1e3 * MSUN) return sig(kg / 5.972e24, 3) + ' 个地球'; return sig(kg / MSUN, 3) + ' M☉'; }
    // 本次参数下的早期数据
    function prepare() {
      if (!ET.dirty && ET.data) return ET.data;
      const R = forge.R, m = R.m, inf = CUR.inf, D = { m, inf, R, noRad: !(m.T0 > 0) };
      D.Tbounce = CUR.Tbounce; D.coldBounce = !!(D.Tbounce && D.Tbounce < 1e-8);
      if (D.coldBounce) { ET.data = D; ET.dirty = false; $('e-timeline').innerHTML = ''; $('es-t').min = -43; return D; }
      if (!D.noRad) {
        D.tab = thermalFull(m); D.bb = CUR.bb; D.rc = CUR.rc;
        D.tI = 1 / inf.Hs; D.tE = D.tI * (inf.N + 1); D.Treh = Math.min(inf.Treh, 1e15); D.tRehTab = D.tab.atT(D.Treh).t;
        if (D.Tbounce) { D.tE = 0; D.tRehTab = 0; D.Treh = D.Tbounce; } // 量子反弹：没有暴胀，时间从反弹算
        D.tOfT = (T) => D.tE + (D.tab.atT(T).t - D.tRehTab);           // 热时期：时间 = 暴胀结束 + 辐射时钟
        D.TofT = (t) => D.tab.TofT(t - D.tE + D.tRehTab);
        const ev = [];
        if (!D.Tbounce) { ev.push({ t: D.tI, l: '暴胀开始' }); ev.push({ t: D.tE, l: '暴胀结束 · 再加热' }); } else ev.push({ t: D.tab.atT(D.Tbounce * 0.999).t, l: '量子反弹' });
        const tT = (T, l) => { if (T < D.Treh && T > m.T0 * KB) ev.push({ t: D.tOfT(T), l }); };
        tT(160, '电弱相变'); tT(THERMAL.T_QCD, '夸克禁闭'); tT(THERMAL.T_NUDEC, '中微子退耦'); if (D.bb && D.bb.Tfreeze) tT(D.bb.Tfreeze, 'n/p 冻结'); tT(0.17e-3, 'e⁺e⁻ 湮灭'); if (D.bb) tT(D.bb.Tnuc, '核合成');
        if (isFinite(R.aEq) && R.aEq < 1) tT(m.T0 * KB / R.aEq, '物质 = 辐射'); if (D.rc && isFinite(D.rc.zDec)) tT(m.T0 * KB * (1 + D.rc.zDec) * 0.98, '复合 · CMB'); // 落点放在退耦之后一点，跳过去看到的是"光子自由飞行"
        D.events = ev.sort((a, b) => a.t - b.t);
        // CMB 上的声学角尺度 θ* = r_s / D_M(z_dec)（共动角直径距离），ℓ_A = π/θ*
        D.thetaStar = null; if (D.rc && isFinite(D.rc.zDec) && D.rc.rs > 0) { try { const T = COSMO.chiTable(m, D.rc.zDec, 4000), d = COSMO.distances(m, T, D.rc.zDec); if (d.DM > 0) { const th = D.rc.rs / d.DM; D.thetaStar = { rad: th, deg: th * 180 / Math.PI, lA: Math.PI / th }; } } catch (e) { D.thetaStar = null; } }
        D.tEnd = Math.min(Math.pow(10, 13.2), D.rc && isFinite(D.rc.zDec) ? D.tOfT(m.T0 * KB * (1 + D.rc.zDec)) * 3 : Math.pow(10, 13.2));
        D.lo = D.Tbounce ? Math.log10(D.tab.atT(D.Tbounce * 0.999).t) - 0.3 : -43; D.startLog = D.Tbounce ? D.lo + 0.3 : Math.log10(D.tI) + 0.2;
        $('es-t').min = D.lo;
      }
      ET.data = D; ET.dirty = false; drawTimeline(D); drawCharts(D); return D;
    }
    // 某时刻的状态
    function stateAt(D, t) {
      if (D.noRad) return { mode: 'norad' };
      if (D.coldBounce) return { mode: 'coldbounce' };
      if (D.Tbounce) { const T = D.TofT(t); if (T > D.Tbounce) return { mode: 'prebounce' }; }
      else { if (t < TPL) return { mode: 'planck' }; if (t < D.tI) return { mode: 'pre' }; }
      if (t < D.tE) { const N = D.inf.Hs * (t - D.tI); return { mode: 'inflation', N, aRel: Math.exp(N - D.inf.N), T: D.inf.TGH * KB, TK: D.inf.TGH, H: D.inf.Hs, t }; }
      const T = D.TofT(t), st = D.tab.atT(T), s = { mode: 'thermal', T, TK: st.TK, a: st.a, H: st.H, t, gR: st.gR, gS: st.gS, TnuRatio: st.Tnu / T, rho: st.rho };
      const hb = THERMAL.hubble(st); s.Rh = hb.Rh_cm; s.Mh = hb.M_kg;
      s.species = D.tab.species(T);
      // n/p
      const bb = D.bb; if (bb) { if (T >= bb.Ts[0]) { s.Xn = 1 / (1 + Math.exp(Math.min(700, (QS.Q * 1e-3) / T))); s.lnp = bb.lnp[0] * Math.pow(T / bb.Ts[0], 5); s.lpn = bb.lpn[0] * Math.pow(T / bb.Ts[0], 5); } else if (T <= bb.Tnuc) { s.Xn = bb.Xnuc; const k = bb.lnp.length - 1; s.lnp = bb.lnp[k]; s.lpn = bb.lpn[k]; } else { let i = 0; while (i < bb.Ts.length - 1 && bb.Ts[i + 1] > T) i++; const u = (Math.log(bb.Ts[i]) - Math.log(T)) / (Math.log(bb.Ts[i]) - Math.log(bb.Ts[i + 1])); s.Xn = bb.Xn[i] + (bb.Xn[i + 1] - bb.Xn[i]) * u; s.lnp = bb.lnp[i] + (bb.lnp[i + 1] - bb.lnp[i]) * u; s.lpn = bb.lpn[i] + (bb.lpn[i + 1] - bb.lpn[i]) * u; } s.He = T <= bb.Tnuc ? bb.Yp : 0; s.bbnDone = T <= bb.Tnuc; s.weakOverH = (s.lnp + s.lpn) / s.H; s.frozen = isFinite(bb.Tfreeze) && T < bb.Tfreeze; }
      // x_e
      const rc = D.rc; s.z = 1 / st.a - 1; s.xe = 1;
      if (rc && rc.zs.length) { if (s.z < rc.zs[0]) { let i = 0; while (i < rc.zs.length - 1 && rc.zs[i + 1] > s.z) i++; s.xe = rc.xe[Math.min(i, rc.xe.length - 1)]; } s.decoupled = isFinite(rc.zDec) && s.z < rc.zDec; }
      return s;
    }
    function epochText(D, s) {
      if (s.mode === 'norad') return ['这个宇宙没有辐射', '创世台上 $T_0 = 0$：没有热的早期，这个展区没什么可放的。把 $T_0$ 拨上去。'];
      if (s.mode === 'coldbounce') return ['反弹太冷，没有热的早期', `圈量子宇宙学的反弹密度被拉得太低：反弹时温度只有 $${tn(D.Tbounce / KB, 2)}$ K，连氢的复合温度都不到，更没有核合成和粒子汤。把创世台上的 $\\rho_c$ 拉高（真实理论值在最右端），这里才有东西可放。`];
      if (s.mode === 'prebounce') return ['反弹之前', `这是圈量子宇宙学的宇宙：没有奇点，也没有暴胀。在这之前是一个收缩中的前宇宙，密度在反弹时达到 $\\rho_c$，温度 $${tn(D.Tbounce / KB, 2)}$ K。`];
      if (s.mode === 'planck') return ['普朗克时间之前', '量子引力的领地：这里没有可信的方程。经典时空、甚至"时间"本身都未必有意义。'];
      if (s.mode === 'pre') return ['暴胀之前', '不知道。标准模型只从暴胀开始讲起；更早的事（量子引力、暴胀子怎么来的）是开放问题。'];
      if (s.mode === 'inflation') return ['暴胀：空间指数膨胀', `暴胀子的势能像宇宙学常数一样驱动 $a\\propto e^{Ht}$，$H = ${tn(D.inf.H, 2)}$ GeV。已经膨胀了 ${s.N.toFixed(1)} 个 e-fold（共 ${D.inf.N}）。德西特温度 $${tn(D.inf.TGH, 2)}$ K 下，场每个哈勃时间长出 $\\delta\\phi = H/2\\pi$ 的量子涨落，被拉出视界后冻结——这些就是将来星系的种子，功率 $A_s = ${tn(QS.As, 2)}$。`];
      const T = s.T, bb = D.bb, rc = D.rc, g = `$g_* = ${s.gR.toFixed(1)}$`;
      if (T > 1e14) return [D.Tbounce ? '反弹后的粒子汤' : '再加热后的粒子汤', `${D.Tbounce ? '反弹把收缩的能量全部交给辐射' : '暴胀子衰变成辐射'}，温度 ${unitT(T)}。所有标准模型粒子都是相对论性的，${g}。希格斯场还没凝结，一切粒子无质量。`];
      if (T > 1e4) return ['辐射时期：等待电弱相变', `温度 ${unitT(T)}，$a\\propto t^{1/2}$，哈勃半径 ${unitLen(s.Rh)}，里面只有 ${unitMass(s.Mh)}。粒子汤的成分在这 ${Math.round(Math.log10(T / 160))} 个数量级里几乎不变（${g}）。重子不对称（每十亿对正反粒子多出一个重子）在这段的某处产生，机制未知——标准模型的 CP 破坏不够。`];
      if (T > 160) return ['电弱相变前夜', `温度 ${unitT(T)}，离希格斯场凝结（$T\\approx160$ GeV）不远。顶夸克、W、Z 还都是无质量的相对论性粒子，${g}。`];
      if (T > THERMAL.T_QCD) return ['电弱相变之后', `希格斯场凝结（$T\\approx160$ GeV），W、Z、顶夸克获得质量并陆续湮灭。夸克和胶子仍是自由的等离子体，${g}。`];
      if (T > 5e-3) return ['强子时期', `夸克在 $T\\approx150$ MeV 被禁闭进质子、中子和介子；介子、μ 子随温度下降湮灭。${g}。n/p 还在弱作用平衡：$n/p = e^{-Q/T} = ${tn(s.Xn / (1 - s.Xn), 2)}$。`];
      if (T > 0.17e-3) { const np = s.Xn / (1 - s.Xn), npF = bb && isFinite(bb.npFrozen) ? bb.npFrozen : NaN, TF = bb && isFinite(bb.Tfrozen) ? tn(bb.Tfrozen * 1e3, 2) : '?', done = bb && isFinite(bb.Tfrozen) && T < bb.Tfrozen; return ['中微子退耦、中子冻结', `弱作用率 $\\propto G_F^2T^5$ 追不上膨胀率 $\\propto T^2/M_{Pl}$。中微子在 $T\\approx${tn(THERMAL.T_NUDEC * 1e3, 2)}$ MeV 退耦；n/p 在 $T\\approx${bb ? tn(bb.Tfreeze * 1e3, 2) : '?'}$ MeV 开始离开平衡，到 $T\\approx${TF}$ MeV 冻透在 ≈ ${isFinite(npF) ? tn(npF, 2) : '?'}${done ? `（已冻住，现在 ${tn(np, 2)}）` : `（现在 ${tn(np, 2)}，${s.frozen ? '正在冻结' : '还在平衡值'}）`}，之后只能靠衰变（$\\tau_n = ${bb ? (isFinite(bb.tauN) ? tn(bb.tauN, 3) : '\\infty') : '?'}$ s）慢慢减少。`]; }
      if (bb && !s.bbnDone) return ['氘瓶颈', `e⁺e⁻ 湮灭把光子加热到比中微子高 $(11/4)^{1/3}$ 倍。氘的结合能 $B_D = ${tn(BBN.BD * 1e3, 3)}$ MeV，但每个重子配 $${tn(1 / CUR.eta, 2)}$ 个光子，高能尾巴不断把氘打碎；中子在等待中衰变：$X_n = ${tn(s.Xn, 2)}$。`];
      if (bb && s.bbnDone && T > 1e-5) return ['核合成完成', `$T\\approx${tn(bb.Tnuc * 1e3, 2)}$ MeV 时氘存活，几分钟内几乎所有中子进了 ⁴He：$Y_p = ${(bb.Yp * 100).toFixed(1)}\\%$，$\\mathrm{D/H}\\approx${bb.DHvalid ? tn(bb.DH, 2) : '?'}$。此后几十万年是光子和等离子体的世界。`];
      if (rc && !s.decoupled) {
        const eq = isFinite(D.R.aEq) ? D.R.aEq : Infinity, tail = `电离度 $x_e = ${tn(s.xe, 2)}$；电离能 $B = ${rc.B_eV.toFixed(1)}$ eV，但复合要等到 $T\\sim B/50 \\approx ${tn(rc.B_eV / 50, 2)}$ eV——光子太多了。`;
        if (s.xe < 0.9) return ['复合进行中', `温度 $${tn(s.TK, 3)}$ K。质子和电子正在结合成氢原子（$x_e = ${tn(s.xe, 2)}$），但剩下的自由电子还够把光子散射住；要等 $n_e\\sigma_T c$ 掉到 $H$ 以下（$z\\approx${Math.round(rc.zDec)}$）光子才退耦。`];
        if (s.a < eq) return ['辐射主导的等离子体', `温度 $${tn(s.TK, 3)}$ K，核合成已经结束，辐射的能量密度仍大于物质（物质-辐射相等要到 $a\\approx${tn(eq, 2)}$）。光子被自由电子不断散射，重子被辐射压拖住。` + tail];
        return ['物质主导的等离子体', `温度 $${tn(s.TK, 3)}$ K，物质已经压过辐射，暗物质的势阱开始加深，但重子还被光子拖着跑不进去。光子被自由电子不断散射。` + tail];
      }
      return ['复合之后：光子自由飞行', `电子被束缚进氢原子，汤姆孙散射率 $n_e\\sigma_T c$ 掉到膨胀率 $H$ 以下：这一刻的光就是今天的 CMB。重子开始落进暗物质的势阱，黑暗时代开始。`];
    }
    // ---------- 渲染 ----------
    function cards(D, s) {
      const K = [];
      if (s.mode === 'thermal') {
        K.push(['gold', '温度 $T$', unitT(s.T), `$${tn(s.TK, 3)}$ K`]); K.push(['teal', '尺度因子 $a$', `$${tn(s.a, 2)}$`, `宇宙是今天的 $${tn(s.a, 1)}$ 倍大`]); K.push(['violet', '膨胀率 $H$', `$${tn(s.H, 3)}$ s⁻¹`, '哈勃时间 ' + unitTime(1 / s.H)]);
        K.push(['gold', '哈勃半径 $c/H$', unitLen(s.Rh), '其中的质量 ' + unitMass(s.Mh)]); if (s.T > 1e-6) K.push(['teal', '有效自由度 $g_*$', s.gR.toFixed(2), `$T_\\nu/T_\\gamma = ${s.TnuRatio.toFixed(3)}$`]); else K.push(['teal', '$T_\\nu/T_\\gamma$', s.TnuRatio.toFixed(3), '中微子比光子冷：e⁺e⁻ 只加热了光子']);
        if (s.Xn !== undefined) K.push(['coral', '中子 / 质子 $n/p$', sig(s.Xn / (1 - s.Xn), 3), s.bbnDone ? `已进 ⁴He：$Y_p = ${(s.He * 100).toFixed(1)}\\%$` : `$X_n = ${tn(s.Xn, 3)}$`]);
        if (s.xe !== undefined && s.T < 1e-6) K.push([s.decoupled ? 'teal' : 'coral', '电离度 $x_e$', `$${tn(s.xe, 3)}$`, s.decoupled ? '光子已退耦' : '光子仍被散射']);
      } else if (s.mode === 'inflation') { K.push(['gold', 'e-fold 数 $N$', s.N.toFixed(2) + ' / ' + D.inf.N, `相对暴胀结束 $a = ${tn(s.aRel, 2)}$`]); K.push(['violet', '$H_{\\mathrm{inf}}$', `$${tn(D.inf.H, 3)}$ GeV`, '哈勃时间 ' + sig(1 / D.inf.Hs, 2) + ' s']); K.push(['teal', '德西特温度 $T_{GH}$', `$${tn(D.inf.TGH, 3)}$ K`, `$\\delta\\phi = ${tn(D.inf.dphi, 3)}$ GeV`]); }
      const EG = { '尺度因子 $a$': 'scale', '膨胀率 $H$': 'H0', '哈勃半径 $c/H$': 'hubble', '有效自由度 $g_*$': 'gstar', '$T_\\nu/T_\\gamma$': 'annihilation', '中子 / 质子 $n/p$': 'Xn', '电离度 $x_e$': 'xe', 'e-fold 数 $N$': 'inflation', '$H_{\\mathrm{inf}}$': 'Vinf', '德西特温度 $T_{GH}$': 'dphi' };
      const html = K.map(([c, k, v, i]) => `<div class="k ${c}"><small${EG[k] ? ` data-g="${EG[k]}"` : ''}>${k}</small><b class="mono" style="font-size:17px">${v}</b><i>${i}</i></div>`).join('');
      if (html !== ET.lastCards) { $('e-cards').innerHTML = html; ET.lastCards = html; if (G.decorate) G.decorate($('e-cards')); if (G.tex) G.tex($('e-cards')); } // 只在内容变了才重画，不然 ? 按钮点不到
      const chips = s.species ? s.species.filter((p) => p.frac > 0.004).map((p) => `<span class="pill" style="border-color:${p.color};color:${p.color}">${p.name} ${(p.frac * 100).toFixed(1)}%</span>`).join('') : '';
      if (chips !== ET.lastChips) { $('e-chips').innerHTML = chips; ET.lastChips = chips; }
    }
    function drawTimeline(D) {
      const tl = $('e-timeline'); if (D.noRad) { tl.innerHTML = ''; return; }
      const lo = D.lo, hi = 13.2, W = tl.clientWidth || 600, narrow = W < 600, fs = narrow ? 9 : 10, maxRows = narrow ? 6 : 4; const ev = D.events.filter((e) => e.t > 0);
      const mctx = document.createElement('canvas').getContext('2d'); mctx.font = fs + 'px Space Grotesk, sans-serif'; const width = (t) => mctx.measureText(t).width + 6; // 实测文字宽度
      // 每个标签放到第一个放得下的行里（按估算宽度），贴边的改成左/右对齐，免得挤在一起或出界
      const ends = [], out = [];
      for (const e of ev) { const x = (Math.log10(e.t) - lo) / (hi - lo) * W, tw = width(e.l); let x0 = Math.max(0, Math.min(W - tw, x - tw / 2)); let row = ends.findIndex((en) => en < x0 - 4); if (row < 0) { if (ends.length < maxRows) { row = ends.length; ends.push(0); } else { row = ends.indexOf(Math.min(...ends)); } } ends[row] = x0 + tw;
        const shift = x0 - (x - tw / 2); out.push(`<div class="mk" style="left:${x.toFixed(1)}px;top:${row * 17}px;font-size:${fs}px;transform:translateX(calc(-50% + ${shift.toFixed(1)}px));--tk:${(-shift).toFixed(1)}px">${e.l}</div>`); }
      tl.style.height = (Math.max(1, ends.length) * 17 + 6) + 'px'; tl.innerHTML = out.join('');
    }
    function drawCharts(D) {
      if (D.noRad || D.coldBounce) return;
      const tab = D.tab, xs = [], ys = []; for (let i = 0; i <= tab.N; i += 2) { const T = Math.exp(tab.lnT[i]); if (T < 1e-5 || T > 1e5) continue; xs.push(T); ys.push(tab.gR[i]); }
      D.gChart = { xs, ys };
      const bb = D.bb; if (bb) D.xnChart = { ts: bb.Ts.map((T) => D.tOfT(T)), Xn: bb.Xn, Xeq: bb.Xeq, tNuc: D.tOfT(bb.Tnuc) };
      const rc = D.rc; if (rc && rc.zs.length) D.xeChart = { zs: rc.zs, xe: rc.xe };
    }
    function charts(D, s) {
      if (D.noRad || D.coldBounce) { for (const id of ['c-gstar', 'c-xn', 'c-xe']) { const { ctx, w, h } = fit($(id)); ctx.clearRect(0, 0, w, h); } $('ev-bbn').textContent = ''; $('ev-rec').textContent = ''; return; }
      const mk = (x, y) => (isFinite(x) && isFinite(y)) ? [{ x, y, color: CSS('--gold') }] : [];
      chart($('c-gstar'), { xmin: 1e-5, xmax: 1e5, xlog: true, ymin: 1, ymax: 120, xlabel: 'T（GeV）', ylabel: 'g*', padL: 40, series: [{ xs: D.gChart.xs, ys: D.gChart.ys, color: CSS('--teal') }], marks: s.mode === 'thermal' && s.T > 1e-5 && s.T < 1e5 ? mk(s.T, s.gR) : [] });
      if (D.xnChart) { const X = D.xnChart; chart($('c-xn'), { xmin: 0.01, xmax: 2000, xlog: true, ymin: 0, ymax: 0.5, xlabel: 't（s）', ylabel: 'X_n', padL: 40, series: [{ xs: X.ts, ys: X.Xeq, color: CSS('--faint'), dash: [4, 4] }, { xs: X.ts, ys: X.Xn, color: CSS('--coral') }], vlines: [{ x: X.tNuc, color: CSS('--gold'), label: '氘瓶颈打开' }], marks: s.mode === 'thermal' && s.Xn !== undefined ? mk(s.t, s.Xn) : [] }); $('ev-bbn').innerHTML = `虚线是弱作用平衡 $X_n^{eq} = 1/(1 + e^{Q/T})$；实线离开它就是冻结。$Y_p = 2X_n(\\text{氘瓶颈}) = ${(D.bb.Yp * 100).toFixed(1)}\\%$。`; if (G.tex) G.tex($('ev-bbn')); }
      if (D.xeChart) { const X = D.xeChart, zmax = Math.max(...X.zs); chart($('c-xe'), { xmin: Math.max(50, Math.min(...X.zs)), xmax: zmax, xlog: true, ymin: 1e-4, ymax: 1.2, ylog: true, xlabel: '红移 z', ylabel: 'x_e', padL: 44, series: [{ xs: X.zs, ys: X.xe, color: CSS('--violet') }], vlines: isFinite(D.rc.zDec) ? [{ x: D.rc.zDec, color: CSS('--gold'), label: '光子退耦' }] : [], marks: s.mode === 'thermal' && s.z < zmax ? mk(s.z, Math.max(1e-4, s.xe)) : [] }); $('ev-rec').innerHTML = isFinite(D.rc.zDec) ? `退耦在 $z = ${tn(D.rc.zDec, 4)}$（Saha 近似）；电离能 $B = ${D.rc.B_eV.toFixed(2)}$ eV，$\\eta = ${tn(D.rc.eta, 2)}$。` : '汤姆孙散射率至今高于膨胀率：没有退耦。'; if (G.tex) G.tex($('ev-rec')); }
    }
    // —— 渲染风格：暗底 + 暗角、发光精灵、热色背景（只改画法，不改任何物理量）——
    const SPR = new Map();
    function glowSprite(color, r) { // 任意 CSS 颜色的发光点：先填色，再用径向透明度裁出光晕，中心加白芯
      const key = 'g' + color + r; let c = SPR.get(key); if (c) return c;
      const R = Math.ceil(r * 4), S = 2 * R; c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
      x.fillStyle = color; x.fillRect(0, 0, S, S); x.globalCompositeOperation = 'destination-in';
      let g = x.createRadialGradient(R, R, 0, R, R, R); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(r / R, 'rgba(0,0,0,0.9)'); g.addColorStop(r * 1.8 / R, 'rgba(0,0,0,0.28)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, S, S);
      x.globalCompositeOperation = 'lighter'; g = x.createRadialGradient(R, R, 0, R, R, r * 0.9); g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, S, S);
      SPR.set(key, c); return c;
    }
    function ballSprite(color, r) { // 带高光和阴影的小球（核子），外加一圈淡光晕
      const key = 'b' + color + r; let c = SPR.get(key); if (c) return c;
      const R = Math.ceil(r * 2.6), S = 2 * R; c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
      const gs = glowSprite(color, r * 0.65); x.globalAlpha = 0.6; x.drawImage(gs, R - gs.width / 2, R - gs.height / 2);
      x.globalAlpha = 1; x.fillStyle = color; x.beginPath(); x.arc(R, R, r, 0, Math.PI * 2); x.fill();
      let g = x.createRadialGradient(R - r * 0.4, R - r * 0.45, r * 0.05, R, R, r); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.35, 'rgba(255,255,255,0.15)'); g.addColorStop(1, 'rgba(0,0,10,0.55)'); x.fillStyle = g; x.beginPath(); x.arc(R, R, r, 0, Math.PI * 2); x.fill();
      SPR.set(key, c); return c;
    }
    const blit = (ctx, spr, x, y) => ctx.drawImage(spr, x - spr.width / 2, y - spr.height / 2);
    function heatRGB(T) { // 温度（GeV）→ 背景热色：蓝白 → 金 → 橙红 → 暗红 → 近黑
      const u = Math.max(0, Math.min(1, (Math.log10(Math.max(T, 1e-30)) + 10.5) / 13.5));
      const st = [[0, [8, 8, 22]], [0.1, [70, 16, 30]], [0.3, [190, 70, 36]], [0.55, [255, 170, 90]], [0.8, [255, 226, 190]], [1, [170, 190, 255]]];
      for (let i = 1; i < st.length; i++) if (u <= st[i][0]) { const [u0, a] = st[i - 1], [u1, b] = st[i], f = (u - u0) / (u1 - u0); return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)); }
      return st[st.length - 1][1];
    }
    function backdrop(ctx, w, h, rgb, amt, now) { // 暗底 + 中心热光 + 暗角
      ctx.fillStyle = '#05070f'; ctx.fillRect(0, 0, w, h);
      if (rgb && amt > 0) { const breathe = 1 + 0.04 * Math.sin((now || 0) / 900); const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.75 * breathe); g.addColorStop(0, `rgba(${rgb},${0.42 * amt})`); g.addColorStop(0.5, `rgba(${rgb},${0.16 * amt})`); g.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
      const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.6); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.72)'); ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
    }
    // —— 深空质感：共享的 GENESIS.FX 深空底图 + 本展区自己的"等离子体雾"（只改画法）——
    const FXK = G.FX;
    function deep(ctx, w, h, pal, o) { if (FXK && FXK.deepSpace) FXK.deepSpace(ctx, w, h, Object.assign({ palette: pal }, o)); else { backdrop(ctx, w, h, null, 0, 0); stars(ctx, w, h); } }
    function fogRGB(T) { const c = heatRGB(T); if (T > 1e-5) return c; const k = 0.85; return [235, 125, 62].map((v, i) => Math.round(c[i] * (1 - k) + v * k)); } // 核合成后的等离子体：几千到几十万 K，发橙光
    function fogNoise(W, H) { // 低分辨率 fBm（固定种子），缓存
      const key = 'fn' + W + 'x' + H; let n = SPR.get(key); if (n) return n;
      let sd = 99; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647, P = new Float32Array(4096); for (let i = 0; i < 4096; i++) P[i] = r();
      const hs = (i, j) => P[(((i * 73856093) ^ (j * 19349663)) >>> 0) & 4095];
      const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), a = hs(xi, yi), b = hs(xi + 1, yi), c = hs(xi, yi + 1), d = hs(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
      n = new Float32Array(W * H); let lo = 1, hi = 0; const sc = 4 / W;
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let s = 0, amp = 0.5, f = 1, nn = 0; for (let o = 0; o < 5; o++) { s += amp * vn(i * sc * f + o * 7.1, j * sc * f - o * 3.3); nn += amp; amp *= 0.5; f *= 2.1; } s /= nn; n[j * W + i] = s; if (s < lo) lo = s; if (s > hi) hi = s; }
      for (let i = 0; i < n.length; i++) n[i] = (n[i] - lo) / (hi - lo + 1e-9); SPR.set(key, n); return n;
    }
    const FOG = new Map();
    function fogLayer(ctx, w, h, rgb, fog, now) { // fog = 1：不透明的发光等离子体；往 0 走时雾从薄处撕开，撕口边缘烧得发白，露出后面的深空
      const W = Math.max(8, Math.ceil(w / 4)), H = Math.max(8, Math.ceil(h / 4)), q = Math.round(fog * 64) / 64, cq = rgb.map((v) => v >> 3 << 3), key = W + 'x' + H + ':' + cq.join(',') + ':' + q; let c = FOG.get(key);
      if (!c) { const n = fogNoise(W, H); c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), im = x.createImageData(W, H), d = im.data, thr = 1.1 - 1.2 * q, ss = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
        for (let i = 0; i < n.length; i++) { const v = n[i], a = ss(thr - 0.12, thr + 0.12, v), rim = q < 0.999 ? Math.exp(-(((v - thr) / 0.03) ** 2)) * 0.85 : 0, br = 0.28 + 0.85 * v * Math.sqrt(v);
          d[4 * i] = Math.min(255, cq[0] * br + 255 * rim); d[4 * i + 1] = Math.min(255, cq[1] * br + 205 * rim); d[4 * i + 2] = Math.min(255, cq[2] * br + 170 * rim); d[4 * i + 3] = 255 * Math.max(a * 0.95, rim * 0.9); }
        x.putImageData(im, 0, 0); if (FOG.size > 80) FOG.delete(FOG.keys().next().value); FOG.set(key, c); }
      const t = (now || 0) / 5000; ctx.save(); ctx.imageSmoothingEnabled = true; ctx.drawImage(c, -12 + 8 * Math.sin(t), -12 + 8 * Math.cos(t * 0.7), w + 24, h + 24); ctx.restore();
    }
    function fireball(ctx, w, h, c, now) { // 原初火球：三层视差的翻滚热团（远小近大）+ 白热的深处 + 暗角，看进去有纵深
      const tt = (now || 0) / 4000; ctx.save(); ctx.globalCompositeOperation = 'lighter'; let sd = 11; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647, M = Math.max(w, h);
      for (const [n, sz, sp, al] of [[22, 0.06, 0.4, 0.07], [18, 0.13, 0.8, 0.09], [10, 0.26, 1.4, 0.08]]) for (let i = 0; i < n; i++) { const bx = (r() * 1.2 - 0.1) * w + Math.sin(tt * sp + i) * w * 0.05 * sp, by = (r() * 1.2 - 0.1) * h + Math.cos(tt * 0.8 * sp + i * 1.7) * h * 0.05 * sp, br = sz * (0.6 + 0.8 * r()) * M, a = al * (0.4 + 0.6 * r());
        const g = ctx.createRadialGradient(bx, by, 0, bx, by, br); g.addColorStop(0, `rgba(${c.join(',')},${a})`); g.addColorStop(1, `rgba(${c.join(',')},0)`); ctx.fillStyle = g; ctx.fillRect(bx - br, by - br, 2 * br, 2 * br); }
      const br = 1 + 0.05 * Math.sin((now || 0) / 700), core = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, M * 0.42 * br); core.addColorStop(0, 'rgba(255,250,235,0.38)'); core.addColorStop(0.25, `rgba(${c.join(',')},0.22)`); core.addColorStop(1, `rgba(${c.join(',')},0)`); ctx.fillStyle = core; ctx.fillRect(0, 0, w, h);
      ctx.restore(); const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.hypot(w, h) * 0.6); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.7)'); ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
    }
    const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
    function glowStroke(ctx, color, width, path) { ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = color; ctx.globalAlpha *= 0.22; ctx.lineWidth = width * 4; path(); ctx.stroke(); ctx.globalAlpha /= 0.22; ctx.shadowColor = color; ctx.shadowBlur = 8; ctx.lineWidth = width; path(); ctx.stroke(); ctx.restore(); }
    function stars(ctx, w, h) { // 固定种子的星空（缓存）：深空背景的细碎星点
      const key = 's' + w + 'x' + h; let c = SPR.get(key);
      if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); let sd = 7; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < w * h / 1400; i++) { const px = r() * w, py = r() * h, b = r(), sz = b > 0.97 ? 1.6 : (b > 0.85 ? 1.1 : 0.7); x.globalAlpha = 0.25 + 0.6 * r(); x.fillStyle = b > 0.9 ? '#ffe9c4' : (b > 0.6 ? '#dfe8ff' : '#aabbee'); x.beginPath(); x.arc(px, py, sz, 0, Math.PI * 2); x.fill(); if (b > 0.97) { x.globalAlpha = 0.5; x.drawImage(glowSprite('#dfe8ff', 1.4), px - 6, py - 6); } }
        SPR.set(key, c); }
      ctx.drawImage(c, 0, 0);
    }
    // 粒子汤画布
    function soup(D, s, now) {
      const cv = $('c-soup'), { ctx, w, h } = fit(cv);
      if (s.mode === 'thermal' && s.T > 0) { const fc = fogRGB(s.T), fog = s.T > 1e-6 ? 1 : (s.decoupled ? 0 : Math.max(0, Math.min(1, 1.08 * Math.max(0, s.xe) ** 0.8)));
        ctx.fillStyle = '#02030a'; ctx.fillRect(0, 0, w, h);
        if (fog < 1) { deep(ctx, w, h, 'indigo', { seed: 11, t: (now || 0) / 1000, intensity: 1.2, stars: 1.25, vignette: 0.5 });
          const ag = Math.max(0, Math.min(1, (s.TK - 20) / 2900)) * (s.decoupled ? 0.5 : 0.8); // 最后散射面：退到四周的一圈余晖
          if (ag > 0.003) { const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.55); g.addColorStop(0, 'rgba(255,140,70,0)'); g.addColorStop(1, `rgba(255,140,70,${0.45 * ag})`); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.restore(); } }
        if (fog > 0) fogLayer(ctx, w, h, fc, fog, now);
        if (fog >= 1) fireball(ctx, w, h, fc, now);
      } else if (s.mode === 'inflation') deep(ctx, w, h, 'violet', { seed: 23, t: (now || 0) / 1000, intensity: 1.15, vignette: 0.6 }); else backdrop(ctx, w, h, null, 0.8, now);
      const rnd = Math.random;
      if (s.mode !== 'thermal') {
        if (s.mode === 'inflation') { // 哈勃视界画成发光的立体泡泡；涨落模式是发光的波：视界内闪烁（量子），被拉出视界后冻成冰蓝色的经典扰动
          FXK && FXK.bloom ? FXK.bloom(ctx, (ctx) => inflDraw(ctx), { w, h, strength: 0.85 }) : inflDraw(ctx);
          function inflDraw(ctx) {
          { let sd = 5; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647; ctx.save(); ctx.globalCompositeOperation = 'lighter'; // 远处别的哈勃区：各自因果隔绝的小泡，越远越小越暗
            for (let i = 0; i < 9; i++) { const x = r() * w * 0.5, y = r() * h, R = 3 + 14 * r() * r(), al = 0.12 + 0.25 * r(); const g = ctx.createRadialGradient(x, y, 0, x, y, R * 2.2); g.addColorStop(0, `rgba(140,110,255,${al * 0.5})`); g.addColorStop(0.45, `rgba(242,193,78,${al * 0.5})`); g.addColorStop(0.5, `rgba(242,193,78,${al})`); g.addColorStop(1, 'rgba(242,193,78,0)'); ctx.fillStyle = g; ctx.fillRect(x - R * 2.2, y - R * 2.2, R * 4.4, R * 4.4); }
            ctx.restore(); }
          const Rh = Math.min(w, h) * 0.3, cx = Math.min(w - Rh - 14, Math.max(w * 0.58, Rh + 170)), cy = h * 0.47;
          { const halo = ctx.createRadialGradient(cx, cy, Rh * 0.9, cx, cy, Rh * 1.6); halo.addColorStop(0, 'rgba(242,193,78,0.16)'); halo.addColorStop(1, 'rgba(242,193,78,0)'); ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx, cy, Rh * 1.6, 0, Math.PI * 2); ctx.fill();
            const body = ctx.createRadialGradient(cx - Rh * 0.3, cy - Rh * 0.35, Rh * 0.05, cx, cy, Rh); body.addColorStop(0, 'rgba(120,100,230,0.30)'); body.addColorStop(0.6, 'rgba(60,40,140,0.22)'); body.addColorStop(0.9, 'rgba(242,193,78,0.16)'); body.addColorStop(1, 'rgba(255,214,120,0.42)'); ctx.fillStyle = body; ctx.beginPath(); ctx.arc(cx, cy, Rh, 0, Math.PI * 2); ctx.fill();
            ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, Rh, 0, Math.PI * 2); ctx.clip(); ctx.strokeStyle = 'rgba(255,222,150,0.09)'; ctx.lineWidth = 1; // 经纬线：给泡泡一点球面感
            for (const f of [-0.6, -0.3, 0, 0.3, 0.6]) { ctx.beginPath(); ctx.ellipse(cx, cy + f * Rh, Rh * Math.sqrt(1 - f * f), Rh * 0.16 * Math.sqrt(1 - f * f), 0, 0, Math.PI * 2); ctx.stroke(); }
            for (const f of [0.25, 0.6, 0.92]) { ctx.beginPath(); ctx.ellipse(cx, cy, Rh * f, Rh, 0, 0, Math.PI * 2); ctx.stroke(); } ctx.restore();
            const hl = ctx.createRadialGradient(cx - Rh * 0.42, cy - Rh * 0.48, 0, cx - Rh * 0.42, cy - Rh * 0.48, Rh * 0.42); hl.addColorStop(0, 'rgba(255,255,255,0.38)'); hl.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = hl; ctx.beginPath(); ctx.arc(cx, cy, Rh, 0, Math.PI * 2); ctx.fill(); }
          glowStroke(ctx, CSS('--gold'), 1.6, () => { ctx.beginPath(); ctx.arc(cx, cy, Rh, 0, Math.PI * 2); });
          const phase = (now / 1000) % 1, ICE = '#bfe8ff';
          for (let k = 0; k < 4; k++) { const lam = Rh * 0.35 * Math.exp(((s.N + k * 1.3 + phase) % 5.2)); const frozen = lam > 2 * Rh, y0 = cy + (k - 1.5) * Rh * 0.5, x1 = w - 8;
            const amp = frozen ? Math.min(Rh * 0.13, 6 + lam / Rh * 2) : Rh * 0.07 * (0.8 + 0.2 * Math.sin(now / 90 + k * 2)), col = frozen ? ICE : CSS('--teal');
            const path = () => { ctx.beginPath(); for (let x = 8; x <= x1; x += 3) { const y = y0 + amp * Math.sin(2 * Math.PI * (x - cx) / lam + k); if (x > 8) ctx.lineTo(x, y); else ctx.moveTo(x, y); } };
            if (frozen) { ctx.save(); path(); ctx.lineTo(x1, y0); ctx.lineTo(8, y0); ctx.closePath(); const fg = ctx.createLinearGradient(0, y0 - amp, 0, y0 + amp); fg.addColorStop(0, 'rgba(191,232,255,0.22)'); fg.addColorStop(0.5, 'rgba(191,232,255,0.02)'); fg.addColorStop(1, 'rgba(191,232,255,0.22)'); ctx.fillStyle = fg; ctx.fill(); ctx.restore(); }
            ctx.save(); ctx.globalAlpha = 0.45; glowStroke(ctx, col, 1.5, path); ctx.restore();
            ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, Rh, 0, Math.PI * 2); ctx.clip(); glowStroke(ctx, col, 2, path); ctx.restore(); // 视界内更亮：像透过泡泡看
            if (frozen) { for (let x = 8 + ((cx - 8) % (lam / 2) + lam / 2) % (lam / 2) + lam / 4; x <= x1; x += lam / 2) { const y = y0 + amp * Math.sin(2 * Math.PI * (x - cx) / lam + k); blit(ctx, glowSprite(ICE, 2.2), x, y); ctx.strokeStyle = 'rgba(220,244,255,0.8)'; ctx.lineWidth = 1; ctx.beginPath(); for (let j = 0; j < 3; j++) { const a = j * Math.PI / 3; ctx.moveTo(x - 4 * Math.cos(a), y - 4 * Math.sin(a)); ctx.lineTo(x + 4 * Math.cos(a), y + 4 * Math.sin(a)); } ctx.stroke(); } }
            else { for (let j = 0; j < 3; j++) { const x = 8 + ((now / 7 + j * 290 + k * 97) % (x1 - 8)); blit(ctx, glowSprite(col, 1.8), x, y0 + amp * Math.sin(2 * Math.PI * (x - cx) / lam + k)); } }
            label(ctx, frozen ? '冻结：波长 > 视界' : '量子涨落：波长 < 视界', 12, y0 - Rh * 0.13 - 6, 'left', col); }
          label(ctx, '哈勃视界 1/H（不变）', cx, Math.min(h - 30, cy + Rh + 20), 'center', CSS('--gold'));
          label(ctx, '量子涨落 δφ = H/2π 的模式，每个哈勃时间被拉长 e 倍', 12, h - 10, 'left');
          }
        } else { ctx.fillStyle = '#aab4d4'; ctx.font = '14px Space Grotesk'; ctx.textAlign = 'center'; ctx.fillText(s.mode === 'planck' ? '普朗克时期：没有可信的图像' : (s.mode === 'pre' ? '暴胀之前：未知' : (s.mode === 'prebounce' ? '反弹之前：收缩中的前宇宙' : (s.mode === 'coldbounce' ? '反弹太冷：没有粒子汤' : '没有辐射'))), w / 2, h / 2); }
        return;
      }
      // 相对论性粒子：每种 ∝ 份额；某种粒子从汤里消失时，画出它消失的反应（湮灭、衰变、禁闭）
      const total = 230, wantMap = new Map(); for (const p of s.species) if (p.frac > 0.004) wantMap.set(p.name, { n: Math.round(p.frac * total), color: p.color });
      for (const [name, info] of wantMap) { if (!ET.dots.has(name)) ET.dots.set(name, []); const arr = ET.dots.get(name); while (arr.length < info.n) arr.push({ x: rnd() * w, y: rnd() * h, vx: (rnd() - .5) * 2, vy: (rnd() - .5) * 2, c: info.color, life: 1 }); if (arr.length > info.n) shrink(name, arr, info.n, now); }
      for (const [name, arr] of ET.dots) if (!wantMap.has(name)) { shrink(name, arr, Math.max(0, arr.length - 6), now); if (!arr.length) ET.dots.delete(name); }
      const scatter = !s.decoupled && s.T < 1e-6 && s.xe > 0.05; // 复合前：光子被自由电子散射，走折线
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (const [name, arr] of ET.dots) for (const d of arr) { const ox = d.x, oy = d.y; if (s.decoupled && name.startsWith('γ')) { d.x += d.vx * 2.2; d.y += d.vy * 2.2; } else { d.x += d.vx + (rnd() - .5) * 2.5; d.y += d.vy + (rnd() - .5) * 2.5; } if (d.x < 0) d.x += w; if (d.x > w) d.x -= w; if (d.y < 0) d.y += h; if (d.y > h) d.y -= h;
        // 拖尾：记最近几帧的位置（穿过边界时断开）
        const tr = d.tr || (d.tr = []); if (Math.abs(d.x - ox) > 30 || Math.abs(d.y - oy) > 30) tr.length = 0; tr.push(d.x, d.y); if (tr.length > 14) tr.splice(0, 2);
        if (tr.length >= 4) { ctx.strokeStyle = d.c; ctx.lineWidth = 1.6; for (let j = 2; j < tr.length; j += 2) { ctx.globalAlpha = 0.32 * j / tr.length; ctx.beginPath(); ctx.moveTo(tr[j - 2], tr[j - 1]); ctx.lineTo(tr[j], tr[j + 1]); ctx.stroke(); } }
        ctx.globalAlpha = s.decoupled ? 0.6 : 0.9; blit(ctx, glowSprite(d.c, 2.2), d.x, d.y); }
      ctx.restore(); ctx.globalAlpha = 1;
      { // 彩点图例：份额最大的几种
        const top = [...wantMap].sort((p, q) => q[1].n - p[1].n).slice(0, 7); ctx.font = '10px Space Grotesk'; ctx.textAlign = 'left'; let x = 10; const y = 14;
        for (const [name, info] of top) { const tw = ctx.measureText(name).width + 16; if (x + tw > w - 10) break; ctx.fillStyle = 'rgba(5,7,15,0.62)'; ctx.fillRect(x - 3, y - 9, tw + 2, 14); blit(ctx, glowSprite(info.color, 2.4), x + 3, y - 2.5); ctx.fillStyle = 'rgba(240,244,255,0.95)'; ctx.fillText(name, x + 9, y + 1); x += tw + 6; }
        if (wantMap.size > top.length) { ctx.fillStyle = 'rgba(233,237,249,0.6)'; ctx.fillText('…', x, y + 1); }
      }
      // 核子（T < 1 GeV 出现）：40 个；n⇄p 按弱作用速率翻转；核合成时 p+n→D、D+D→⁴He 动画；复合时电子落进质子
      if (s.T < THERMAL.T_QCD && s.Xn !== undefined) {
        if (!ET.nuc) { ET.nuc = []; for (let i = 0; i < 40; i++) ET.nuc.push({ x: rnd() * w, y: rnd() * h, vx: (rnd() - .5) * .6, vy: (rnd() - .5) * .6, n: i % 2 === 1 && i < 2 * Math.round(40 * s.Xn) }); ET.bbnAnim = null; ET.bound = 0; }
        const nN = Math.round(40 * s.Xn), heGroups = s.bbnDone ? Math.floor(40 * s.He / 4) : 0;
        for (let i = 0; i < ET.nuc.length; i++) { const d = ET.nuc[i]; d.x += d.vx + (rnd() - .5) * .6; d.y += d.vy + (rnd() - .5) * .6; if (d.x < 0) d.x += w; if (d.x > w) d.x -= w; if (d.y < 0) d.y += h; if (d.y > h) d.y -= h; }
        if (!s.bbnDone) {
          ET.bbnAnim = null;
          // 翻转频率跟着 Γ/H 走：平衡期每秒好几次，冻结后越来越稀，之后只剩中子衰变
          let count = 0; for (const d of ET.nuc) if (d.n) count++;
          const perSec = Math.min(8, 2.5 * (s.weakOverH || 0)), due = now - ET.flipLast > 1000 / Math.max(perSec, 1e-3);
          const needDown = count > nN, needUp = count < nN;
          if ((due && perSec > 0.02) || (needDown && now - ET.flipLast > 350) || (needUp && now - ET.flipLast > 350)) {
            let toP; if (needDown) toP = true; else if (needUp) toP = false; else toP = rnd() < s.lnp * s.Xn / (s.lnp * s.Xn + s.lpn * (1 - s.Xn) + 1e-300);
            const pool = ET.nuc.filter((d) => d.n === toP); if (pool.length) { const d = pool[Math.floor(rnd() * pool.length)]; d.n = !toP; ET.flipLast = now;
              const decay = s.frozen && s.weakOverH < 0.5 || s.T < 0.1e-3; const txt = toP ? (decay ? 'n → p + e⁻ + ν̄ₑ' : (rnd() < 0.5 ? 'n + νₑ → p + e⁻' : 'n + e⁺ → p + ν̄ₑ')) : (rnd() < 0.5 ? 'p + e⁻ → n + νₑ' : 'p + ν̄ₑ → n + e⁺');
              fx(d.x, d.y, txt, toP ? '#e9edf9' : '#98a4c7', toP ? ['#5fe0cf', '#98a4c7'] : ['#98a4c7'], now, w); }
          }
          for (const d of ET.nuc) { blit(ctx, ballSprite(d.n ? '#98a4c7' : '#e9edf9', 3.4), d.x, d.y); }
          label(ctx, s.frozen ? (s.weakOverH < 0.5 ? '白：质子；灰：中子（已冻结，只剩衰变）' : '白：质子；灰：中子（正在冻结）') : `白：质子；灰：中子（弱作用平衡，Γ/H = ${sig(s.weakOverH, 2)}）`, 10, h - 10, 'left');
        } else {
          // 核合成动画：第 g 组是核子 4g..4g+3（4g、4g+2 质子，4g+1、4g+3 中子）；先配成两个氘，再合成 ⁴He
          if (!ET.bbnAnim) { ET.bbnAnim = { t0: now, skip: s.T < D.bb.Tnuc / 3, flashed: new Set() }; for (let g = 0; g < heGroups; g++) for (let k = 0; k < 4; k++) { const d = ET.nuc[4 * g + k]; d.n = k % 2 === 1; d.sx = d.x; d.sy = d.y; delete d.gx; } for (let i = 4 * heGroups; i < 40; i++) ET.nuc[i].n = false; }
          const A = ET.bbnAnim, el = A.skip ? 1e9 : (now - A.t0) / 1000, u1 = Math.min(1, el / 1.4), u2 = Math.min(1, Math.max(0, (el - 1.6) / 1.2)), ease = (u) => u * u * (3 - 2 * u);
          for (let g = 0; g < heGroups; g++) {
            const L = ET.nuc[4 * g], P2 = ET.nuc[4 * g + 2];
            // 阶段一：两个中子分别落向自己的质子（p + n → D + γ）
            for (const [ni, pi] of [[1, 0], [3, 2]]) { const n = ET.nuc[4 * g + ni], p = ET.nuc[4 * g + pi]; const e = ease(u1); n.x = n.sx + (p.x - n.sx) * e; n.y = n.sy + (p.y - n.sy) * e; if (u1 >= 1 && !A.flashed.has(4 * g + ni) && !A.skip) { A.flashed.add(4 * g + ni); fx(p.x, p.y, 'p + n → D + γ', '#f2c14e', ['#f2c14e'], now, w); } }
            // 阶段二：两个氘合并（D + D → ³He + n，³He + D → ⁴He + p）
            if (u1 >= 1) { if (P2.gx === undefined) { P2.gx = P2.x; P2.gy = P2.y; } const e = ease(u2); const tx = P2.gx + (L.x - P2.gx) * e, ty = P2.gy + (L.y - P2.gy) * e; P2.x = tx; P2.y = ty; ET.nuc[4 * g + 3].x = tx; ET.nuc[4 * g + 3].y = ty; if (u2 >= 1 && !A.flashed.has('he' + g) && !A.skip) { A.flashed.add('he' + g); fx(L.x, L.y, 'D + D → ³He + n → ⁴He', '#f2c14e', ['#e9edf9', '#98a4c7'], now, w); } }
            if (u2 >= 1) { const d = L; for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2; blit(ctx, ballSprite(k < 2 ? '#e9edf9' : '#98a4c7', 3.4), d.x + 4 * Math.cos(a), d.y + 4 * Math.sin(a)); } glowStroke(ctx, CSS('--gold'), 1.1, () => { ctx.beginPath(); ctx.arc(d.x, d.y, 9, 0, Math.PI * 2); }); }
            else { for (let k = 0; k < 4; k++) { const d = ET.nuc[4 * g + k]; blit(ctx, ballSprite(d.n ? '#98a4c7' : '#e9edf9', 3.4), d.x, d.y); } if (u1 >= 1) { for (const pi of [0, 2]) { const p = ET.nuc[4 * g + pi]; glowStroke(ctx, 'rgba(242,193,78,0.75)', 1, () => { ctx.beginPath(); ctx.arc(p.x, p.y, 6.5, 0, Math.PI * 2); }); } } }
          }
          // 剩下的质子；复合：电子按 1 − x_e 的比例落进质子（p + e⁻ → H + γ），退耦后全部束缚
          const free = 40 - 4 * heGroups, wantBound = s.T < 1e-6 ? Math.round(free * Math.max(0, Math.min(1, 1 - s.xe))) : 0;
          if (wantBound < ET.bound) ET.bound = wantBound; // 往回拖：电子又被打掉
          if (wantBound > ET.bound && !ET.playing) ET.bound = wantBound; // 时间没在走（拖动或跳转）：直接到位，不按墙上时钟慢慢复合
          if (wantBound > ET.bound && now - (ET.fxLast.rec || 0) > 250) { const d = ET.nuc[4 * heGroups + ET.bound]; ET.bound++; ET.fxLast.rec = now; fx(d.x, d.y, 'p + e⁻ → H + γ', '#5fe0cf', ['#f2c14e'], now, w); }
          for (let i = 4 * heGroups; i < 40; i++) { const d = ET.nuc[i]; blit(ctx, ballSprite('#e9edf9', 3.4), d.x, d.y);
            if (i - 4 * heGroups < ET.bound) { const a = now / 300 + i; ctx.strokeStyle = 'rgba(95,224,207,0.22)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(d.x, d.y, 8, 0, Math.PI * 2); ctx.stroke(); blit(ctx, glowSprite(CSS('--teal'), 1.7), d.x + 8 * Math.cos(a), d.y + 8 * Math.sin(a)); } }
          label(ctx, u2 < 1 ? '核合成进行中：中子找质子成氘，氘再成 ⁴He' : (ET.bound > 0 ? `白：质子；青：束缚电子（${ET.bound}/${free} 个氢原子已复合）；金圈：⁴He × ${heGroups}` : `白：质子 × ${free}；金圈：⁴He × ${heGroups}（Y_p = ${(s.He * 100).toFixed(0)}% 是质量份额：40 个核子里约 ${Math.round(40 * s.He)} 个进了 ⁴He）`), 10, h - 10, 'left');
        }
      }
      drawFx(ctx, now);
      label(ctx, s.decoupled ? '光子直线飞行：退耦了' : (scatter ? '光子被自由电子散射：γ + e⁻ → γ + e⁻' : '彩点：相对论性粒子，按能量份额'), w - 10, h - 10, 'right');
    }
    // 某种粒子从汤里减少：按速率限制画出它消失的反应
    const RX = { 'e± 电子': ['e⁺ + e⁻ → γ + γ', ['#f2c14e', '#f2c14e']], 'μ': ['μ → e + ν̄ₑ + ν_μ', ['#5fe0cf', '#98a4c7', '#98a4c7']], 'τ': ['τ → ν_τ + 强子', ['#98a4c7', '#d9a066']], 'π 介子': ['π⁰ → γ + γ', ['#f2c14e', '#f2c14e']], 'K 介子': ['K → π + π', ['#d9a066', '#d9a066']], 'η 介子': ['η → γ + γ', ['#f2c14e', '#f2c14e']], 'u d 夸克': ['禁闭：q q q → p, n', ['#e9edf9']], 's 奇夸克': ['s + s̄ → 湮灭', ['#f2c14e']], 'g 胶子': ['禁闭：胶子进了强子', ['#d9a066']], 'c 粲夸克': ['c + c̄ → 湮灭', ['#f2c14e', '#f2c14e']], 'b 底夸克': ['b + b̄ → 湮灭', ['#f2c14e', '#f2c14e']], 't 顶夸克': ['t → W + b', ['#ff6f87', '#5f8fff']], 'W±': ['W → q + q̄ / ℓ + ν', ['#2f5fa0', '#2f5fa0']], 'Z': ['Z → f + f̄', ['#5fe0cf', '#5fe0cf']], 'H 希格斯': ['H → b + b̄', ['#5f8fff', '#5f8fff']] };
    function shrink(name, arr, target, now) { const rx = RX[name]; const cv = $('c-soup'); const w = cv.clientWidth || 560; let budget = 1; while (arr.length > target) { const d = arr.pop(); if (rx && budget > 0 && now - (ET.fxLast[name] || 0) > 160) { budget--; ET.fxLast[name] = now; fx(d.x, d.y, rx[0], d.c, rx[1], now, w); if (name === 'e± 电子' && arr.length > target) arr.pop(); } } }
    function fx(x, y, text, color, sparks, now, w) { if (ET.fx.length > 12) ET.fx.shift(); ET.fx.push({ x: Math.max(70, Math.min((w || 560) - 70, x)), y, text, color, t0: now, dur: 950, sp: sparks.map((c) => { const a = Math.random() * Math.PI * 2; return { c, vx: Math.cos(a), vy: Math.sin(a) }; }) }); }
    function drawFx(ctx, now) {
      ET.fx = ET.fx.filter((f) => now - f.t0 < f.dur);
      for (const f of ET.fx) { const u = (now - f.t0) / f.dur, fade = 1 - u * u;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        // 闪光：白芯 + 彩色光晕，前 30% 最亮
        const fl = Math.max(0, 1 - u / 0.35), R = 6 + 26 * Math.sqrt(u); if (fl > 0) { ctx.globalAlpha = fl; const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, R); g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.3, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y, R, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = fl * 0.8; blit(ctx, glowSprite(f.color, 5), f.x, f.y); }
        ctx.globalAlpha = fade; glowStroke(ctx, f.color, 1.3, () => { ctx.beginPath(); ctx.arc(f.x, f.y, 3 + 20 * u, 0, Math.PI * 2); });
        for (const s of f.sp) { const px = f.x + s.vx * 44 * u, py = f.y + s.vy * 44 * u; ctx.strokeStyle = s.c; ctx.lineWidth = 1.4; ctx.globalAlpha = fade * 0.5; ctx.beginPath(); ctx.moveTo(f.x + s.vx * 44 * u * 0.55, f.y + s.vy * 44 * u * 0.55); ctx.lineTo(px, py); ctx.stroke(); ctx.globalAlpha = fade; blit(ctx, glowSprite(s.c, 2.2), px, py); }
        ctx.restore();
        ctx.globalAlpha = fade; ctx.font = '600 11px Space Grotesk'; ctx.textAlign = 'center'; ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 4; ctx.fillStyle = '#fff'; ctx.fillText(f.text, f.x, f.y - 12 - 10 * u); ctx.shadowBlur = 0; }
      ctx.globalAlpha = 1;
    }
    // 声波面板：一个原初涨落 → 光子-重子流体里的声波壳 → 退耦时冻结成声学视界
    function wave(D, s, now) {
      const cv = $('c-wave'); if (!cv) return; const { ctx, w, h } = fit(cv); deep(ctx, w, h, 'teal', { seed: 5, t: (now || 0) / 1000, intensity: 0.8, vignette: 0.6 });
      const rc = D.rc, msg = (m, sub) => { ctx.fillStyle = '#aab4d4'; ctx.font = '13px Space Grotesk'; ctx.textAlign = 'center'; ctx.fillText(m, w / 2, h / 2 - (sub ? 8 : 0)); if (sub) { ctx.font = '11px Space Grotesk'; ctx.fillStyle = CSS('--dim'); ctx.fillText(sub, w / 2, h / 2 + 12); } $('wave-cards').innerHTML = ''; $('ev-wave').textContent = ''; ET.lastWave = null; ET.lastWaveStory = null; };
      if (D.noRad || D.coldBounce || !rc || !rc.rsTab || rc.transparentEarly || rc.pairPlasma) return msg(D.noRad ? '没有辐射，也就没有光子-重子流体' : (D.coldBounce ? '反弹太冷：没有等离子体' : '退耦太早：光子-重子流体没形成过'));
      if (s.mode !== 'thermal') return msg(s.mode === 'inflation' ? '暴胀期：涨落还在被拉出视界' : '还没有热的等离子体', '再加热之后，这里会把一个原初涨落放大：看光子-重子流体怎么跑出一个球壳，一直长到 r_s');
      const a = s.a, aDec = rc.aDec || 1, dec = isFinite(rc.zDec) && a > aDec, rNow = rc.rsOf(Math.min(a, aDec)), rFinal = rc.rs, m = D.m;
      let rGam = rNow; if (dec) { if (!ET.chiCache || ET.chiCache.a !== a) ET.chiCache = { a, chi: COSMO.confQuad(m, aDec, a) * COSMO.CKMS / m.H0 }; rGam = rFinal + ET.chiCache.chi; }
      const scale = Math.max(rGam, rNow, 1e-4) * 1.45, side = Math.min(h - 40, w * 0.55), cx = 16 + side / 2, cy = 16 + side / 2, px = (r) => r / scale * side / 2;
      // 俯视图
      const topView = (ctx) => {
      ctx.save(); ctx.beginPath(); ctx.rect(cx - side / 2, cy - side / 2, side, side); ctx.clip();
      { const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, side * 0.75); bg.addColorStop(0, 'rgba(40,30,80,0.35)'); bg.addColorStop(1, 'rgba(5,7,15,0)'); ctx.fillStyle = bg; ctx.fillRect(cx - side / 2, cy - side / 2, side, side); }
      const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(4, px(scale * 0.06))); grd.addColorStop(0, 'rgba(176,140,255,0.9)'); grd.addColorStop(1, 'rgba(176,140,255,0)'); ctx.fillStyle = grd; ctx.fillRect(cx - side / 2, cy - side / 2, side, side);
      if (rFinal > 0 && px(rFinal) < side / 2) { ctx.strokeStyle = 'rgba(233,237,249,0.35)'; ctx.setLineDash([4, 5]); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, px(rFinal), 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); }
      // 发光的球壳：半径不变，只是画成有体积的壳（边缘亮、内部淡）加一点高光，像从外面看一个透明泡泡
      const ring = (r, color, wd, alpha) => { if (!(r > 0)) return; const R = Math.max(1.5, px(r)), t = Math.max(1.5, wd), sh = 1 + 0.06 * Math.sin(now / 260 + r);
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha;
        if (R > 6) { const inner = ctx.createRadialGradient(cx, cy, 0, cx, cy, R); inner.addColorStop(0, hexA(color, 0)); inner.addColorStop(0.7, hexA(color, 0.05)); inner.addColorStop(0.97, hexA(color, 0.28)); inner.addColorStop(1, hexA(color, 0)); ctx.fillStyle = inner; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
          const hl = ctx.createRadialGradient(cx - R * 0.38, cy - R * 0.42, 0, cx - R * 0.38, cy - R * 0.42, R * 0.75); hl.addColorStop(0, 'rgba(255,255,255,0.16)'); hl.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = hl; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill(); }
        const o = R + t * 1.3 * sh, i0 = Math.max(0, R - t * 1.3 * sh), band = ctx.createRadialGradient(cx, cy, i0, cx, cy, o); band.addColorStop(0, hexA(color, 0)); band.addColorStop(0.5, hexA(color, 0.42)); band.addColorStop(1, hexA(color, 0)); ctx.fillStyle = band; ctx.beginPath(); ctx.arc(cx, cy, o, 0, Math.PI * 2); ctx.fill();
        if (R > 18) { ctx.lineWidth = 1; for (const [f, rx, ry] of [[0, 1, 0.28], [0.45, 0.89, 0.25], [-0.45, 0.89, 0.25]]) { ctx.strokeStyle = hexA(color, 0.16); ctx.beginPath(); ctx.ellipse(cx, cy + f * R, R * rx, R * ry, 0, 0, Math.PI * 2); ctx.stroke(); } ctx.strokeStyle = hexA(color, 0.12); ctx.beginPath(); ctx.ellipse(cx, cy, R * 0.35, R, 0, 0, Math.PI * 2); ctx.stroke(); }
        ctx.shadowColor = color; ctx.shadowBlur = 10; ctx.strokeStyle = hexA(color, 0.9); ctx.lineWidth = Math.min(2, t * 0.5); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); };
      if (!dec) { ring(rNow, '#f2c14e', Math.max(2, px(rNow) * 0.12), 0.95); ring(rNow, '#e9edf9', 1, 0.6); }
      else { ring(rFinal, '#e9edf9', 3, 0.9); const fade = Math.max(0.08, rFinal / rGam); ring(rGam, '#f2c14e', Math.max(2, px(rGam) * 0.05), fade); }
      ctx.restore(); };
      if (FXK && FXK.bloom) FXK.bloom(ctx, topView, { w, h, strength: 0.6 }); else topView(ctx);
      ctx.strokeStyle = 'rgba(152,164,199,0.4)'; ctx.strokeRect(cx - side / 2 + 0.5, cy - side / 2 + 0.5, side - 1, side - 1);
      // 比例尺
      const nice = Math.pow(10, Math.floor(Math.log10(scale * 0.5))), barR = [1, 2, 5].map((k) => k * nice).filter((v) => v <= scale * 0.6).pop() || nice, bl = px(barR);
      ctx.strokeStyle = '#e9edf9'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx - side / 2 + 10, cy + side / 2 - 12); ctx.lineTo(cx - side / 2 + 10 + bl, cy + side / 2 - 12); ctx.stroke();
      ctx.fillStyle = '#e9edf9'; ctx.font = '11px Space Grotesk'; ctx.textAlign = 'left'; ctx.fillText(unitLen(barR * 3.0857e24) + ' 共动', cx - side / 2 + 10, cy + side / 2 - 18);
      // 右侧：径向剖面（示意）
      const x0 = cx + side / 2 + 26, pw = w - x0 - 10, y0 = 24, ph = side - 40;
      ctx.strokeStyle = 'rgba(152,164,199,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y0 + ph); ctx.lineTo(x0 + pw, y0 + ph); ctx.moveTo(x0, y0); ctx.lineTo(x0, y0 + ph); ctx.stroke();
      ctx.fillStyle = '#c3cbe4'; ctx.font = '11px Space Grotesk'; ctx.textAlign = 'center'; ctx.fillText('距离中心（共动）→', x0 + pw / 2, y0 + ph + 14); ctx.save(); ctx.translate(x0 - 8, y0 + ph / 2); ctx.rotate(-Math.PI / 2); ctx.fillText('δ（示意）', 0, 0); ctx.restore();
      const prof = (fn, color, dash) => { ctx.setLineDash(dash || []); const path = () => { ctx.beginPath(); for (let i = 0; i <= 120; i++) { const r = scale * i / 120, v = fn(r); const X = x0 + pw * i / 120, Y = y0 + ph - ph * 0.9 * Math.max(0, Math.min(1, v)); if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); } };
        if (!dash) { path(); ctx.lineTo(x0 + pw, y0 + ph); ctx.lineTo(x0, y0 + ph); ctx.closePath(); const fg = ctx.createLinearGradient(0, y0, 0, y0 + ph); fg.addColorStop(0, hexA(color, 0.22)); fg.addColorStop(1, hexA(color, 0)); ctx.fillStyle = fg; ctx.fill(); }
        glowStroke(ctx, color, 1.8, path); ctx.setLineDash([]); };
      const g = (r, r0, sgm) => Math.exp(-0.5 * ((r - r0) / sgm) ** 2), sw = Math.max(scale * 0.025, rNow * 0.08);
      prof((r) => g(r, 0, scale * 0.04), '#b08cff');
      if (!dec) { prof((r) => 0.65 * g(r, rNow, sw), '#f2c14e'); prof((r) => 0.65 * g(r, rNow, sw), '#e9edf9', [3, 3]); }
      else { prof((r) => 0.45 * g(r, rFinal, sw), '#e9edf9'); prof((r) => 0.45 * Math.max(0.08, rFinal / rGam) * g(r, rGam, Math.max(sw, rGam * 0.08)), '#f2c14e'); }
      ctx.font = '11px Space Grotesk'; ctx.textAlign = 'left'; let ly = y0 + 10; for (const [c, tx] of [['#b08cff', '暗物质'], ['#f2c14e', '光子'], ['#e9edf9', '重子']]) { ctx.save(); ctx.shadowColor = c; ctx.shadowBlur = 6; ctx.fillStyle = c; ctx.fillRect(x0 + 6, ly - 4, 12, 3); ctx.restore(); ctx.fillStyle = '#dfe6f8'; ctx.fillText(tx, x0 + 22, ly); ly += 14; }
      // 读数
      const R = rc.R(Math.min(a, aDec)), cs = rc.cs(Math.min(a, aDec)), K = [];
      K.push(['gold', dec ? '退耦时的声速 $c_s/c$' : '声速 $c_s/c$', cs.toFixed(3), `$1/\\sqrt{3(1+R)}$，$R = 3\\rho_b/4\\rho_\\gamma = ${tn(R, 2)}$` + (dec ? '；退耦后重子不再被光子推，声波停了' : '')]);
      K.push([dec ? 'teal' : 'gold', dec ? '重子壳（冻结）' : '声波壳的半径', unitLen(rNow * 3.0857e24), dec ? '退耦后声波停了：这就是声学视界' : (rFinal > 0 ? `退耦时将是 ${unitLen(rFinal * 3.0857e24)}` : '这个宇宙至今没有退耦，壳还在长')]);
      if (dec) K.push(['violet', '光子已飞出', unitLen(rGam * 3.0857e24), '自由流动，把壳的记忆带到今天的 CMB 上']);
      if (D.thetaStar) K.push(['violet', 'CMB 上的角尺度 $\\theta_*$', D.thetaStar.deg.toFixed(3) + '°', `$\\ell_A = \\pi/\\theta_* = ${Math.round(D.thetaStar.lA)}$，第一峰约在 $0.73\\,\\ell_A \\approx ${Math.round(0.73 * D.thetaStar.lA)}$`]);
      const html = K.map(([c, k, v, i]) => `<div class="k ${c}"><small>${k}</small><b class="mono" style="font-size:17px">${v}</b><i>${i}</i></div>`).join('');
      if (html !== ET.lastWave) { $('wave-cards').innerHTML = html; ET.lastWave = html; if (G.tex) G.tex($('wave-cards')); }
      const story = dec ? '退耦后光子自由飞行，带着壳的印记成为 CMB 的声学峰；重子壳留在原地，后来和中心的暗物质互相吸引——今天星系的两点关联函数在 $r_s$ 处有一个小峰（重子声学振荡）。' : '一个原初涨落：暗物质留在中心，光子-重子流体被辐射压推成一个球壳向外跑，声速 $c_s = c/\\sqrt{3(1+R)}$——重子越多（$R$ 越大）跑得越慢。壳走过的共动距离就是 $r_s$。';
      if (story !== ET.lastWaveStory) { $('ev-wave').innerHTML = story; ET.lastWaveStory = story; if (G.tex) G.tex($('ev-wave')); }
    }
    function label(ctx, text, x, y, align, color) { ctx.font = '11px Space Grotesk'; const tw = ctx.measureText(text).width, bx = align === 'right' ? x - tw - 6 : (align === 'center' ? x - tw / 2 - 5 : x - 4); ctx.fillStyle = 'rgba(5,7,15,0.72)'; ctx.strokeStyle = 'rgba(152,164,199,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx, y - 12, tw + 10, 16, 5); else ctx.rect(bx, y - 12, tw + 10, 16); ctx.fill(); ctx.stroke(); ctx.fillStyle = color || '#dfe6f8'; ctx.textAlign = align; ctx.fillText(text, x, y); }
    function render(now) {
      const D = prepare(); const t = Math.pow(10, ET.logt); const s = stateAt(D, t);
      $('ev-t').textContent = 't = ' + (ET.logt < -3 ? t.toExponential(2) + ' s' : unitTime(t)); $('es-t').value = ET.logt;
      const [title, body] = epochText(D, s); $('ev-epoch').textContent = title; if (body !== ET.lastStory) { $('ev-story').innerHTML = body; ET.lastStory = body; if (G.tex) G.tex($('ev-story')); } if (D.coldBounce || D.noRad) { $('e-cards').innerHTML = ''; $('e-chips').innerHTML = ''; }
      if (!(D.coldBounce || D.noRad)) cards(D, s); soup(D, s, now || 0); wave(D, s, now || 0); if (!ET.lastT || Math.abs(ET.logt - ET.lastT) > 0.05 || !ET.chartsDrawn) { charts(D, s); ET.lastT = ET.logt; ET.chartsDrawn = true; }
    }
    function tick(now) {
      if (!ET.playing) return; const dt = ET.last ? (now - ET.last) / 1000 : 0; ET.last = now;
      ET.logt += dt / (+$('es-speed').value); if (ET.logt >= 13.2) { ET.logt = 13.2; ET.playing = false; $('eb-play').textContent = '▶ 慢放'; }
      render(now); if (ET.playing) ET.raf = requestAnimationFrame(tick);
    }
    $('eb-play').addEventListener('click', () => { ET.playing = !ET.playing; $('eb-play').textContent = ET.playing ? '⏸ 暂停' : '▶ 慢放'; if (ET.playing) { const D = prepare(); if (ET.logt >= 13.2 || ET.logt < (D.startLog || -43)) { ET.logt = D.startLog || -43; ET.fx = []; toast('放到头了，从暴胀开始重放'); } ET.last = 0; ET.raf = requestAnimationFrame(tick); } });
    $('eb-next').addEventListener('click', () => { const D = prepare(); if (D.noRad || D.coldBounce) return; const cur = ET.logt + 1e-6; const nx = D.events.map((e) => Math.log10(e.t)).find((l) => l > cur); ET.logt = nx === undefined ? D.startLog : nx; ET.playing = false; ET.fx = []; $('eb-play').textContent = '▶ 慢放'; render(performance.now()); if (nx === undefined) toast('已到最后一个事件，回到开头'); });
    $('es-t').addEventListener('input', () => { ET.logt = +$('es-t').value; ET.playing = false; ET.fx = []; $('eb-play').textContent = '▶ 慢放'; render(performance.now()); });
    let idleRaf = 0; function idle(now) { if (!ET.playing && G.current === 'early') render(now); idleRaf = requestAnimationFrame(idle); }
    function enter() { const D = prepare(); if (!ET.logt || ET.logt < (D.lo || -43) || ET.logt >= 13.2) ET.logt = D.startLog || -37; render(performance.now()); if (!idleRaf) idleRaf = requestAnimationFrame(idle); }
    function leave() { ET.playing = false; $('eb-play').textContent = '▶ 慢放'; }
    window.addEventListener('resize', () => { if (G.current === 'early') { ET.chartsDrawn = false; render(performance.now()); } });
    return { enter, leave, invalidate: () => { ET.dirty = true; ET.chartsDrawn = false; ET.dots.clear(); ET.nuc = null; ET.fx = []; ET.bbnAnim = null; ET.bound = 0; ET.chiCache = null; ET.lastWave = null; } };
  })();
  window.GENESIS_Q_HALL = (hall) => { G.current = hall; if (hall === 'early') { if (!forge.R) forge.solve(); early.enter(); } else early.leave(); };

  window.GENESIS_QSTATE = () => ({ T0_K: QS.T0, Neff: QS.Neff, Ob: QS.Ob, As: QS.As, ns: QS.ns, r: QS.r, alpha_rel: QS.alpha, me_rel: QS.me, Q_MeV: QS.Q, GF_rel: QS.GF, LQC: QS.lqc ? 'ρ_c = 10^' + QS.rhoC + ' ρ_crit' : 'off' });
  syncQ();
})();
