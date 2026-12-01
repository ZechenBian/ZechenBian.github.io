// Copyright (c) 2026 Zechen Bian. All rights reserved. 版权所有，保留所有权利。
// Not open source. See LICENSE at the repository root. 非开源，详见仓库根目录 LICENSE。
/* 训练调试实验室 · 右栏的 AI。
 * 在 Claude 里打开时用打开页面的人自己的 Claude（window.claude.use("sample")）；放在网站上时用 src/ai.js 的 QLAI，
 * 设置和机器学习实验室、策略实验室是同一份（同一个浏览器里接入一次，三处都能用），这里不另做设置界面。
 * 锁定之前：AI 拿到的材料里没有预测题的答案，也没有隐藏的曲率；规则要求它只用提问和提示帮学习者自己想。
 * 锁定之后：附上学习者的答案和对错，可以直接讨论。 */
(function (T) {
  "use strict";
  var h = T.h, $ = T.$, clear = T.clear;
  var HOST = !!(window.claude && typeof window.claude.use === "function"), WEB = !HOST && window.QLAI ? window.QLAI : null;
  var NAME = HOST ? "Claude" : "AI";
  var sample = null, busy = false, ctl = null, turns = [];
  function who() { var l = WEB && WEB.label(); return l ? l.short : NAME; }

  var RULES = [
    "你是“训练调试实验室”里的助教。这个页面把训练神经网络时的调试直觉拆成八步，一步只多一个会出问题的环节；学习者在浏览器里做实验、写预测、锁定，然后看讲解。",
    "用中文回答，短而具体：先直接回答，再给一两句理由。数学用 $...$ 和 $$...$$ 的 LaTeX。数字要和给你的材料一致，不要编。",
    "能让学习者去页面上自己看到的，就告诉他去拖哪个滑块、看哪一列、比哪两个数，而不是替他说出结论。"
  ].join("\n");
  var BEFORE = "学习者还没有锁定这一步的预测。不要说出预测题的答案，也不要给出能直接推出答案的数字或公式；他直接要答案时，说明锁定以后页面会给出，然后用一个反问或一个具体的操作建议帮他自己想。实验怎么操作、某个词是什么意思、和真实训练有什么关系，这些可以直接回答。";
  var AFTER = "学习者已经锁定了这一步的预测，答案可以直接讨论。他答错的题，先找出他当时的想法错在哪一步，再讲对的推理。";
  function plain(s) { return String(s).replace(/\$([^$]+)\$/g, "$1").replace(/\*\*/g, ""); }
  function context() {
    var s = T.current(), L = [RULES];
    if (!s) {
      L.push("学习者现在在总览页。八步是：" + T.LADDER.map(function (x) { return x.n + ". " + x.title + "（" + x.what + "）"; }).join("；") + "。目前开放的是第 1 步。");
      return L.join("\n\n");
    }
    var st = T.stState(s.n), ctx = { st: st, save: T.save, U: T.U, locked: function () { return T.locked(s.n); }, step: s };
    var locked = T.locked(s.n);
    L.push("# 这一步\n" + (s.aiContext ? s.aiContext(ctx) : "第 " + s.n + " 步：" + s.title));
    if (locked) {
      L.push(AFTER);
      L.push("# 学习者锁定的答案\n" + T.answersText(s, ctx));
      L.push("# 每道题的答案和理由\n" + s.preds.filter(function (p) { return p.kind !== "text"; }).map(function (p, i) { return (i + 1) + ". 答案：" + (p.kind === "choice" ? p.answer + "（" + plain(p.options[p.answer.charCodeAt(0) - 65]) + "）" : plain(p.answerText || String(p.answer))) + "。" + plain(p.why || ""); }).join("\n"));
    } else {
      L.push(BEFORE);
      L.push("# 这一步的预测题（学习者还没锁定；不要透露答案）\n" + s.preds.map(function (p, i) { return (i + 1) + ". " + plain(p.q) + (p.options ? " 选项：" + p.options.map(function (o, j) { return String.fromCharCode(65 + j) + ". " + plain(o); }).join("；") : ""); }).join("\n"));
    }
    return L.join("\n\n");
  }
  T.aiPrompt = context;   // 测试用

  /* ---------- 对话 ---------- */
  var HERR = {
    not_granted: "你没有允许这个页面使用 Claude。重新打开页面时可以再选。", sampling_disabled: "这个账号或组织没有开通页面里使用 Claude。",
    not_declared: "这个页面没有被授予使用 Claude 的能力。", capability_disabled: "当前的打开方式下不能使用 Claude。", capability_removed: "当前的 Claude 应用版本不支持这个调用，请更新应用。",
    rate_limited: "调用太频繁，或者已经用到了账号的用量上限。过一会儿再试。", session_expired: "登录已过期，请重新登录 Claude 后再试。",
    refused: "Claude 没有接受这个请求，换个说法试试。", empty_completion: "没有得到回答，换个说法再试。", prompt_too_large: "发送的内容太长了。",
    upstream_error: "Claude 那边暂时出了问题。过一会儿再试。", unavailable: "这个页面现在用不了 Claude。"
  };
  var HOST_OFF = /^(not_granted|sampling_disabled|not_declared|capability_disabled|capability_removed)$/;
  function errText(e) {
    if (e && e.code === "cancelled") return "已停止。";
    if (WEB && e && e.code) return WEB.explain(e).text;
    if (HOST && e && e.code) return HERR[e.code] || HERR.upstream_error;
    return "出错了：" + (e && e.message || e) + "。";
  }
  function scrollLog() { var l = $("aiLog"); if (l) l.scrollTop = l.scrollHeight; }
  function setBusy(b) { busy = b; var s = $("aiSend"), st = $("aiStop"); if (s) s.hidden = b; if (st) st.hidden = !b; }
  function send(text) {
    text = String(text || "").trim(); if (!text || busy) return;
    if (!sample) { T.toast(WEB ? "还没有接入 AI：见右栏的说明。" : "这里不能调用 AI。"); return; }
    var e0 = $("aiEmpty"); if (e0) e0.remove();
    $("aiLog").appendChild(h("div", { class: "msg-u", text: text }));
    var el = h("div", { class: "msg-a" }), status = h("div", { class: "a-status" }, h("span", { class: "spin" }), h("span", { text: who() + " 正在想…" })), out = h("div", { class: "md" });
    el.appendChild(status); el.appendChild(out); $("aiLog").appendChild(el); scrollLog();
    turns.push({ role: "user", content: text }); if (turns.length > 10) turns = turns.slice(-10);
    while (turns.length && turns[0].role !== "user") turns.shift();
    var input = [{ role: "user", content: context() }, { role: "assistant", content: "好的，我看过了学习者现在的进度。请问。" }].concat(turns);
    setBusy(true); ctl = new AbortController();
    var o = { signal: ctl.signal, modelTier: "default", cache: false, onText: function (u) { status.hidden = true; QLMD.mountPartial(out, u.text); var l = $("aiLog"); if (l && l.scrollHeight - l.scrollTop - l.clientHeight < 240) l.scrollTop = l.scrollHeight; } };
    Promise.resolve().then(function () { return sample(input, o); }).then(function (r) {
      status.remove(); QLMD.mount(out, r.text); turns.push({ role: "assistant", content: r.text }); setBusy(false); scrollLog();
    }).catch(function (e) {
      if (turns.length && turns[turns.length - 1].role === "user") turns.pop();
      status.remove(); el.appendChild(h("div", { class: e && e.code === "cancelled" ? "note" : "warn err", text: errText(e) })); setBusy(false);
      if (HOST && e && HOST_OFF.test(e.code || "")) off(errText(e) + "其余功能不受影响。");
    });
  }
  function off(msg) {
    sample = null; var o = $("aiOff"); if (o) { clear(o); o.hidden = false; o.appendChild(typeof msg === "string" ? h("div", { text: msg }) : msg); }
    var sb = $("aiSend"), ta = $("aiInput"); if (sb) sb.disabled = true; if (ta) ta.disabled = true;
  }
  function on() { var o = $("aiOff"); if (o) o.hidden = true; var sb = $("aiSend"), ta = $("aiInput"); if (sb) sb.disabled = false; if (ta) ta.disabled = false; }

  /* ---------- 空白时的建议问题（随所在的步骤和是否锁定而变） ---------- */
  function renderEmpty() {
    var e = $("aiEmpty"); if (!e) return; clear(e);
    var s = T.current(), lk = s && T.locked(s.n), eg;
    if (!s) eg = ["这八步为什么按这个顺序排？", "“调试的五个环节”具体指什么？", "我学过一点机器学习，可以从第几步开始？"];
    else if (!lk) eg = ["我卡住了，给我一个提示（别直接说答案）", "“曲率”和“条件数”是什么意思？", "这些实验和训练大模型有什么关系？"];
    else eg = ["我答错的那题，帮我找找当时想错在哪", "出一道类似的题考考我", "真实训练里怎么估计最大曲率？"];
    e.appendChild(h("div", { text: s ? (lk ? "第 " + s.n + " 步已经锁定：可以直接问答案和推理。" : "第 " + s.n + " 步还没锁定：问实验怎么做、概念是什么意思都可以；预测题的答案要等锁定以后。") : "问这个页面的用法、八步的安排，或者任何训练里遇到的问题。" }));
    e.appendChild(h("div", { class: "eg" }, eg.map(function (q) { return h("button", { class: "btn", type: "button", text: q, onclick: function () { send(q); } }); })));
  }

  T.initAI = function () {
    var host = clear($("paneAi")); host.setAttribute("aria-label", NAME);
    var b = $("btnAI"); if (b) b.textContent = NAME;
    var tb = document.querySelector('#tabs [data-tab="ai"]'); if (tb) tb.textContent = NAME;
    var prov = WEB ? h("span", { class: "note ai-prov", id: "aiProv" }) : null;
    host.appendChild(h("div", { class: "ai-h" }, h("h2", { text: NAME }), prov, h("button", { class: "iconbtn", type: "button", "aria-label": "收起 " + NAME + " 面板", text: "✕", onclick: function () { if (window.matchMedia("(max-width: 779.9px)").matches) T.setTab("res"); else T.openAI(false); } })));
    host.appendChild(h("div", { class: "ai-off", id: "aiOff", hidden: true }));
    host.appendChild(h("div", { class: "ai-log", id: "aiLog", "aria-live": "polite" }, h("div", { class: "ai-empty", id: "aiEmpty" })));
    var ta = h("textarea", { id: "aiInput", placeholder: window.matchMedia("(pointer: coarse)").matches ? "问一个问题" : "问一个问题（⌘/Ctrl + Enter 发送）", "aria-label": "对 " + NAME + " 说", rows: "3" });
    ta.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go(); } });
    function go() { var v = ta.value; if (busy || !v.trim()) return; ta.value = ""; send(v); }
    host.appendChild(h("div", { class: "ai-in" }, ta, h("div", { class: "row" }, h("span", { style: { flex: "1" } }),
      h("button", { class: "btn", type: "button", id: "aiStop", hidden: true, text: "停止", onclick: function () { if (ctl) ctl.abort(); } }),
      h("button", { class: "btn primary", type: "button", id: "aiSend", text: "发送", onclick: go }))));
    renderEmpty();
    T.onView = renderEmpty;
    if (WEB) {
      var sync = function () {
        var lab = WEB.label(), chip = $("aiProv");
        if (chip) chip.textContent = lab ? lab.short + " · " + lab.model : "";
        if (lab) { sample = WEB.sample(); on(); return; }
        off(h("div", null,
          h("div", { text: "这一栏要先接入一个 AI：用你自己的 API 密钥，只保存在这台电脑的浏览器里。设置和机器学习实验室是同一份：在那边右上角的“AI”里接入一次，回到这里刷新页面就能用。" }),
          h("div", { class: "row", style: { "margin-top": "8px" } }, h("a", { class: "btn small primary", href: "../ml/", target: "_blank", rel: "noopener", text: "去机器学习实验室接入 ↗" })),
          h("div", { class: "note", style: { "margin-top": "8px" }, text: "不接入也不影响别的：实验、预测、讲解都在本地运行。" })));
      };
      sync(); WEB.onChange(sync);
      return;
    }
    if (!HOST) { off("这个页面没有可用的 AI 接口。其余功能不受影响。"); return; }
    var sb = $("aiSend"); sb.disabled = true; sb.textContent = "正在连接…";
    window.claude.use("sample").then(function (fn) { sb.textContent = "发送"; if (!fn) { off("当前的打开方式不能调用 Claude。其余功能不受影响。"); return; } sample = fn; sb.disabled = false; },
      function () { sb.textContent = "发送"; off("当前的打开方式不能调用 Claude。其余功能不受影响。"); });
  };
  T.aiSend = send;
})(QLTrain);
