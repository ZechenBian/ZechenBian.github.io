// Copyright (c) 2026 Zechen Bian. All rights reserved. 版权所有，保留所有权利。
// Not open source. See LICENSE at the repository root. 非开源，详见仓库根目录 LICENSE。
/* 训练调试实验室 · 页面框架。外观和机器学习实验室一样（顶栏、三栏、手机上三个标签），但走法不同：
 * 一条八步的阶梯，一次只开放一步。每一步的节奏固定：先做实验 → 写下预测并锁定 → 锁定后才放出讲解、答案对照和调试卡
 * → "复制我的答案"贴给 Claude，Claude 核对后再加下一步。
 *
 * 每一步是一份数据（src/train/step*.js 往 QLTRAIN_STEPS 里放）：
 *   { n, title, sub, intro（Markdown）, exps: [{ id, title, task（Markdown）, render(el, ctx) }],
 *     preds: [{ id, kind: "choice" | "number" | "text", q, options, answer, accept(v), why }],
 *     explain（Markdown）, card（Markdown）, reveal(el, ctx), record(ctx)（复制答案时附上的实验记录，几行文字）,
 *     aiContext(ctx)（给右栏 AI 的背景） }
 * ctx = { st（这一步存下来的状态）, save(), U（界面积木）, locked() }。 */
