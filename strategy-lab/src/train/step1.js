// Copyright (c) 2026 Zechen Bian. All rights reserved. 版权所有，保留所有权利。
// Not open source. See LICENSE at the repository root. 非开源，详见仓库根目录 LICENSE。
/* 训练调试实验室 · 第 1 步：学习率。
 * 设计目标（给独立试玩对照用，页面上不说破）：玩家自己发现，学习率的上限由最陡的方向决定（超过约 2/曲率 就越跳越远），
 * 收敛的快慢由最平的方向决定（步数随条件数 κ 成正比地增长），所以特征的量级相差悬殊时要先标准化。
 * 三个实验：1a 一维、曲率藏起来，玩家从"每步乘了多少"反推曲率；1b 二维的狭长山谷，比三个 κ 下的最少步数；
 * 1c 真实的房价数据（Ames），原始单位、只减均值、标准化三种写法下用梯度下降拟合线性回归。
 * 损失都是二次的，所以 1c 不用每步扫一遍 2930 行：先算好 H = AᵀA/n、b = Aᵀy/n，梯度就是 Hw − b。 */
(function () {
  "use strict";
  var R = String.raw;

  /* ---------- 数值 ---------- */
  /** 二维山谷：陡方向曲率 1，平方向 1/κ；起点 (√κ, 1)，两个方向各占初始损失的一半（初始损失 = 1） */
  function valleySteps(eta, k, cap) {
    var a = 1 - eta / k, b = 1 - eta;
    if (Math.abs(a) >= 1 || Math.abs(b) >= 1) return Infinity;
    var A = 0.5, B = 0.5, t = 0, a2 = a * a, b2 = b * b, lim = cap || 1e6;
    while (A + B > 0.01 && t < lim) { A *= a2; B *= b2; t++; }
    return t >= lim ? Infinity : t;
  }
  var bestCache = {};
  function valleyBest(k) {
    if (bestCache[k]) return bestCache[k];
    var best = { n: Infinity, eta: 0 };
    for (var i = 0; i <= 4000; i++) { var eta = Math.pow(10, -2 + 2.31 * i / 4000); var n = valleySteps(eta, k); if (n < best.n) best = { n: n, eta: eta }; }
    return (bestCache[k] = best);
  }
  /** 对称矩阵的特征值（Jacobi 旋转；这里最多 4×4） */
  function eigSym(M) {
    var n = M.length, a = M.map(function (r) { return r.slice(); }), it, p, q;
    for (it = 0; it < 100; it++) {
      var off = 0; for (p = 0; p < n; p++) for (q = p + 1; q < n; q++) off += a[p][q] * a[p][q];
      if (off < 1e-30) break;
      for (p = 0; p < n; p++) for (q = p + 1; q < n; q++) {
        if (Math.abs(a[p][q]) < 1e-300) continue;
        var th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (var k = 0; k < n; k++) { var akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
        for (k = 0; k < n; k++) { var apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
      }
    }
    var ev = []; for (p = 0; p < n; p++) ev.push(a[p][p]); return ev.sort(function (x, y) { return x - y; });
  }
  /** 解 Hw = b（4×4，高斯消元，选主元） */
  function solve(H, b) {
    var n = b.length, A = H.map(function (r, i) { return r.concat([b[i]]); }), i, j, k;
    for (i = 0; i < n; i++) {
      var piv = i; for (j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[piv][i])) piv = j;
      var tmp = A[i]; A[i] = A[piv]; A[piv] = tmp;
      for (j = i + 1; j < n; j++) { var f = A[j][i] / A[i][i]; for (k = i; k <= n; k++) A[j][k] -= f * A[i][k]; }
    }
    var x = new Array(n); for (i = n - 1; i >= 0; i--) { var s = A[i][n]; for (j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
    return x;
  }
  /** 房价数据的三种写法：H、b、c（损失 = ½wᵀHw − bᵀw + c/2）、最优解、特征值 */
  var MODES = [["raw", "原始单位"], ["center", "只减均值"], ["std", "标准化"]];
  var homes = null;
  function houses() {
    if (homes) return homes;
    var d = QLCASE_AMES.decode(), n = d.n, cols = [d.area, d.yearBuilt, d.qual], y = new Float64Array(n), i, j;
    for (i = 0; i < n; i++) y[i] = d.price[i] / 1000;
    var mean = [0, 0, 0], sd = [0, 0, 0], ym = 0;
    for (j = 0; j < 3; j++) { for (i = 0; i < n; i++) mean[j] += cols[j][i]; mean[j] /= n; for (i = 0; i < n; i++) sd[j] += Math.pow(cols[j][i] - mean[j], 2); sd[j] = Math.sqrt(sd[j] / n); }
    for (i = 0; i < n; i++) ym += y[i]; ym /= n;
    var out = { n: n, mean: mean, sd: sd, ymean: ym, modes: {} };
    MODES.forEach(function (m) {
      var H = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b = [0, 0, 0, 0], c = 0, row = [1, 0, 0, 0];
      for (i = 0; i < n; i++) {
        for (j = 0; j < 3; j++) { var v = cols[j][i]; if (m[0] !== "raw") v -= mean[j]; if (m[0] === "std") v /= sd[j]; row[j + 1] = v; }
        for (var p = 0; p < 4; p++) { b[p] += row[p] * y[i]; for (var q = 0; q < 4; q++) H[p][q] += row[p] * row[q]; }
        c += y[i] * y[i];
      }
      for (var p2 = 0; p2 < 4; p2++) { b[p2] /= n; for (var q2 = 0; q2 < 4; q2++) H[p2][q2] /= n; }
      c /= n;
      var wopt = solve(H, b), ev = eigSym(H);
      var L = function (w) { var s = 0; for (var p = 0; p < 4; p++) { var hw = 0; for (var q = 0; q < 4; q++) hw += H[p][q] * w[q]; s += w[p] * hw - 2 * b[p] * w[p]; } return 0.5 * (s + c); };
      out.modes[m[0]] = { H: H, b: b, c: c, wopt: wopt, ev: ev, L: L, Lopt: L(wopt), L0: L([0, 0, 0, 0]), varY: c - ym * ym };
    });
    return (homes = out);
  }
  /** 从全零出发跑 T 步梯度下降，返回每步"多出来的损失"占初始的比例 */
  function houseRun(mode, eta, T) {
    var M = houses().modes[mode], w = [0, 0, 0, 0], ex = [1], den = M.L0 - M.Lopt, blown = false;
    for (var t = 1; t <= T; t++) {
      var g = [0, 0, 0, 0];
      for (var p = 0; p < 4; p++) { var s = -M.b[p]; for (var q = 0; q < 4; q++) s += M.H[p][q] * w[q]; g[p] = s; }
      for (p = 0; p < 4; p++) w[p] -= eta * g[p];
      var r = (M.L(w) - M.Lopt) / den;
      if (!(r === r) || r > 1e30) { blown = true; ex.push(1e30); break; }
      ex.push(Math.max(r, 0));
    }
    var last = ex[ex.length - 1], r2 = blown ? NaN : 1 - 2 * (M.L(w)) / M.varY;
    return { ex: ex, last: last, blown: blown || last > 1, r2: r2, r2opt: 1 - 2 * M.Lopt / M.varY, b0: w[0] };
  }

  /* ---------- 画图 ---------- */
  function lossSpec(xs, ys, xlabel, ylabel, ydom, target) {
    var layers = [{ kind: "line", x: xs, y: ys, color: "s1", width: 2 }];
    if (target != null) layers.unshift({ kind: "hline", y: target, color: "muted", width: 1 });
    return { x: { label: xlabel, domain: [0, xs[xs.length - 1]] }, panels: [{ y: { label: ylabel, scale: "log", domain: ydom }, layers: layers }] };
  }
  function clampArr(arr, lo, hi) { return arr.map(function (v) { return Math.min(hi, Math.max(lo, v === v ? v : hi)); }); }

  /* ---------- 实验 1a：一维，曲率藏起来 ---------- */
  var LAMS = [0.5, 0.8, 1.25, 1.6, 2.5], W0 = 2;
  function exp1a(el, ctx) {
    var U = ctx.U, h = U.h, st = ctx.st;
    if (!(LAMS.indexOf(st.lam) >= 0)) { st.lam = LAMS[Math.floor(Math.random() * LAMS.length)]; ctx.save(); }
    st.seen = st.seen || {};
    var lam = st.lam, eta = st.eta1 || 0.3, ws = [W0];
    var cv = h("canvas", { class: "tr-cv", role: "img", "aria-label": "抛物线和小球走过的位置" });
    var cvBox = h("div", { class: "tr-cvbox" }, cv), msg = h("div", { class: "tr-cvmsg", hidden: true });
    cvBox.appendChild(msg);
    var logTbl = h("table", { class: "tr-log" });
    var checks = h("ul", { class: "tr-checks" });
    var guessIn = h("input", { type: "text", inputmode: "decimal", id: "lamGuess", placeholder: "比如 1.3", value: st.lamGuess || "", "aria-label": "你估计的曲率" });
    var guessOut = h("div", { class: "tr-guess-out", role: "status" });
    var slider = U.logSlider("eta1", "学习率 η", 0.05, 5, eta, function (v) { eta = v; st.eta1 = v; ctx.save(); reset(); });
    function reset() { ws = [W0]; draw(); }
    function stepN(k) {
      for (var i = 0; i < k; i++) { var w = ws[ws.length - 1]; if (Math.abs(w) > 1e6) break; ws.push(w - eta * lam * w); }
      var r = ws.length > 1 ? ws[ws.length - 1] / ws[ws.length - 2] : null;
      if (r != null && r === r) {
        if (Math.abs(r) < 0.05) st.seen.one = 1;
        if (r < -0.05 && r > -1) st.seen.zig = 1;
        if (r < -1) st.seen.div = 1;
        if (r > 0.05 && r < 1) st.seen.slow = 1;
        ctx.save();
      }
      draw();
    }
    function draw() {
      var C = U.colors(el), f = U.canvasFit(cv, 210), g = f.g, W = f.w, H = f.h;
      g.clearRect(0, 0, W, H);
      var big = Math.max.apply(null, ws.map(function (w) { return Math.abs(w); }));
      var X = Math.min(12, Math.max(3, big * 1.1)), Ymax = 0.5 * lam * X * X;
      var px = function (w) { return W / 2 + (w / X) * (W / 2 - 14); }, py = function (y) { return H - 14 - (y / Ymax) * (H - 30); };
      g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(8, py(0)); g.lineTo(W - 8, py(0)); g.stroke();
      g.strokeStyle = C.axis; g.lineWidth = 2; g.beginPath();
      for (var i = 0; i <= 120; i++) { var w = -X + 2 * X * i / 120, x = px(w), y = py(0.5 * lam * w * w); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
      g.stroke();
      var off = false;
      g.setLineDash([4, 3]); g.strokeStyle = C.s1; g.lineWidth = 1.2; g.beginPath();
      ws.forEach(function (w, k) { var x = px(Math.max(-X, Math.min(X, w))), y = py(Math.min(Ymax, 0.5 * lam * w * w)); if (Math.abs(w) > X) off = true; if (k) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke(); g.setLineDash([]);
      ws.forEach(function (w, k) {
        if (Math.abs(w) > X) return;
        var last = k === ws.length - 1;
        g.fillStyle = last ? C.s1 : C.surface || C.s1; g.strokeStyle = C.s1; g.lineWidth = 1.5;
        g.beginPath(); g.arc(px(w), py(0.5 * lam * w * w), last ? 6 : 3.5, 0, Math.PI * 2); if (last) g.fill(); else g.stroke();
      });
      g.fillStyle = C.muted; g.font = "11px " + C.font; g.textAlign = "center"; g.fillText("谷底 w = 0", px(0), H - 2);
      msg.hidden = !off; msg.textContent = off ? "小球已经飞出画面：|w| = " + U.F.g(Math.abs(ws[ws.length - 1])) : "";
      renderLog(); renderChecks();
    }
    function renderLog() {
      U.clear(logTbl);
      logTbl.appendChild(h("tr", null, h("th", { text: "第几步" }), h("th", { text: "w" }), h("th", { text: "损失（起点 = 1）" }), h("th", { text: "这一步 w 乘了" })));
      var start = Math.max(1, ws.length - 7);
      if (ws.length === 1) logTbl.appendChild(h("tr", null, h("td", { text: "0" }), h("td", { text: U.F.n(W0, 3) }), h("td", { text: "1" }), h("td", { text: "—" })));
      for (var t = start; t < ws.length; t++) {
        var r = ws[t] / ws[t - 1];
        logTbl.appendChild(h("tr", null, h("td", { text: String(t) }), h("td", { text: U.F.g(ws[t], 4) }), h("td", { text: U.F.g(Math.pow(ws[t] / W0, 2)) }), h("td", { class: Math.abs(r) > 1 ? "bad" : "", text: "×" + U.F.g(r, 3) })));
      }
    }
    function renderChecks() {
      U.clear(checks);
      [["one", "一步就停在谷底附近（|w| 缩到原来的 5% 以内）"], ["zig", "来回跳，但越跳越近"], ["div", "越跳越远"], ["slow", "不跳，但每步只挪一点"]].forEach(function (c) {
        checks.appendChild(h("li", { class: st.seen[c[0]] ? "ok" : "" }, h("span", { class: "tr-box", "aria-hidden": "true", text: st.seen[c[0]] ? "✓" : "" }), c[1], st.seen[c[0]] ? h("span", { class: "sr-only", text: "（已经看到）" }) : null));
      });
    }
    function check() {
      var v = parseFloat(String(guessIn.value).replace("−", "-"));
      U.clear(guessOut);
      if (!(v > 0)) { guessOut.appendChild(h("span", { class: "tr-err", text: "填一个正数。" })); return; }
      st.lamGuess = guessIn.value; st.lamChecked = 1; ctx.save();
      var err = Math.abs(v - lam) / lam;
      guessOut.appendChild(h("span", { class: err <= 0.15 ? "good" : "", text: (err <= 0.15 ? "很接近：" : "差了一些：") + "曲率其实是 λ = " + lam + "，你估计的差 " + Math.round(err * 100) + "%。" }));
      guessOut.appendChild(h("span", { class: "note", text: err <= 0.15 ? " 你是怎么推出来的？锁定预测以后，讲解会写出那条规律。" : " 回头看看“这一步 w 乘了”那一列：它和 η 是什么关系？" }));
    }
    el.appendChild(slider);
    el.appendChild(h("div", { class: "tr-btns" },
      h("button", { class: "btn", type: "button", id: "btnStep1", text: "走一步", onclick: function () { stepN(1); } }),
      h("button", { class: "btn", type: "button", id: "btnStep10", text: "走 10 步", onclick: function () { stepN(10); } }),
      h("button", { class: "btn", type: "button", id: "btnReset1", text: "回到起点", onclick: reset })));
    el.appendChild(h("div", { class: "tr-two" }, cvBox, h("div", { class: "tr-logbox" }, logTbl)));
    el.appendChild(h("div", { class: "tr-sub" }, h("div", { class: "tr-subh", text: "你已经见过的走法" }), checks));
    el.appendChild(h("div", { class: "tr-sub" }, h("div", { class: "tr-subh" }, "推算曲率 λ"),
      h("div", { class: "tr-guess" }, h("label", { for: "lamGuess", text: "我估计 λ ≈" }), guessIn, h("button", { class: "btn", type: "button", id: "btnGuess", text: "对答案", onclick: check })), guessOut));
    if (st.lamChecked) check();
    draw();
    window.addEventListener("resize", function () { if (document.body.contains(cv)) draw(); });
  }

  /* ---------- 实验 1b：二维的狭长山谷 ---------- */
  var KS = [10, 100, 1000];
  function exp1b(el, ctx) {
    var U = ctx.U, h = U.h, st = ctx.st;
    st.best = st.best || {};
    var k = KS.indexOf(st.k) >= 0 ? st.k : 100, eta = st.eta2 || 0.5;
    var t = U.tiles([["陡方向每步乘以", ""], ["平方向每步乘以", ""], ["降到 1% 要", ""], ["这个 κ 你的最好成绩", ""]]);
    var cv = h("canvas", { class: "tr-cv", role: "img", "aria-label": "山谷的等高线和梯度下降前 60 步的路径" });
    var chBox = h("div", { class: "tr-chart" }), ch = U.chart(chBox, 200);
    var status = h("div", { class: "tr-status", role: "status" });
    el.appendChild(U.chips("条件数 κ", KS.map(function (x) { return [x, String(x)]; }), k, function (v) { k = v; st.k = v; ctx.save(); update(); }));
    el.appendChild(U.logSlider("eta2", "学习率 η", 0.01, 3, eta, function (v) { eta = v; st.eta2 = v; ctx.save(); update(); }));
    el.appendChild(t); el.appendChild(status);
    var cap = h("div", { class: "tr-cap" });
    el.appendChild(cap);
    el.appendChild(h("div", { class: "tr-cvbox" }, cv));
    el.appendChild(h("div", { class: "tr-cap", text: "损失随步数（对数坐标）。灰线是初始损失的 1%。" }));
    el.appendChild(chBox);
    function update() {
      var a = 1 - eta / k, b = 1 - eta, n = valleySteps(eta, k);
      t.set(0, "×" + U.F.n(b, 3), Math.abs(b) >= 1 ? "bad" : ""); t.set(1, "×" + U.F.n(a, 4));
      t.set(2, n === Infinity ? "到不了" : U.F.i(n) + " 步", n === Infinity ? "bad" : "");
      if (n < Infinity && (!(st.best[k] > 0) || n < st.best[k])) { st.best[k] = n; ctx.save(); }
      t.set(3, st.best[k] > 0 ? U.F.i(st.best[k]) + " 步" : "—");
      status.textContent = eta > 2.0005 ? "越跳越远：陡的方向每步放大 " + U.F.n(Math.abs(b), 2) + " 倍。" : eta >= 1.9995 ? "临界：陡的方向来回跳，幅度不变。" :
        eta > 1 ? "陡的方向来回跳、幅度在缩小" + (n > 300 ? "；慢在平的方向" : "") + "。" : "两个方向都不跳" + (n > 300 ? "；慢在平的方向（长尾）" : "") + "。";
      status.className = "tr-status" + (n === Infinity ? " bad" : "");
      drawPath(a, b);
      var N = n < Infinity ? Math.min(6000, Math.max(60, Math.ceil(n * 1.3))) : 200, xs = [], ys = [], A = 0.5, B = 0.5;
      for (var i = 0; i <= N; i++) { xs.push(i); ys.push(A + B); A *= a * a; B *= b * b; }
      ch.set(lossSpec(xs, clampArr(ys, 1e-4, 1e2), "步数", "损失", [1e-4, 1e2], 0.01));
    }
    function drawPath(a, b) {
      var C = U.colors(el), f = U.canvasFit(cv, 200), g = f.g, W = f.w, H = f.h, cx = W / 2, cy = H / 2;
      var sx = (W / 2 - 8) / (1.3 * Math.sqrt(k)), sy = (H / 2 - 8) / 1.3;
      cap.textContent = "参数空间：横轴是平的方向，纵轴是陡的方向。为了看清楚，纵轴比横轴放大了约 " + U.F.i(sy / sx) + " 倍：真实的山谷比画出来的窄得多。灰线是等高线，蓝线是前 60 步。";
      g.clearRect(0, 0, W, H);
      g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(0, cy); g.lineTo(W, cy); g.moveTo(cx, 0); g.lineTo(cx, H); g.stroke();
      g.strokeStyle = C.axis;
      [0.02, 0.1, 0.3, 0.6, 1, 1.6].forEach(function (c) { g.beginPath(); g.ellipse(cx, cy, Math.sqrt(2 * c * k) * sx, Math.sqrt(2 * c) * sy, 0, 0, Math.PI * 2); g.stroke(); });
      var x = Math.sqrt(k), y = 1;
      g.strokeStyle = C.s1; g.lineWidth = 1.6; g.lineJoin = "round"; g.beginPath(); g.moveTo(cx + x * sx, cy - y * sy);
      for (var i = 1; i <= 60; i++) { x *= a; y *= b; var X = cx + x * sx, Y = cy - y * sy; g.lineTo(X, Y); if (Math.abs(X - cx) > 3 * W || Math.abs(Y - cy) > 3 * H) break; }
      g.stroke();
      g.fillStyle = C.s1; g.beginPath(); g.arc(cx + Math.sqrt(k) * sx, cy - sy, 4, 0, Math.PI * 2); g.fill();
      g.fillStyle = C.muted; g.font = "11px " + C.font; g.textAlign = "left";
      g.fillText("← 平的方向 →", 6, cy - 6); g.fillText("陡的方向 ↑", cx + 6, 12); g.fillText("起点", Math.min(W - 28, cx + Math.sqrt(k) * sx - 30), Math.max(12, cy - sy - 6));
    }
    update();
    window.addEventListener("resize", function () { if (document.body.contains(cv)) drawPath(1 - eta / k, 1 - eta); });
  }

  /* ---------- 实验 1c：真实的房价数据 ---------- */
  var T3 = 500;
  function exp1c(el, ctx) {
    var U = ctx.U, h = U.h, st = ctx.st, HS = houses();
    st.best3 = st.best3 || {}; st.eta3 = st.eta3 || {};
    var mode = st.mode && HS.modes[st.mode] ? st.mode : "raw", DEF = { raw: 1e-9, center: 1e-8, std: 1e-3 };
    var t = U.tiles([[T3 + " 步后，多出来的损失", "", "占一开始的比例；最好是 0"], ["R²（你的 / 最好的）", ""], ["截距（你的 / 最好的）", "", "千美元"], ["这种写法你的最好成绩", ""]]);
    var status = h("div", { class: "tr-status", role: "status" });
    var chBox = h("div", { class: "tr-chart" }), ch = U.chart(chBox, 230);
    var slider = U.logSlider("eta3", "学习率 η", 1e-9, 3, st.eta3[mode] || DEF[mode], function (v) { st.eta3[mode] = v; ctx.save(); update(); });
    el.appendChild(U.chips("特征的写法", MODES, mode, function (v) { mode = v; st.mode = v; ctx.save(); slider.set(st.eta3[mode] || DEF[mode]); update(); }));
    el.appendChild(slider);
    el.appendChild(h("div", { class: "tr-cap" }, U.md(R`三个特征：地上居住面积（平方英尺，平均约 1500）、建造年份（平均约 1971）、整体质量（1–10 分）；加一个截距。预测成交价（千美元）。“只减均值”是每个特征减去它的平均数；“标准化”是再除以标准差。`, "span")));
    el.appendChild(t); el.appendChild(status);
    el.appendChild(h("div", { class: "tr-cap", text: "多出来的损失随步数（对数坐标，10⁻⁸ 以下画在底线上）：(损失 − 最好的损失) ÷ (一开始的损失 − 最好的损失)。" }));
    el.appendChild(chBox);
    function update() {
      var eta = slider.get(), r = houseRun(mode, eta, T3), M = HS.modes[mode];
      t.set(0, r.blown ? "发散了" : U.F.g(r.last * 100, 3) + "%", r.blown ? "bad" : r.last < 1e-6 ? "good" : "");
      t.set(1, (r.blown ? "—" : U.F.n(r.r2, 3)) + " / " + U.F.n(r.r2opt, 3));
      t.set(2, (r.blown ? "—" : U.F.g(r.b0, 3)) + " / " + U.F.g(M.wopt[0], 3));
      if (!r.blown && (!(st.best3[mode] >= 0) || r.last < st.best3[mode])) { st.best3[mode] = r.last; ctx.save(); }
      t.set(3, st.best3[mode] >= 0 ? U.F.g(st.best3[mode] * 100, 3) + "%" : "—");
      status.textContent = r.blown ? "越跳越远：学习率超过了这种写法允许的上限。" : r.last < 1e-6 ? "到了：和最好的拟合几乎一样。" : (r.ex[1] < r.ex[0] && r.last > 0.01 ? "在降，但 " + T3 + " 步以后还差得远。" : "") + (r.r2 < 0 ? "R² 小于 0：预测比“一律猜平均房价”还差。" : "");
      status.className = "tr-status" + (r.blown ? " bad" : "");
      var xs = [], ys = r.ex.slice(0, T3 + 1); for (var i = 0; i < ys.length; i++) xs.push(i);
      ch.set(lossSpec(xs, clampArr(ys, 1e-8, 1e2), "步数", "多出来的损失（比例）", [1e-8, 1e2], null));
    }
    update();
  }

  /* ---------- 揭晓（锁定以后） ---------- */
  function reveal(el, ctx) {
    var U = ctx.U, h = U.h, st = ctx.st, HS = houses();
    el.appendChild(U.md(R`**1a**：隐藏的曲率是 $\lambda = ${st.lam}$。所以一步到底的学习率是 $1/\lambda \approx ${U.F.g(1 / st.lam, 3)}$，开始越跳越远的分界是 $2/\lambda \approx ${U.F.g(2 / st.lam, 3)}$。`));
    var tb = h("table", { class: "tr-tbl" }, h("tr", null, h("th", { text: "κ" }), h("th", { text: "你的最好成绩" }), h("th", { text: "能做到的最好" }), h("th", { text: "那时的 η" })));
    KS.forEach(function (k) { var b = valleyBest(k); tb.appendChild(h("tr", null, h("td", { text: String(k) }), h("td", { text: st.best && st.best[k] > 0 ? U.F.i(st.best[k]) + " 步" : "没试" }), h("td", { text: U.F.i(b.n) + " 步" }), h("td", { text: U.F.n(b.eta, 3) }))); });
    el.appendChild(h("div", { class: "tr-sub" }, h("div", { class: "tr-subh", text: "1b：最少步数" }), h("div", { class: "tr-tblwrap" }, tb)));
    var tb2 = h("table", { class: "tr-tbl" }, h("tr", null, h("th", { text: "写法" }), h("th", { text: "最大曲率 λmax" }), h("th", { text: "最小曲率 λmin" }), h("th", { text: "κ" }), h("th", { text: "η 的上限 2/λmax" }), h("th", { text: "你的最好成绩" })));
    MODES.forEach(function (m) { var M = HS.modes[m[0]], ev = M.ev; tb2.appendChild(h("tr", null, h("td", { text: m[1] }), h("td", { text: U.F.g(ev[3]) }), h("td", { text: U.F.g(ev[0]) }), h("td", { text: U.F.g(ev[3] / ev[0], 2) }), h("td", { text: U.F.g(2 / ev[3]) }), h("td", { text: st.best3 && st.best3[m[0]] >= 0 ? U.F.g(st.best3[m[0]] * 100, 3) + "%" : "没试" }))); });
    el.appendChild(h("div", { class: "tr-sub" }, h("div", { class: "tr-subh", text: "1c：房价数据的 Hessian（4 个特征值，含截距）" }), h("div", { class: "tr-tblwrap" }, tb2)));
  }

  /* ---------- 这一步 ---------- */
  QLTRAIN_STEPS.push({
    n: 1, title: "学习率", sub: "一步该走多远",
    intro: R`梯度下降每一步做同一件事：$w \leftarrow w - \eta\,\nabla f(w)$。$\eta$ 是学习率，决定沿着下坡方向走多远。这一步只有这一个旋钮，没有任何噪声，适合先把它的脾气摸清楚。三个实验从一维走到真实数据。`,
    exps: [
      { id: "1a", label: "1a", title: "一维：曲率藏起来了", render: exp1a,
        data: { real: false, text: "一条抛物线，曲率在你第一次打开这一步时随机抽取" },
        task: R`抛物线是 $f(w)=\tfrac12\lambda w^2$，曲率 $\lambda$ 藏起来了。小球从 $w=2$ 出发，每一步按 $w \leftarrow w-\eta f'(w)$ 走。
**任务**：先找到让小球一步就停在谷底的学习率，再分别找到“来回跳但越跳越近”和“越跳越远”的学习率，最后推算出 $\lambda$。` },
      { id: "1b", label: "1b", title: "二维：狭长的山谷", render: exp1b,
        data: { real: false, text: "一个二次函数，两个方向的曲率由 κ 决定" },
        task: R`两个方向，一个陡一个平：$f(w)=\tfrac12\big(w_{\text{陡}}^2 + w_{\text{平}}^2/\kappa\big)$。$\kappa$ 叫条件数，是陡的方向和平的方向曲率之比。
**任务**：先在 $\kappa=10$ 找到步数最少的学习率（降到初始损失的 1%），再换成 100 和 1000：最好的学习率变了吗？步数变成了多少？三个 $\kappa$ 的最好成绩会自动记下。` },
      { id: "1c", label: "1c", title: "真实数据：房价的线性回归", render: exp1c,
        data: { real: true, text: "美国艾奥瓦州埃姆斯市 2006–2010 年的 2930 笔住宅成交（Ames Housing，De Cock 2011）", url: "https://doi.org/10.1080/10691898.2011.11889627" },
        task: R`用梯度下降拟合线性回归，从全零出发，跑 500 步。
**任务**：三种写法各自从很小的学习率开始往上推，推到再大就发散为止，看 500 步以后离最好的拟合最少还差多少。最好成绩会自动记下。` }
    ],
    preds: [
      { id: "p1", kind: "choice", q: R`一个方向的曲率是 $\lambda$。学习率 $\eta$ 超过多少，这个方向一定越跳越远？`,
        options: [R`$1/\lambda$`, R`$2/\lambda$`, R`$\lambda/2$`, R`和 $\lambda$ 无关，要看起点离谷底多远`], answer: "B",
        why: R`每一步 $w$ 乘以 $1-\eta\lambda$。$\eta>2/\lambda$ 时这个数小于 $-1$，绝对值每步变大。$\eta=1/\lambda$ 时它等于 0，一步到底，就是你在 1a 里找的那个学习率。起点只决定从多远开始，不决定变大还是变小。` },
      { id: "p2", kind: "number", q: R`山谷的 $\kappa$ 从 100 变成 1000，学习率取最好的值，降到 1% 要的步数大约变成原来的几倍？`, unit: "倍",
        answer: 10, answerText: "约 10 倍", accept: function (x) { return x >= 7 && x <= 14; },
        why: R`学习率的上限由陡的方向决定：$\eta<2$，和 $\kappa$ 无关。平的方向每步只缩小到 $1-\eta/\kappa$，这个数离 1 很近，要走的步数和 $\kappa$ 成正比。下面“揭晓”里有三个 $\kappa$ 下能做到的最好成绩。` },
      { id: "p3", kind: "choice", q: R`房价数据用原始单位训练，学习率只能取得极小（大约 $10^{-7}$），主要是因为：`,
        options: ["数据有 2930 行，太多了", "面积、年份的数值上千，沿这些方向损失特别陡", "线性模型本来就不适合房价", "起点（全零）离答案太远"], answer: "B",
        why: R`Hessian 是 $X^\top X/n$。面积、年份的平方在 $10^6$ 量级，最陡方向的曲率约 $6\times10^6$，所以 $\eta$ 不能超过 $2/(6\times10^6)\approx3\times10^{-7}$。而有的方向曲率还不到 $10^{-3}$，这么小的步子在那些方向上几乎挪不动。行数只影响每一步算得快慢，不影响学习率能取多大。` },
      { id: "p4", kind: "choice", q: R`“只减均值”不除以标准差，500 步以后反而比原始单位差得多。最可能的原因是：`,
        options: ["减掉均值丢了一部分信息，模型能拟合得没那么好了", "截距要从 0 走到平均房价，可学习率被面积方向压得很小，截距每步只挪一点点", "减掉均值以后，几个特征之间的相关性变强了，方向更难分开", "减掉均值以后面积的数值变小了，要多走很多步才能走到"], answer: "B",
        why: R`减均值以后截距和三个特征正交，截距方向的曲率正好是 1；面积的方差约 $2.6\times10^5$，决定了 $\eta$ 的上限约 $8\times10^{-6}$。截距每步只能走 $\eta\times1$ 那么一点，要从 0 走到平均房价（约 181 千美元）得几百万步。原始单位下，“年份”这一列约等于 1971 乘以截距那一列，所以“把预测整体抬高”可以由年份的系数来做，而那正好是最陡的方向，几步就到，剩下大约 4% 卡在平的方向。两种写法的 $\kappa$ 都很大，差别在于一开始的误差落在哪些方向上。减均值不丢信息（最好的拟合一模一样），也不改变特征之间的相关性和各自的方差。` },
      { id: "p5", kind: "text", q: "用你自己的话说：调学习率的时候，先看什么，再看什么？", placeholder: "写一两句，不计对错" }
    ],
    reveal: reveal,
    explain: R`**一维。** $f(w)=\tfrac12\lambda w^2$，梯度下降 $w_{t+1}=w_t-\eta\lambda w_t=(1-\eta\lambda)\,w_t$，所以
$$w_t=(1-\eta\lambda)^t w_0,\qquad f(w_t)=(1-\eta\lambda)^{2t} f(w_0).$$
收敛当且仅当 $|1-\eta\lambda|<1$，即 $0<\eta<2/\lambda$：$\eta<1/\lambda$ 时单调地往谷底挪；$1/\lambda<\eta<2/\lambda$ 时每步越过谷底跳到对面，但幅度在缩小；$\eta>2/\lambda$ 时越跳越远。你在 1a 里看到的“这一步 w 乘了”那一列，就是 $1-\eta\lambda$。

**多维。** $f(w)=\tfrac12 w^\top H w$，$H$ 正定，特征值 $\lambda_{\max}\ge\cdots\ge\lambda_{\min}>0$。换到特征向量的坐标里，各个方向互不干扰，第 $i$ 个分量每步乘以 $1-\eta\lambda_i$。于是：
- 稳定要求 $\eta<2/\lambda_{\max}$：学习率的上限由**最陡**的方向决定；
- 最平的方向每步乘以 $1-\eta\lambda_{\min}$，这个数不小于 $1-2/\kappa$（$\kappa=\lambda_{\max}/\lambda_{\min}$）：所需步数和 $\kappa$ 成正比，进度由**最平**的方向决定。

学习率取 $\eta^*=2/(\lambda_{\max}+\lambda_{\min})$ 时，最陡和最平两个方向缩得一样快，每步乘以 $(\kappa-1)/(\kappa+1)$：这是长期看最快的学习率。降到某个固定目标的最少步数还和起点有关，所以 1b 里 $\kappa=10$ 时步数最少的 $\eta$ 比 $\eta^*\approx1.82$ 小一些，差一两步；$\kappa$ 越大，两者越接近。

**回到房价。** 线性回归 $L(w)=\frac{1}{2n}\lVert Aw-y\rVert^2$ 的 Hessian 就是 $A^\top A/n$。原始单位下，面积和年份的平方在 $10^6$ 量级，而截距和“年份”几乎是同一个方向（年份都在 1971 附近），$\kappa$ 大到 $10^{10}$ 以上。标准化以后各个特征的方差都是 1，$\kappa$ 只剩个位数，几十步就到。

**为什么大网络也一样。** 在极小点 $w^*$ 附近，任何光滑的损失都近似 $L(w^*)+\tfrac12(w-w^*)^\top H(w-w^*)$，$H$ 是那里的 Hessian。所以“爆、锯齿、长尾”这三种曲线在大网络里照样出现，原因也一样。`,
    card: R`| 症状 | 原因 | 怎么办 |
|---|---|---|
| 损失指数上升，或者变成 NaN | $\eta>2/\lambda_{\max}$ | 学习率除以 3 到 10 |
| 在降，但一上一下呈锯齿 | $\eta$ 接近 $2/\lambda_{\max}$，在陡的方向来回跳 | 通常可以不管；太乱就稍降学习率 |
| 先快后慢，拖一条长尾巴 | 平的方向太平（$\kappa$ 大） | 加大学习率没用，陡的方向会先炸；要减小 $\kappa$：把特征标准化，以后用 Adam（第 5 步） |

**第一条：先把输入标准化。** 它不改变模型能表示什么，只改变损失曲面的形状。`,
    record: function (ctx) {
      var st = ctx.st, F = ctx.U.F, out = [];
      var seen = st.seen || {};
      out.push("1a：隐藏的曲率 λ = " + (ctx.locked() || st.lamChecked ? st.lam : "（还没揭晓）") + "；我估计 " + (st.lamGuess || "（没填）") + "；见过的走法：" + ["one:一步到底", "zig:来回跳越来越近", "div:越跳越远", "slow:不跳但很慢"].filter(function (x) { return seen[x.split(":")[0]]; }).map(function (x) { return x.split(":")[1]; }).join("、") || "（还没有）");
      out.push("1b：最少步数 " + KS.map(function (k) { return "κ=" + k + " " + (st.best && st.best[k] > 0 ? F.i(st.best[k]) + " 步（最好 " + F.i(valleyBest(k).n) + "）" : "没试"); }).join("；"));
      out.push("1c：500 步后多出来的损失 " + MODES.map(function (m) { return m[1] + " " + (st.best3 && st.best3[m[0]] >= 0 ? F.g(st.best3[m[0]] * 100, 3) + "%" : "没试"); }).join("；"));
      return out;
    },
    aiContext: function (ctx) {
      var st = ctx.st, lines = ["第 1 步：学习率。只有梯度下降和学习率一个旋钮，没有噪声。",
        "实验 1a：一维抛物线 f(w)=½λw²，曲率 λ 藏起来，学习者调 η 看小球怎么走，要推算 λ。",
        "实验 1b：二维山谷，陡方向曲率 1、平方向 1/κ，κ 取 10、100、1000，比降到 1% 的最少步数。",
        "实验 1c：Ames 房价线性回归（面积、建造年份、整体质量 + 截距），原始单位、只减均值、标准化三种写法，梯度下降 500 步。"];
      lines.push("学习者目前的实验记录：" + this.record(ctx).join(" | "));
      return lines.join("\n");
    }
  });
})();