var QLTRAIN_STEPS = (typeof QLTRAIN_STEPS !== "undefined" && QLTRAIN_STEPS) || [];
var QLTrain = (function () {
  "use strict";
  var SKEY = "ql.train.v1";
  var LADDER = [
    { n: 1, title: "学习率", what: "梯度下降：一步该走多远", sig: "损失曲线的三种形状：爆、锯齿、长尾" },
    { n: 2, title: "小批量的噪声", what: "梯度变成带噪声的估计", sig: "噪声地板；批大小和学习率怎么一起调" },
    { n: 3, title: "神经网络与初始化", what: "多层网络、随机初始化", sig: "开局检查：初始损失 $\\approx \\ln k$；能不能背下一小批数据" },
    { n: 4, title: "泛化", what: "训练集之外的表现", sig: "训练、验证两条曲线分开看；欠拟合、过拟合、权重衰减" },
    { n: 5, title: "Adam 与学习率表", what: "自适应步长、随时间变的学习率", sig: "预热、衰减、梯度范数、损失尖峰" },
    { n: 6, title: "语言模型", what: "预测下一个 token", sig: "每个 token 的损失和 $\\ln V$ 比；规模带来的不稳定" },
    { n: 7, title: "变分蒙特卡洛", what: "数据由模型自己采样", sig: "目标是带噪声的估计；本征态上能量方差为 0" },
    { n: 8, title: "强化学习", what: "数据随策略改变", sig: "损失值不再有意义：看回报、熵、新旧策略的差别" }
  ];

  /* ---------- 小工具 ---------- */
  function $(id) { return document.getElementById(id); }
  function h(tag, attrs) {
    var el = document.createElement(tag), k;
    attrs = attrs || {};
    for (k in attrs) {
      var v = attrs[k]; if (v == null || v === false) continue;
      if (k === "text") el.textContent = v;
      else if (k === "class") el.className = v;
      else if (k === "style" && typeof v === "object") { for (var s in v) el.style.setProperty(s, v[s]); }
      else if (k.slice(0, 2) === "on" && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, "");
      else el.setAttribute(k, v);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { add(el, x); }); return; }
    el.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
  function md(text, tag) { var el = h(tag || "div"); if (typeof QLMD !== "undefined") QLMD.mount(el, text); else el.textContent = text; return el; }
  var toastT = 0;
  function toast(msg, ms) { var old = document.querySelector(".toast"); if (old) old.remove(); var el = h("div", { class: "toast", role: "status", text: msg }); document.body.appendChild(el); clearTimeout(toastT); toastT = setTimeout(function () { el.remove(); }, ms || 2800); }
  function load() { try { var o = JSON.parse(localStorage.getItem(SKEY) || "{}"); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } }
  var S = load(); if (!S.steps || typeof S.steps !== "object") S.steps = {}; if (S.view == null) S.view = "overview";
  function save() { try { localStorage.setItem(SKEY, JSON.stringify(S)); } catch (e) {} }
  function stepOf(n) { for (var i = 0; i < QLTRAIN_STEPS.length; i++) if (QLTRAIN_STEPS[i].n === n) return QLTRAIN_STEPS[i]; return null; }
  function stState(n) { var k = String(n); if (!S.steps[k] || typeof S.steps[k] !== "object") S.steps[k] = {}; return S.steps[k]; }
  function locked(n) { return !!stState(n).locked; }
  function current() { return S.view === "overview" ? null : stepOf(+S.view); }
  function narrow() { return window.matchMedia("(max-width: 779.9px)").matches; }

  /** 数字：负号用 U+2212；很大很小的用科学计数法（e 换成 ×10 的幂太占地方，这里直接写 1.2e-7） */
  var F = {
    n: function (v, d) { if (!(v === v)) return "—"; if (v === Infinity) return "+∞"; var s = (+v).toFixed(d == null ? 2 : d); if (/^-0(\.0*)?$/.test(s)) s = s.slice(1); return s.replace("-", "−"); },
    g: function (v, p) {
      if (!(v === v)) return "—"; if (v === Infinity) return "∞"; if (v === 0) return "0";
      var a = Math.abs(v); p = p || 3;
      var s = a >= 1e5 || a < 1e-3 ? v.toExponential(p - 1).replace(/\.?0+e/, "e").replace("e+", "e") : (+v.toPrecision(p)).toString();
      return s.replace("-", "−");
    },
    i: function (v) { return Math.round(v).toLocaleString("en-US"); }
  };

  /* ---------- 给每一步用的界面积木 ---------- */
  /** 对数刻度的滑块：lo..hi，滑块存 0..1000 的整数；旁边的 −、+ 每次乘除 1.01，用来贴着边界微调（手机上手指拖不了那么准） */
  function logSlider(id, label, lo, hi, value, onInput, fmt) {
    var L0 = Math.log10(lo), L1 = Math.log10(hi), cur = Math.min(hi, Math.max(lo, value));
    var toS = function (v) { return Math.round(1000 * (Math.log10(v) - L0) / (L1 - L0)); };
    var toV = function (s) { return Math.pow(10, L0 + (L1 - L0) * s / 1000); };
    var out = h("output", { class: "tr-val", for: id });
    var inp = h("input", { type: "range", id: id, min: "0", max: "1000", step: "1", value: String(toS(cur)), "aria-label": label });
    function show() { out.textContent = (fmt || function (v) { return F.g(v, 4); })(cur); }
    inp.addEventListener("input", function () { cur = toV(+inp.value); show(); onInput(cur); });
    function nudge(f) { cur = Math.min(hi, Math.max(lo, cur * f)); inp.value = String(toS(cur)); show(); onInput(cur); }
    show();
    var fine = h("span", { class: "tr-fine" },
      h("button", { class: "btn small", type: "button", id: id + "-dn", "aria-label": label + "调小 1%", title: "调小 1%", text: "−", onclick: function () { nudge(1 / 1.01); } }),
      h("button", { class: "btn small", type: "button", id: id + "-up", "aria-label": label + "调大 1%", title: "调大 1%", text: "+", onclick: function () { nudge(1.01); } }));
    var row = h("div", { class: "tr-ctl" }, h("label", { for: id, text: label }), inp, out, fine);
    row.get = function () { return cur; };
    row.set = function (v) { cur = Math.min(hi, Math.max(lo, v)); inp.value = String(toS(cur)); show(); return cur; };
    return row;
  }
  function chips(label, items, value, onPick) {
    var box = h("div", { class: "tr-chips", role: "group", "aria-label": label });
    items.forEach(function (it) {
      box.appendChild(h("button", { class: "chip", type: "button", "data-v": String(it[0]), "aria-pressed": String(it[0]) === String(value) ? "true" : "false", text: it[1], onclick: function () {
        Array.prototype.forEach.call(box.children, function (b) { b.setAttribute("aria-pressed", b === this ? "true" : "false"); }, this);
        onPick(it[0]);
      } }));
    });
    return h("div", { class: "tr-ctl" }, h("label", { text: label }), box);
  }
  /** 一排读数：[[名字, 值, 备注], …]，返回 set(i, 值, 类名) */
  function tiles(items) {
    var box = h("div", { class: "tr-tiles" }), vs = [];
    items.forEach(function (it) { var v = h("div", { class: "v", text: it[1] || "—" }); vs.push(v); box.appendChild(h("div", { class: "tr-tile" }, h("div", { class: "k", text: it[0] }), v, it[2] ? h("div", { class: "s", text: it[2] }) : null)); });
    box.set = function (i, text, cls) { vs[i].textContent = text; vs[i].className = "v" + (cls ? " " + cls : ""); };
    return box;
  }
  /** 一张 QLChart 图（损失曲线） */
  function chart(host, height) { var c = new QLChart.Chart(host, { height: height || 200 }); return c; }
  /** 画布：按容器宽度和设备像素比设好尺寸，返回 { g, w, h } */
  function canvasFit(cv, hgt) {
    var dpr = Math.min(3, window.devicePixelRatio || 1), w = Math.max(240, cv.parentElement.clientWidth || 300);
    cv.width = Math.round(w * dpr); cv.height = Math.round(hgt * dpr); cv.style.width = w + "px"; cv.style.height = hgt + "px";
    var g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g: g, w: w, h: hgt };
  }
  function colors(el) {
    var cs = getComputedStyle(el || document.documentElement), v = function (n, d) { return (cs.getPropertyValue(n) || "").trim() || d; };
    return { ink: v("--c-ink", "#0e141b"), ink2: v("--c-ink2", "#47515e"), muted: v("--c-muted", "#76808d"), grid: v("--c-grid", "#e3e7ed"), axis: v("--c-axis", "#c1c8d2"),
      s1: v("--c-s1", "#2a78d6"), s2: v("--c-s2", "#eb6834"), s3: v("--c-s3", "#1baf7a"), crit: v("--c-crit", "#d03b3b"), good: v("--c-good", "#0ca30c"), font: v("--font-body", "sans-serif") };
  }
  var U = { h: h, clear: clear, md: md, F: F, logSlider: logSlider, chips: chips, tiles: tiles, chart: chart, canvasFit: canvasFit, colors: colors, toast: toast };

  /* ---------- 左栏：总览和八步 ---------- */
  function renderLeft() {
    var el = clear($("paneCtl"));
    var ov = h("section", { class: "blk" }, h("h2", null, "从这里开始"),
      h("button", { class: "tr-item" + (S.view === "overview" ? " on" : ""), type: "button", "aria-current": S.view === "overview" ? "page" : null, onclick: function () { go("overview"); } },
        h("span", { class: "tr-num", text: "0" }), h("span", { class: "tr-it" }, h("b", { text: "总览" }), h("small", { text: "所有训练方法共用的一套调试逻辑；这一页怎么用" }))));
    el.appendChild(ov);
    var list = h("section", { class: "blk" }, h("h2", null, "八步", h("small", { text: "一步只多一个会出问题的环节" })));
    LADDER.forEach(function (L) {
      var s = stepOf(L.n), open = !!s, done = open && locked(L.n), on = String(S.view) === String(L.n);
      var badge = done ? h("span", { class: "tr-badge done", text: "已锁定答案" }) : open ? h("span", { class: "tr-badge open", text: "进行中" }) : h("span", { class: "tr-badge", text: "未开放" });
      var sig = h("small", { class: "tr-sig" }); if (typeof QLMD !== "undefined") QLMD.mount(sig, "看：" + L.sig); else sig.textContent = "看：" + L.sig;
      list.appendChild(h(open ? "button" : "div", { class: "tr-item" + (on ? " on" : "") + (open ? "" : " off"), type: open ? "button" : null, "aria-current": on ? "page" : null, "data-step": String(L.n),
        onclick: open ? function () { go(L.n); } : null },
        h("span", { class: "tr-num", text: String(L.n) }),
        h("span", { class: "tr-it" }, h("b", null, L.title, " ", badge), h("small", { text: L.what }), sig)));
    });
    list.appendChild(h("p", { class: "note tr-howto", text: "还没开放的步骤：做完上一步、把“复制我的答案”贴给 Claude，Claude 核对以后加上下一步。" }));
    el.appendChild(list);
    var s = current(), top = $("topStep");
    if (top) top.textContent = s ? "第 " + s.n + " 步 · " + s.title + (locked(s.n) ? " · 已锁定答案" : "") : "总览";
  }
  function go(v) {
    S.view = v === "overview" ? "overview" : +v; save();
    renderLeft(); renderMain();
    var p = $("paneRes"); if (p) p.scrollTop = 0;
    if (narrow()) setTab("res");
    if (QLTrain.onView) try { QLTrain.onView(); } catch (e) {}
  }

  /* ---------- 中栏 ---------- */
  /** 页脚的链接和顶栏的“机器学习实验室”按钮指向同一处（在 Claude 里打开时，构建把它换成网站的绝对地址） */
  function footer() { var b = $("btnMl"); return h("footer", { class: "tr-foot" }, "© 2026 Zechen Bian · All rights reserved · ", h("a", { href: b ? b.getAttribute("href") : "../ml/", target: b ? b.getAttribute("target") : null, rel: b ? b.getAttribute("rel") : null, text: "机器学习实验室" })); }
  function renderOverview(el) {
    el.appendChild(h("header", { class: "tr-head" }, h("div", { class: "tr-eyebrow", text: "总览" }), h("h2", { text: "所有训练方法共用一套调试逻辑" })));
    el.appendChild(md([
      "训练都是同一个循环：",
      "",
      "**数据（或采样）→ 模型 → 一个标量目标 → 梯度的估计 → 更新参数**",
      "",
      "调试就是找出这五环里哪一环坏了。每一环都有一个“应该是多少”的参照值：开局的损失该多大、梯度该多大、损失最低不可能低于多少。读数偏离了参照值，问题就在那一环。",
      "",
      "不同的训练方法只在两件事上不同：**哪些环节带噪声，哪些环节会随训练而变**。所以八步按这个排，每一步只多一个会出问题的环节：第 1 步什么噪声都没有，只有学习率；第 2 步梯度开始带噪声；……第 7 步连数据都由模型自己采样；第 8 步数据随策略一起变。"
    ].join("\n"), "div"));
    el.appendChild(h("section", { class: "tr-sec" }, h("h3", { text: "这一页怎么用" }), md([
      "1. **先做实验。** 每个实验有一个小任务，比如“找到一步就到谷底的学习率”。先自己摸，不用急着看答案。",
      "2. **写下预测并锁定。** 实验做完，回答几道预测题，然后锁定。锁定以后就不能再改了：这一步要的是你当时怎么想。",
      "3. **看讲解。** 锁定以后才放出讲解，你的答案和正确答案并排对照，最后有一张调试卡：什么症状、什么原因、怎么办。",
      "4. **把答案交给 Claude。** 点“复制我的答案”，贴到和 Claude 的对话里。Claude 核对、回答你的疑问，再把下一步加到这一页。",
      "",
      "有问题随时问 AI（右上角的按钮）。锁定之前它不会直接告诉你预测题的答案，只会用提问帮你想。"
    ].join("\n"))));
    var s1 = stepOf(1);
    if (s1) el.appendChild(h("div", { class: "tr-actions" }, h("button", { class: "btn primary", type: "button", id: "btnStart", text: locked(1) ? "回到第 1 步" : "开始第 1 步：学习率", onclick: function () { go(1); } })));
  }
  function renderStep(el, s) {
    var st = stState(s.n), ctx = { st: st, save: save, U: U, locked: function () { return locked(s.n); }, step: s };
    el.appendChild(h("header", { class: "tr-head" }, h("div", { class: "tr-eyebrow", text: "第 " + s.n + " 步" }), h("h2", { text: s.title + (s.sub ? "：" + s.sub : "") })));
    if (s.intro) el.appendChild(md(s.intro));
    s.exps.forEach(function (x, i) {
      var sec = h("section", { class: "tr-exp", id: "exp-" + x.id });
      sec.appendChild(h("h3", null, h("span", { class: "tr-tag", text: "实验 " + x.label }), " ", x.title));
      if (x.data) sec.appendChild(h("div", { class: "tr-data" }, h("span", { class: "tr-dtag " + (x.data.real ? "real" : "sim"), text: x.data.real ? "真实数据" : "模拟数据" }), " ", x.data.text, x.data.url ? [" · ", h("a", { href: x.data.url, target: "_blank", rel: "noopener", text: "来源" })] : null));
      if (x.task) sec.appendChild(h("div", { class: "tr-task" }, md(x.task)));
      var body = h("div", { class: "tr-body" }); sec.appendChild(body);
      el.appendChild(sec);
      try { x.render(body, ctx); } catch (e) { console.error(e); body.appendChild(h("div", { class: "warn err", text: "这个实验没能画出来：" + e.message })); }
    });
    el.appendChild(predBlock(s, ctx));
    if (locked(s.n)) el.appendChild(afterLock(s, ctx));
  }
  /* ---------- 预测与锁定 ---------- */
  function predBlock(s, ctx) {
    var st = ctx.st, isLocked = locked(s.n); st.preds = st.preds && typeof st.preds === "object" ? st.preds : {};
    var sec = h("section", { class: "tr-pred", id: "predBlock" }, h("h3", { text: isLocked ? "你的预测（已锁定）" : "写下预测，然后锁定" }));
    if (!isLocked) sec.appendChild(h("p", { class: "tr-lead", text: "实验做完再答。锁定以后不能再改，锁定了才会放出讲解和答案。" }));
    var errs = {};
    s.preds.forEach(function (p, i) {
      var box = h("div", { class: "tr-q", id: "q-" + p.id });
      box.appendChild(h("div", { class: "tr-qn" }, h("b", { text: "预测 " + (i + 1) + (p.kind === "text" ? "（选答）" : "") }), " ", md(p.q, "span")));
      var v = st.preds[p.id];
      if (p.kind === "choice") {
        var g = h("div", { class: "tr-opts", role: "radiogroup", "aria-label": "预测 " + (i + 1) });
        p.options.forEach(function (o, j) {
          var key = String.fromCharCode(65 + j), id = "q-" + p.id + "-" + key;
          var r = h("input", { type: "radio", name: "q-" + p.id, id: id, value: key, checked: v === key, disabled: isLocked });
          r.addEventListener("change", function () { st.preds[p.id] = key; save(); clearErr(p.id); });
          g.appendChild(h("label", { class: "tr-opt" + (isLocked && v === key ? " picked" : ""), for: id }, r, h("span", { class: "k", text: key }), md(o, "span")));
        });
        box.appendChild(g);
      } else if (p.kind === "number") {
        var inp = h("input", { type: "text", inputmode: "decimal", id: "q-" + p.id + "-in", value: v == null ? "" : String(v), disabled: isLocked, placeholder: p.placeholder || "填一个数", "aria-label": "预测 " + (i + 1) });
        inp.addEventListener("input", function () { st.preds[p.id] = inp.value.trim(); save(); clearErr(p.id); });
        box.appendChild(h("div", { class: "tr-num-in" }, inp, p.unit ? h("span", { class: "note", text: p.unit }) : null));
      } else {
        var ta = h("textarea", { id: "q-" + p.id + "-in", rows: "3", disabled: isLocked, placeholder: p.placeholder || "", "aria-label": "预测 " + (i + 1) });
        ta.value = v || "";
        ta.addEventListener("input", function () { st.preds[p.id] = ta.value; save(); });
        box.appendChild(ta);
      }
      var er = h("div", { class: "tr-err", role: "alert" }); errs[p.id] = er; box.appendChild(er);
      sec.appendChild(box);
    });
    function clearErr(id) { if (errs[id]) errs[id].textContent = ""; }
    if (!isLocked) {
      sec.appendChild(h("div", { class: "tr-actions" }, h("button", { class: "btn primary", type: "button", id: "btnLock", text: "锁定预测，看讲解", onclick: function () {
        var bad = 0;
        s.preds.forEach(function (p) {
          var v = st.preds[p.id];
          if (p.kind === "choice" && !v) { errs[p.id].textContent = "先选一个。"; bad++; }
          if (p.kind === "number") { var x = parseNum(v); if (!(x === x)) { errs[p.id].textContent = v ? "要填一个数，比如 3 或 0.5。" : "先填一个数。"; bad++; } }
        });
        if (bad) { var first = sec.querySelector(".tr-err:not(:empty)"); if (first) first.parentElement.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
        st.locked = true; st.lockedAt = new Date().toISOString(); save();
        renderLeft(); renderMain();
        var a = $("afterLock"); if (a) a.scrollIntoView({ block: "start", behavior: "smooth" });
        if (QLTrain.onView) try { QLTrain.onView(); } catch (e) {}
      } })));
    }
    return sec;
  }
  function parseNum(v) { if (v == null) return NaN; var s = String(v).trim().replace(/[×x]\s*$/i, "").replace(/倍$/, "").replace(/,/g, "").replace("−", "-"); return s === "" ? NaN : +s; }
  function grade(p, v) {
    if (p.kind === "text") return null;
    if (p.kind === "number") { var x = parseNum(v); return p.accept ? !!p.accept(x) : x === p.answer; }
    return v === p.answer;
  }
  function afterLock(s, ctx) {
    var st = ctx.st, box = h("section", { class: "tr-after", id: "afterLock" });
    box.appendChild(h("h3", { text: "答案对照" }));
    var tbl = h("div", { class: "tr-ans" }), right = 0, graded = 0;
    s.preds.forEach(function (p, i) {
      var v = st.preds[p.id], g = grade(p, v);
      if (g !== null) { graded++; if (g) right++; }
      var yours = p.kind === "choice" ? (v ? v + "　" : "") : p.kind === "number" ? (v || "—") : (v && v.trim() ? v : "（没写）");
      var row = h("div", { class: "tr-arow" + (g === true ? " ok" : g === false ? " no" : "") });
      row.appendChild(h("div", { class: "tr-aq" }, h("b", { text: "预测 " + (i + 1) }), g === true ? h("span", { class: "tr-mark ok", text: "对" }) : g === false ? h("span", { class: "tr-mark no", text: "不对" }) : null));
      var yv = h("div", { class: "tr-ay" }, h("span", { class: "note", text: "你的：" }));
      if (p.kind === "choice" && v) { var oi = v.charCodeAt(0) - 65; yv.appendChild(h("span", { text: v + " " })); yv.appendChild(md(p.options[oi] || "", "span")); }
      else yv.appendChild(h("span", { text: yours }));
      row.appendChild(yv);
      if (p.kind !== "text") {
        var cv = h("div", { class: "tr-ac" }, h("span", { class: "note", text: "答案：" }));
        if (p.kind === "choice") { var ai = p.answer.charCodeAt(0) - 65; cv.appendChild(h("span", { text: p.answer + " " })); cv.appendChild(md(p.options[ai], "span")); }
        else cv.appendChild(md(p.answerText || String(p.answer), "span"));
        row.appendChild(cv);
      }
      if (p.why) row.appendChild(h("div", { class: "tr-why" }, md(p.why)));
      tbl.appendChild(row);
    });
    box.appendChild(h("p", { class: "tr-lead", text: graded ? "对了 " + right + " / " + graded + " 题。错的那几题，先看下面的讲解，再回去拖一下对应的实验。" : "" }));
    box.appendChild(tbl);
    if (s.reveal) { var rv = h("div", { class: "tr-reveal" }); box.appendChild(h("h3", { text: "揭晓" })); box.appendChild(rv); try { s.reveal(rv, ctx); } catch (e) { console.error(e); } }
    if (s.explain) { box.appendChild(h("h3", { text: "讲解" })); box.appendChild(md(s.explain)); }
    if (s.card) { box.appendChild(h("div", { class: "tr-card" }, h("div", { class: "tr-card-h", text: "调试卡 · 第 " + s.n + " 步" }), md(s.card))); }
    var copyBox = h("div", { class: "tr-copy" });
    box.appendChild(h("h3", { text: "交给 Claude" }));
    box.appendChild(h("p", { class: "tr-lead", text: "点下面的按钮，把你的答案和实验记录贴到和 Claude 的对话里。Claude 核对、回答你的疑问，再把第 " + (s.n + 1) + " 步加到这一页。" }));
    box.appendChild(h("div", { class: "tr-actions" }, h("button", { class: "btn primary", type: "button", id: "btnCopy", text: "复制我的答案", onclick: function () { copyAnswers(s, ctx, copyBox); } })));
    box.appendChild(copyBox);
    return box;
  }
  function answersText(s, ctx) {
    var st = ctx.st, out = ["【训练调试实验室 · 第 " + s.n + " 步 · " + s.title + "】"];
    if (s.record) { out.push("", "实验记录："); s.record(ctx).forEach(function (l) { out.push("- " + l); }); }
    out.push("", "预测（锁定于 " + localTime(st.lockedAt) + "）：");
    s.preds.forEach(function (p, i) {
      var v = st.preds[p.id], g = grade(p, v);
      var yours = p.kind === "choice" ? (v ? v + "（" + plain(p.options[v.charCodeAt(0) - 65] || "") + "）" : "—") : (v || "—");
      out.push((i + 1) + ". " + plain(p.q));
      out.push("   我的：" + yours + (g === true ? "　✓" : g === false ? "　✗（答案 " + (p.kind === "choice" ? p.answer : plain(p.answerText || String(p.answer))) + "）" : ""));
    });
    out.push("", "我还想问：");
    return out.join("\n");
  }
  function localTime(iso) { var d = iso ? new Date(iso) : null; if (!d || !(d.getTime() === d.getTime())) return "—"; var p = function (x) { return (x < 10 ? "0" : "") + x; }; return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()); }
  function plain(s) { return String(s).replace(/\$([^$]+)\$/g, "$1").replace(/\*\*/g, ""); }
  function copyAnswers(s, ctx, box) {
    var text = answersText(s, ctx);
    clear(box);
    var ta = h("textarea", { class: "tr-copytext", rows: "10", readonly: true, "aria-label": "我的答案" }); ta.value = text;
    function fallback() { box.appendChild(h("p", { class: "note", text: "这里不允许直接写剪贴板：文字已经选好，按 ⌘C（Windows 上 Ctrl+C）复制。" })); box.appendChild(ta); ta.focus(); ta.select(); }
    try {
      navigator.clipboard.writeText(text).then(function () { toast("已复制：贴到和 Claude 的对话里"); box.appendChild(ta); }, fallback);
    } catch (e) { fallback(); }
  }

  function renderMain() {
    var el = clear($("paneRes")), s = current();
    var wrap = h("article", { class: "tr-page" }); el.appendChild(wrap);
    if (!s) renderOverview(wrap); else renderStep(wrap, s);
    wrap.appendChild(footer());
  }

  /* ---------- 标签与 AI 面板的开合 ---------- */
  function setTab(t) {
    $("app").dataset.tab = t;
    Array.prototype.forEach.call($("tabs").children, function (b) { b.setAttribute("aria-selected", b.dataset.tab === t ? "true" : "false"); });
    setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 30);
  }
  function openAI(on) {
    var app = $("app"), open = on == null ? !app.classList.contains("ai-open") : on;
    app.classList.toggle("ai-open", open); var b = $("btnAI"); if (b) b.setAttribute("aria-pressed", open ? "true" : "false");
    if (open && narrow()) setTab("ai");
    setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 30);
  }
  function boot() {
    if (S.view !== "overview" && !stepOf(+S.view)) S.view = "overview";
    Array.prototype.forEach.call($("tabs").children, function (b) { b.addEventListener("click", function () { setTab(b.dataset.tab); if (b.dataset.tab === "ai") openAI(true); }); });
    $("btnAI").addEventListener("click", function () { openAI(); });
    renderLeft(); renderMain();
    if (QLTrain.initAI) QLTrain.initAI();
  }
  var api = { S: S, save: save, U: U, F: F, h: h, $: $, clear: clear, md: md, toast: toast, go: go, setTab: setTab, openAI: openAI, stepOf: stepOf, current: current, locked: locked, stState: stState,
    LADDER: LADDER, answersText: answersText, renderMain: renderMain, renderLeft: renderLeft, initAI: null, onView: null, boot: boot };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else setTimeout(boot, 0);
  return api;
})();
